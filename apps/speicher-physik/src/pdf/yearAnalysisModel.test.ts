import { describe, expect, it } from "vitest";
import { nonLeapQuarterHourDayStart } from "../../../../packages/pv-core";

import { aggregateIntervalsToHourRows } from "@/app/home-demo/energyDayChartModel";
import {
  decodeYearSeries,
  encodeYearSeries,
  type YearSeriesDocument,
} from "@/lib/yearSeriesArtifact";
import { TECHNICAL_DAY_DATES } from "@/lib/technicalDayProfiles";
import { buildYearSeriesDay } from "@/lib/yearSeriesView";

import {
  appendixPagesFor,
  buildPdfYearPages,
  hourlyEnergyMatchesIntervals,
  monthlyFlowAxisMax,
} from "./yearAnalysisModel";

const STEPS = 35040;

function zeros(): number[] {
  return new Array<number>(STEPS).fill(0);
}

function documentFrom(fill: (series: {
  householdKwh: number[];
  heatPumpKwh: number[] | null;
  evKwh: number[] | null;
  loadKwh: number[];
  pvKwh: number[];
  batteryChargeKwh: number[];
  batteryDischargeKwh: number[];
  gridImportKwh: number[];
  gridExportKwh: number[];
  soc: number[];
}) => void, heatPump: boolean): YearSeriesDocument {
  const series = {
    householdKwh: zeros(),
    heatPumpKwh: heatPump ? zeros() : null,
    evKwh: null,
    loadKwh: zeros(),
    pvKwh: zeros(),
    batteryChargeKwh: zeros(),
    batteryDischargeKwh: zeros(),
    gridImportKwh: zeros(),
    gridExportKwh: zeros(),
    soc: zeros().fill(0.4),
  };
  fill(series);
  const encoded = encodeYearSeries({
    weatherYear: 2006,
    weatherDatabase: "PVGIS-SARAH2",
    householdLoadPipeline: "h25-dynamized-v1",
    batteryModelVersion: "1.1.0",
    technicalCapacityKwh: 9,
    timeStepHours: 0.25,
    socStartFraction: 0.25,
    ...series,
  });
  return decodeYearSeries(encoded.bytes, { expectedSha256: encoded.sha256 }).document;
}

const numbers = {
  "pvgis-jrc": 6,
  "pvgis-sarah2": 7,
  "bdew-h25-dynamized-v1": 8,
  "thermbuild-fordatis-486": 9,
};

