import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  STEPS_PER_NON_LEAP_YEAR_15,
  nonLeapQuarterHourDayStart,
} from "../../../../packages/pv-core";

import { YearEnergyChart } from "../app/(speicher)/components/YearEnergyAnalysis";
import { HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1 } from "./householdLoadPipeline";
import {
  decodeYearSeries,
  encodeYearSeries,
  type YearSeriesSource,
} from "./yearSeriesArtifact";
import { buildYearSeriesSummary } from "./yearSeriesView";
import {
  beginRequest,
  isAbortError,
  parseYearAnalysisSummary,
  runLatest,
  watchRequest,
  requestYearAnalysisSummary,
  stackTotal,
  sumMonths,
  viewYearTotal,
  yearAnalysisFromHttp,
  yearAnalysisViews,
  yearSeriesSummaryUrl,
  type YearAnalysisSummary,
} from "./yearEnergyAnalysis";

const STEPS = STEPS_PER_NON_LEAP_YEAR_15;

function zeros(): number[] {
  return new Array<number>(STEPS).fill(0);
}

function source(options: {
  heatPump: boolean;
  ev: boolean;
}): YearSeriesSource {
  const household = zeros();
  const heatPump = options.heatPump ? zeros() : null;
  const ev = options.ev ? zeros() : null;
  const load = zeros();
  const pv = zeros();
  const gridImport = zeros();
  const gridExport = zeros();
  const charge = zeros();
  const discharge = zeros();
  for (let month = 1; month <= 12; month++) {
    const index = nonLeapQuarterHourDayStart(month, 1);
    household[index] = 10 * month;
    if (heatPump) heatPump[index] = month;
    if (ev) ev[index] = 2 * month;
    load[index] =
      household[index] + (heatPump?.[index] ?? 0) + (ev?.[index] ?? 0);
    pv[index] = 100;
    gridImport[index] = 3;
    gridExport[index] = 4;
    charge[index] = 5;
    discharge[index] = 6;
  }
  return {
    weatherYear: 2006,
    weatherDatabase: "PVGIS-SARAH2",
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    batteryModelVersion: "1.1.0",
    technicalCapacityKwh: 8,
    timeStepHours: 0.25,
    socStartFraction: 0.2,
    householdKwh: household,
    heatPumpKwh: heatPump,
    evKwh: ev,
    loadKwh: load,
    pvKwh: pv,
    batteryChargeKwh: charge,
    batteryDischargeKwh: discharge,
    soc: new Array<number>(STEPS).fill(0.2),
    gridImportKwh: gridImport,
    gridExportKwh: gridExport,
  };
}

function summaryFromArtifact(options: {
  heatPump: boolean;
  ev: boolean;
}): YearAnalysisSummary {
  const encoded = encodeYearSeries(source(options));
  const document = decodeYearSeries(encoded.bytes).document;
  const summary = buildYearSeriesSummary(document);
  expect(JSON.stringify(summary)).not.toContain('"householdKwh":[');
  const parsed = parseYearAnalysisSummary({
    status: "ready",
    ...summary,
  });
  expect(parsed).not.toBeNull();
  return parsed!;
}

