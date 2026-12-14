import { describe, expect, it } from "vitest";

import sampleJson from "./sampleReport.json";
import {
  ReportDataError,
  assertReport,
  defaultScenario,
  scenariosAscending,
} from "./model";
import { loadSampleReport } from "./sample";

const report = loadSampleReport();

/** Values in the fixture are rounded to 0.01 € / 0.1 kWh. */
const EUR_TOL = 0.05;

describe("sample report fixture", () => {
  it("is labelled as a sample and carries the locked scenario set (2 % default, 1 %, 3 %, no 0 %)", () => {
    expect(report.sample).toBe(true);
    expect(scenariosAscending(report).map((s) => s.annualGrowthPct)).toEqual([1, 2, 3]);
    expect(defaultScenario(report).annualGrowthPct).toBe(2);
    expect(report.scenarios.some((s) => s.annualGrowthPct === 0)).toBe(false);
  });

  it("compares 3–30 kWh in 1 kWh steps and contains the planning size", () => {
    for (const scenario of report.scenarios) {
      expect(scenario.capacities.map((c) => c.nominalCapacityKwh)).toEqual(
        Array.from({ length: 28 }, (_, i) => i + 3),
      );
    }
    expect(report.source.planningCapacityKwh).toBe(9);
  });

  it("closes every breakdown: benefit = grid-purchase savings − lost feed-in revenue", () => {
    for (const scenario of report.scenarios) {
      for (const c of scenario.capacities) {
        for (const totals of [c.after10Years, c.after15Years]) {
          expect(totals.benefitEur).toBeCloseTo(
            totals.avoidedImportCostEur - totals.lostFeedInRevenueEur,
            1,
          );
        }
        let cumulative = 0;
        c.annual.forEach(([, importEur, , exportEur, benefit, cum], index) => {
          expect(Math.abs(benefit - (importEur - exportEur))).toBeLessThanOrEqual(EUR_TOL);
          cumulative += benefit;
          expect(Math.abs(cum - cumulative)).toBeLessThanOrEqual(EUR_TOL * (index + 1));
        });
        expect(Math.abs(c.annual[9][5] - c.after10Years.benefitEur)).toBeLessThanOrEqual(EUR_TOL);
        expect(Math.abs(c.annual[14][5] - c.after15Years.benefitEur)).toBeLessThanOrEqual(EUR_TOL);
      }
    }
  });

  it("prices each year with that year's price path and the fixed feed-in tariff", () => {
    for (const scenario of report.scenarios) {
      for (const c of scenario.capacities) {
        c.annual.forEach(([importKwh, importEur, exportKwh, exportEur], index) => {
          const year = scenario.years[index];
          // Rounding bound of the fixture: kWh to 0.1, ct/kWh to 0.01, € to 0.01.
          const bound = (kwh: number, ct: number) => 0.05 * (ct / 100) + kwh * 0.00005 + 0.005;
          expect(Math.abs(importEur - (importKwh * year.importPriceCtPerKwh) / 100)).toBeLessThanOrEqual(
            bound(importKwh, year.importPriceCtPerKwh),
          );
          expect(Math.abs(exportEur - (exportKwh * year.feedInCtPerKwh) / 100)).toBeLessThanOrEqual(
            bound(exportKwh, year.feedInCtPerKwh),
          );
        });
      }
      expect(scenario.years[0].importPriceCtPerKwh).toBe(report.inputs.importPriceCtPerKwh);
      expect(scenario.years.every((y) => y.feedInCtPerKwh === report.inputs.feedInCtPerKwh)).toBe(true);
    }
  });

  it("uses the same energy flows in every price scenario (dispatch is price-independent)", () => {
    const [first, ...rest] = report.scenarios;
    for (const scenario of rest) {
      scenario.capacities.forEach((c, i) => {
        c.annual.forEach((row, t) => {
          expect(row[0]).toBe(first.capacities[i].annual[t][0]);
          expect(row[2]).toBe(first.capacities[i].annual[t][2]);
        });
      });
    }
  });

  it("separates modelled mid-year capacity from end-of-year capacity (81/80 % in year 10, 71/70 % in year 15)", () => {
    for (const scenario of report.scenarios) {
      const years = scenario.years;
      expect([years[9].usableCapacityPct, years[9].usableCapacityEndOfYearPct]).toEqual([81, 80]);
      expect([years[14].usableCapacityPct, years[14].usableCapacityEndOfYearPct]).toEqual([71, 70]);
      for (const y of years) {
        // Linear fade: the end-of-year value is 1 point below the mid-year value.
        expect(y.usableCapacityPct - y.usableCapacityEndOfYearPct).toBeCloseTo(1, 6);
      }
    }
  });

  it("follows the locked usable-capacity scenario (mid-year 99 %, 81 %, 71 %)", () => {
    const years = defaultScenario(report).years;
    expect(years[0].usableCapacityPct).toBe(99);
    expect(years[9].usableCapacityPct).toBe(81);
    expect(years[14].usableCapacityPct).toBe(71);
  });
});

describe("assertReport", () => {
  it("fails explicitly on malformed data instead of filling gaps", () => {
    const clone = () => JSON.parse(JSON.stringify(sampleJson));
    const broken = clone();
    broken.scenarios[0].capacities[0].after10Years.benefitEur = null;
    expect(() => assertReport(broken)).toThrow(ReportDataError);

    const noDefault = clone();
    for (const s of noDefault.scenarios) s.isDefault = false;
    expect(() => assertReport(noDefault)).toThrow(ReportDataError);

    const wrongKind = clone();
    wrongKind.kind = "other";
    expect(() => assertReport(wrongKind)).toThrow(ReportDataError);
  });
});