describe("buildPdfYearPages", () => {
  it("keeps the previous appendix pages when no year series is attached", () => {
    expect(appendixPagesFor(0)).toEqual({
      monthFlowsPage: null,
      eigenverbrauchPage: 8,
      profilesPage: 9,
    });
  });

  it("uses the stored month rows and omits an inactive heat pump", () => {
    const document = documentFrom((series) => {
      series.householdKwh.fill(1);
      series.loadKwh.fill(1);
      series.pvKwh.fill(2);
      series.gridImportKwh.fill(0.4);
      series.gridExportKwh.fill(0.5);
      series.batteryChargeKwh.fill(0.2);
      series.batteryDischargeKwh.fill(0.15);
    }, false);
    const pages = buildPdfYearPages({
      document,
      solar: null,
      citationNumbers: numbers,
      heatPumpMethodologySourceId: null,
      hasRecommendation: true,
      recommendedPlanningSize: 9,
      recommendedTechnicalSize: 7,
    });
    expect(pages).not.toBeNull();
    expect(pages!.pageCount).toBe(4);
    expect(pages!.consumption.loadLegend.map((item) => item.label)).toEqual(["Haushalt"]);
    expect(pages!.consumption.scenario).toContain(
      "Repräsentatives Wetterjahr 2006 · Simulation mit 9 kWh nutzbarer Anfangskapazität",
    );
    expect(pages!.consumption.sources.join("\n")).toContain("PVGIS [6]");
    expect(pages!.consumption.sources.join("\n")).toContain("PVGIS-SARAH2 [7]");
    expect(pages!.consumption.sources.join("\n")).toContain("BDEW H25 [8]");
    expect(pages!.consumption.sources.join("\n")).not.toContain("ThermBuild");
    expect(pages!.consumption.sources.join("\n")).not.toContain("WPuQ");
    expect(pages!.consumption.pvMonths).toHaveLength(12);
    const yearKwh = pages!.flows.rows.map((row) => row.yearKwh);
    expect(yearKwh[0]).toBeCloseTo(0.4 * STEPS, 4);
    expect(yearKwh[1]).toBeCloseTo(0.5 * STEPS, 4);
    expect(yearKwh[2]).toBeCloseTo(0.2 * STEPS, 4);
    expect(yearKwh[3]).toBeCloseTo(0.15 * STEPS, 4);
    expect(pages!.flows.table).toHaveLength(12);
    expect(monthlyFlowAxisMax(959)).toBe(1000);
    expect(pages!.flows.scaleMaxKwh).toBeLessThan(pages!.consumption.scaleMaxKwh);
    expect(pages!.flows.scaleMaxKwh).toBeGreaterThan(0);
    expect(appendixPagesFor(pages!.pageCount, true)).toEqual({
      monthFlowsPage: 12,
      eigenverbrauchPage: 13,
      profilesPage: 14,
    });
  });

  it("preserves charge and discharge that occur in the same hour", () => {
    const start = nonLeapQuarterHourDayStart(
      TECHNICAL_DAY_DATES.summer.month,
      TECHNICAL_DAY_DATES.summer.day,
    );
    const document = documentFrom((series) => {
      series.batteryChargeKwh[start] = 0.1;
      series.batteryChargeKwh[start + 2] = 0.2;
      series.batteryDischargeKwh[start + 1] = 0.3;
      series.batteryDischargeKwh[start + 3] = 0.1;
      series.pvKwh[start] = 0.5;
      series.loadKwh[start] = 0.25;
    }, false);
    const day = buildYearSeriesDay(document, 6, 20);
    const rows = aggregateIntervalsToHourRows(
      day.intervals.map((step) => ({ ...step })),
    );
    expect(hourlyEnergyMatchesIntervals(day.intervals, rows)).toBe(true);
    expect(rows[0].charge).toBeCloseTo(0.3, 9);
    expect(rows[0].discharge).toBeCloseTo(0.4, 9);
    const pages = buildPdfYearPages({
      document,
      solar: null,
      citationNumbers: numbers,
      heatPumpMethodologySourceId: "thermbuild-fordatis-486",
      hasRecommendation: true,
      recommendedPlanningSize: 9,
      recommendedTechnicalSize: 7,
    });
    const summer = pages!.days[0];
    expect(summer.dateLine).toContain("20. Juni 2006");
    expect(summer.hours[0].chargeKw).toBeCloseTo(0.3, 9);
    expect(summer.hours[0].dischargeKw).toBeCloseTo(0.4, 9);
    expect(summer.powerLimitKw).toBe(3.5);
    expect(summer.balance.find((item) => item.label === "Speicherladung")?.value).toContain("0,3");
    expect(pages!.days[1].notes.join(" ")).toContain("zwei modellierte Beispiele");
    expect(pages!.days[0].powerMaxKw).toBe(pages!.days[1].powerMaxKw);
    expect(pages!.days[0].batteryMaxKw).toBe(pages!.days[1].batteryMaxKw);
  });

  it("uses the new 5 kW limit for a 9 kWh result saved with model 1.2.0", () => {
    const document = documentFrom(() => undefined, true);
    document.batteryModelVersion = "1.2.0";
    const pages = buildPdfYearPages({
      document,
      solar: null,
      citationNumbers: numbers,
      heatPumpMethodologySourceId: null,
      hasRecommendation: true,
      recommendedPlanningSize: 9,
      recommendedTechnicalSize: 7,
    });
    expect(pages?.days.map((day) => day.powerLimitKw)).toEqual([5, 5]);
  });

  it("labels a single stored day as one example and does not invent the other", () => {
    const document = documentFrom(() => undefined, true);
    document.days = document.days.filter((day) => !(day.month === 6 && day.day === 20));
    const pages = buildPdfYearPages({
      document,
      solar: null,
      citationNumbers: numbers,
      heatPumpMethodologySourceId: "thermbuild-fordatis-486",
      hasRecommendation: true,
      recommendedPlanningSize: 9,
      recommendedTechnicalSize: 7,
    });
    expect(pages!.days).toHaveLength(1);
    expect(pages!.days[0].title).toContain("Wintertag");
    expect(pages!.days[0].notes.join(" ")).toContain("Einzelnes modelliertes Beispiel");
    expect(pages!.consumption.loadLegend.map((item) => item.label)).toEqual([
      "Haushalt",
      "Wärmepumpe",
    ]);
    expect(pages!.consumption.sources.join("\n")).toContain("ThermBuild [9]");
  });

  it("does not call a simulated capacity a recommendation when none was selected", () => {
    const document = documentFrom((series) => {
      series.pvKwh.fill(1);
      series.loadKwh.fill(1);
      series.householdKwh.fill(1);
      series.gridImportKwh.fill(0.2);
      series.gridExportKwh.fill(0.3);
    }, false);
    const pages = buildPdfYearPages({
      document,
      solar: null,
      citationNumbers: numbers,
      heatPumpMethodologySourceId: null,
      hasRecommendation: false,
      recommendedPlanningSize: 0,
      recommendedTechnicalSize: 0,
    });
    expect(pages!.consumption.scenario).toContain("ohne Speicherempfehlung");
    expect(pages!.consumption.scenario).not.toContain("Anfangskapazität");
    expect(pages!.flows.rows.map((row) => row.label)).toEqual([
      "Netzbezug",
      "Einspeisung",
      "Speicherladung",
      "Speicherentladung",
    ]);
    expect(pages!.consumption.pvYear).not.toBe("0 kWh");
  });

  it("returns no pages when the month grid is absent", () => {
    const document = documentFrom(() => undefined, false);
    document.months = [];
    expect(
      buildPdfYearPages({
        document,
        solar: null,
        citationNumbers: numbers,
        heatPumpMethodologySourceId: null,
        hasRecommendation: false,
        recommendedPlanningSize: 0,
        recommendedTechnicalSize: 0,
      }),
    ).toBeNull();
  });
});