describe("year energy analysis", () => {
  it("reads the stored month rows and keeps their yearly sum", () => {
    const summary = summaryFromArtifact({ heatPump: true, ev: true });
    expect(summary.energyUnit).toBe("kWh");
    expect(summary.weatherYear).toBe(2006);
    expect(summary.weatherDatabase).toBe("PVGIS-SARAH2");
    expect(summary.months.map((month) => month.householdKwh)).toEqual([
      10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120,
    ]);
    const household = yearAnalysisViews(summary).find(
      (view) => view.id === "household",
    )!;
    expect(viewYearTotal(summary, household)).toBe(sumMonths(summary.months, "householdKwh"));
    expect(viewYearTotal(summary, household)).toBe(780);
  });

  it("stacks household, heat pump and ev without the merged load", () => {
    const summary = summaryFromArtifact({ heatPump: true, ev: true });
    const load = yearAnalysisViews(summary).find((view) => view.id === "load")!;
    expect(load.series.map((series) => series.key)).toEqual([
      "householdKwh",
      "heatPumpKwh",
      "evKwh",
    ]);
    for (const month of summary.months) {
      expect(stackTotal(month, load.series)).toBe(
        month.householdKwh + month.heatPumpKwh + month.evKwh,
      );
      expect(stackTotal(month, load.series)).toBe(month.loadKwh);
      expect(stackTotal(month, load.series)).not.toBe(
        month.loadKwh + month.householdKwh,
      );
    }
    expect(viewYearTotal(summary, load)).toBe(1014);
  });

  it("hides inactive consumers even when their stored series is zero", () => {
    const inactive = summaryFromArtifact({ heatPump: false, ev: false });
    expect(inactive.heatPumpEnabled).toBe(false);
    expect(inactive.evEnabled).toBe(false);
    expect(inactive.months.every((month) => month.heatPumpKwh === 0)).toBe(true);
    const labels = yearAnalysisViews(inactive).map((view) => view.label);
    expect(labels).toEqual([
      "Haushalt",
      "Gesamtverbrauch",
      "PV-Erzeugung",
      "Energieflüsse",
    ]);
    const activeZeros = {
      ...inactive,
      heatPumpEnabled: true,
      evEnabled: true,
    };
    expect(yearAnalysisViews(activeZeros).map((view) => view.label)).toContain(
      "Wärmepumpe",
    );
    expect(yearAnalysisViews(activeZeros).map((view) => view.label)).toContain(
      "Elektroauto",
    );

    const flaggedOff = {
      ...summaryFromArtifact({ heatPump: true, ev: true }),
      heatPumpEnabled: false,
      evEnabled: false,
    };
    const stack = yearAnalysisViews(flaggedOff).find((view) => view.id === "load")!;
    expect(stack.series.map((series) => series.key)).toEqual(["householdKwh"]);
    expect(stackTotal(flaggedOff.months[0]!, stack.series)).toBe(10);
  });

  it("keeps energy flows as separate series", () => {
    const summary = summaryFromArtifact({ heatPump: true, ev: true });
    const flows = yearAnalysisViews(summary).find((view) => view.id === "flows")!;
    expect(flows.series.map((series) => series.key)).toEqual([
      "gridImportKwh",
      "gridExportKwh",
      "batteryChargeKwh",
      "batteryDischargeKwh",
    ]);
    expect(viewYearTotal(summary, flows)).toBeNull();
    expect(sumMonths(summary.months, "gridImportKwh")).toBe(36);
    expect(sumMonths(summary.months, "gridExportKwh")).toBe(48);
    expect(sumMonths(summary.months, "batteryChargeKwh")).toBe(60);
    expect(sumMonths(summary.months, "batteryDischargeKwh")).toBe(72);
  });

  it("treats a missing series as unavailable and does not accept the full interval payload", () => {
    expect(
      yearAnalysisFromHttp(404, { status: "unavailable", reason: "missing" }),
    ).toEqual({ status: "missing" });
    expect(yearAnalysisFromHttp(401, { message: "anmelden" })).toEqual({
      status: "error",
    });
    expect(yearAnalysisFromHttp(422, { status: "unavailable", reason: "invalid" })).toEqual({
      status: "error",
    });
    const intervals = new Array<number>(STEPS).fill(1);
    expect(
      parseYearAnalysisSummary({
        status: "ready",
        view: "summary",
        energyUnit: "kWh",
        weatherYear: 2006,
        weatherDatabase: "PVGIS-SARAH2",
        heatPumpEnabled: true,
        evEnabled: true,
        intervals,
      }),
    ).toBeNull();
  });

  it("shows the four flow rows on one shared scale", () => {
    const html = renderToStaticMarkup(
      <YearEnergyChart
        summary={summaryFromArtifact({ heatPump: true, ev: true })}
        initialViewId="flows"
      />,
    );
    expect(html).toContain("Gemeinsame Skala für alle vier Reihen: 0 bis 10 kWh.");
    expect(html).toContain("Netzbezug");
    expect(html).toContain("Einspeisung");
    expect(html).toContain("Speicherladung");
    expect(html).toContain("Speicherentladung");
    expect(html.match(/Gemeinsame Skala/g)).toHaveLength(1);
  });

  it("treats a superseded request as an abort and keeps real network failures", async () => {
    const id = "68d070b0-9b45-488f-9d92-1522e91b6d01";
    const abortError = new DOMException(
      "signal is aborted without reason",
      "AbortError",
    );
    expect(isAbortError(abortError)).toBe(true);
    expect(isAbortError("superseded")).toBe(true);
    expect(isAbortError(new TypeError("Failed to fetch"))).toBe(false);

    const ignored: unknown[] = [];
    const forwarded: unknown[] = [];
    watchRequest(Promise.reject("superseded"), () => ignored.push("result"), (error) =>
      ignored.push(error),
    );
    watchRequest(
      Promise.reject(new TypeError("Failed to fetch")),
      () => forwarded.push("result"),
      (error) => forwarded.push(error),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(ignored).toEqual([]);
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]).toBeInstanceOf(TypeError);

    const controller = new AbortController();
    const aborted = requestYearAnalysisSummary(
      id,
      controller.signal,
      (() =>
        new Promise((_resolve, reject) => {
          controller.signal.addEventListener("abort", () => reject(abortError));
        })) as typeof fetch,
    );
    controller.abort(new DOMException("The operation was aborted.", "AbortError"));
    await expect(aborted).resolves.toEqual({ status: "aborted" });

    const late = new AbortController();
    await expect(
      requestYearAnalysisSummary(
        id,
        late.signal,
        (async () => {
          late.abort(new DOMException("The operation was aborted.", "AbortError"));
          return new Response("{}", { status: 200 });
        }) as typeof fetch,
      ),
    ).resolves.toEqual({ status: "aborted" });

    const failed = new AbortController();
    await expect(
      requestYearAnalysisSummary(
        id,
        failed.signal,
        (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch,
      ),
    ).resolves.toEqual({ status: "error" });
    await expect(
      requestYearAnalysisSummary("not-an-id", new AbortController().signal),
    ).resolves.toEqual({ status: "missing" });
  });

  it("requests only the summary view", () => {
    const url = yearSeriesSummaryUrl(
      "68d070b0-9b45-488f-9d92-1522e91b6d01",
    );
    expect(url).toBe(
      "/api/calculations/68d070b0-9b45-488f-9d92-1522e91b6d01/year-series?view=summary",
    );
    const component = readFileSync(
      resolve(process.cwd(), "src/app/(speicher)/components/YearEnergyAnalysis.tsx"),
      "utf8",
    );
    expect(component).not.toContain("pvgis");
    expect(component).not.toContain("runPhysicalKernel");
    expect(component).not.toContain("view=day");
    expect(component).not.toContain("abort(");
    expect(component).not.toContain("AbortController");
    expect(readFileSync(resolve(process.cwd(), "src/app/home-demo/EnergyDemo.tsx"), "utf8")).not.toContain(
      "Jahresenergieanalyse",
    );
  });

  it("labels the stored months in kWh and omits inactive views", () => {
    const html = renderToStaticMarkup(
      <YearEnergyChart summary={summaryFromArtifact({ heatPump: false, ev: true })} />,
    );
    expect(html).toContain("Historisches Wetterjahr 2006 · PVGIS-SARAH2");
    expect(html).toContain("kWh");
    expect(html).toContain("Elektroauto");
    expect(html).not.toContain("Wärmepumpe");
    expect(html).toContain("Januar 10 kWh");
    expect(html).toContain("780 kWh");
    expect(html).toContain("modellierten Lastprofil");
    expect(html).not.toContain("gemessen");
  });

  it("runs only the latest queued request and settles the older token", async () => {
    const calls: string[] = [];
    const generation = { current: 0 };
    const first = beginRequest(generation);
    const second = beginRequest(generation);
    const older = runLatest("test-group", first.token, async () => {
      calls.push("old");
      return "old";
    });
    const newer = runLatest("test-group", second.token, async () => {
      calls.push("new");
      return "new";
    });
    await expect(older).resolves.toEqual({ status: "stale" });
    await expect(newer).resolves.toBe("new");
    expect(calls).toEqual(["new"]);
    first.release();
    expect(first.isCurrent()).toBe(false);
    expect(second.isCurrent()).toBe(true);
  });
});
