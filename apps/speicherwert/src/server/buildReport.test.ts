import { describe, expect, it } from "vitest";
import { benefitHorizonTotals } from "@energy-economics/core";

import { PRICES, VALID, pricedJob } from "@/test/pricedJobFixture";

import { buildJobReport } from "./buildReport";

describe("buildJobReport", () => {
  it("shows the priced figures (rounded only) and the user's own system", () => {
    const priced = pricedJob();
    const report = buildJobReport(priced, PRICES, VALID, new Date("2026-12-15T12:00:00Z"));
    expect(report.kind).toBe("speicherwert-report/v1");
    expect(report.sample).toBe(false);
    expect(report.generatedAt).toBe("15.12.2026");
    expect(report.inputs).toEqual({ importPriceCtPerKwh: 35, feedInCtPerKwh: 8, commissioningYear: null });
    expect(report.source).toMatchObject({
      locationLabel: "Marienplatz 8, 80331 München",
      pvSurfaceCount: 3,
      heatPump: { technology: "luftwasser", annualConsumptionKwh: 4000 },
      ev: { annualKm: 15000, strategy: "pv-surplus-storage-first" },
      backupReserveKwh: 1,
      planningCapacityKwh: 9,
      technicalBoundaryKwh: 6,
      loadProfile: "BDEW H25, dynamisiert",
    });
    for (const [i, scenario] of report.scenarios.entries()) {
      const source = priced.document.scenarios[i];
      expect(scenario.annualGrowthPct).toBe(Math.round(source.annualPriceGrowth * 10000) / 100);
      for (const [j, capacity] of scenario.capacities.entries()) {
        const priced15 = source.capacities[j];
        expect(capacity.after15Years.benefitEur).toBe(Math.round(priced15.cumulativeBenefit15Eur * 100) / 100);
        expect(capacity.after10Years.benefitEur).toBe(Math.round(priced15.cumulativeBenefit10Eur * 100) / 100);
        const t10 = benefitHorizonTotals(priced15, 10);
        expect(capacity.after10Years.avoidedImportKwh).toBe(Math.round(t10.avoidedImportKwh * 10) / 10);
      }
      expect(scenario.years[0]).toMatchObject({ operatingYear: 1, usableCapacityPct: 99, usableCapacityEndOfYearPct: 98, importPriceCtPerKwh: 35, feedInCtPerKwh: 8 });
      expect(scenario.years[14]).toMatchObject({ usableCapacityPct: 71, usableCapacityEndOfYearPct: 70 });
    }
  });

  it("drops the sizing marker without valid provenance or when it is off the compared sizes", () => {
    expect(buildJobReport(pricedJob(), PRICES, { ...VALID, provenanceValid: false }).source.planningCapacityKwh).toBeNull();
    const off = buildJobReport(pricedJob(), PRICES, { ...VALID, presentation: { recommendedPlanningSize: 31 } });
    expect(off.source.planningCapacityKwh).toBeNull();
  });

  it("refuses a pricing of another ledger, an EV mode contradicting the job, or another reserve", () => {
    const other = pricedJob();
    (other.document as { ledgerSha256: string }).ledgerSha256 = "different";
    expect(() => buildJobReport(other, PRICES, VALID)).toThrow(/Ledger/);
    expect(() => buildJobReport(pricedJob({ evFirst: true }), PRICES, VALID)).toThrow(/Ladestrategie/);
    const reserve = pricedJob();
    (reserve.job.source_input as Record<string, unknown>).backupReserveKwh = 2;
    expect(() => buildJobReport(reserve, PRICES, VALID)).toThrow(/Notstromreserve/);
    const missingFlag = pricedJob();
    delete (missingFlag.ledger.results[0] as { reserveCoversCapacity?: boolean }).reserveCoversCapacity;
    expect(() => buildJobReport(missingFlag, PRICES, VALID)).toThrow(/Angabe zur Notstromreserve fehlt/);
  });
});
