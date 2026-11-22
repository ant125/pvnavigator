import { describe, expect, it } from "vitest";

import {
  STEPS_PER_NON_LEAP_YEAR_15,
  nonLeapQuarterHourDayStart,
} from "../../../../packages/pv-core";

import { decodeYearSeries, encodeYearSeries } from "./yearSeriesArtifact";
import { buildYearSeriesDay } from "./yearSeriesView";
import {
  parseStoredYearContext,
  parseStoredYearDay,
  requestStoredYearContext,
  requestStoredYearDay,
  storedDayCacheKey,
  storedDaySlice,
  storedDayTotals,
  storedYearDayUrl,
} from "./storedYearDay";

const STEPS = STEPS_PER_NON_LEAP_YEAR_15;
const ID = "68d070b0-9b45-488f-9d92-1522e91b6d01";

function series() {
  const zeros = () => new Array<number>(STEPS).fill(0);
  const household = zeros();
  const pv = zeros();
  const load = zeros();
  const charge = zeros();
  const discharge = zeros();
  const gridImport = zeros();
  const gridExport = zeros();
  const soc = zeros();
  let socValue = 0.2;
  for (let index = 0; index < STEPS; index++) {
    socValue += 0.00001;
    soc[index] = socValue;
  }
  const june = nonLeapQuarterHourDayStart(6, 20);
  const december = nonLeapQuarterHourDayStart(12, 20);
  pv[june] = 1.25;
  pv[december] = 0.4;
  household[june] = 0.3;
  load[june] = 0.3;
  charge[june] = 0.2;
  discharge[december] = 0.15;
  gridImport[december] = 0.5;
  gridExport[june] = 0.8;
  return encodeYearSeries({
    weatherYear: 2006,
    weatherDatabase: "PVGIS-SARAH2",
    householdLoadPipeline: "h25-dynamized-v1",
    batteryModelVersion: "1.1.0",
    technicalCapacityKwh: 8,
    timeStepHours: 0.25,
    socStartFraction: 0.2,
    householdKwh: household,
    heatPumpKwh: null,
    evKwh: null,
    loadKwh: load,
    pvKwh: pv,
    batteryChargeKwh: charge,
    batteryDischargeKwh: discharge,
    soc,
    gridImportKwh: gridImport,
    gridExportKwh: gridExport,
  });
}

describe("stored year day", () => {
  it("loads one 96-step day and keeps SOC continuous with the previous day", () => {
    const document = decodeYearSeries(series().bytes).document;
    expect(nonLeapQuarterHourDayStart(6, 20)).toBe(16320);
    expect(nonLeapQuarterHourDayStart(12, 20)).toBe(33888);
    const june = buildYearSeriesDay(document, 6, 20);
    const december = buildYearSeriesDay(document, 12, 20);
    expect(june.intervals).toHaveLength(96);
    expect(december.intervals).toHaveLength(96);
    expect(june.intervals[0]?.pvKwh).toBe(1.25);
    expect(december.intervals[0]?.pvKwh).toBe(0.4);
    expect(june.socStartFraction).toBe(document.soc[16319]);
    expect(june.socStartFraction).not.toBe(0);
    expect(june.socEndFraction).toBe(june.intervals[95]?.soc);

    for (let index = 1; index < document.days.length; index++) {
      const previous = buildYearSeriesDay(
        document,
        document.days[index - 1]!.month,
        document.days[index - 1]!.day,
      );
      const current = buildYearSeriesDay(
        document,
        document.days[index]!.month,
        document.days[index]!.day,
      );
      expect(current.socStartFraction).toBe(previous.socEndFraction);
    }

    const parsed = parseStoredYearDay({ status: "ready", ...june }, {
      weatherYear: 2006,
      month: 6,
      day: 20,
    });
    expect(parsed).not.toBeNull();
    const totals = storedDayTotals(parsed!);
    const stored = document.days.find((day) => day.month === 6 && day.day === 20)!;
    expect(totals.pvKwh).toBe(stored.pvKwh);
    expect(totals.loadKwh).toBe(stored.loadKwh);
    expect(totals.householdKwh).toBe(stored.householdKwh);
    expect(totals.batteryChargeKwh).toBe(stored.batteryChargeKwh);
    expect(totals.gridExportKwh).toBe(stored.gridExportKwh);
    const slice = storedDaySlice(parsed!);
    expect(slice.socStartKwh).toBe(parsed!.socStartFraction * 8);
    expect(slice.intervals[0]?.pvKwh).toBe(1.25);
    expect(slice.intervals[0]?.yearIndex).toBe(16320);
    expect(storedYearDayUrl(ID, 6, 20)).toBe(
      `/api/calculations/${ID}/year-series?view=day&month=6&day=20`,
    );
    expect(storedYearDayUrl(ID, 6, 20)).not.toContain("resolution");
    expect(storedDayCacheKey(6, 20)).toBe("6-20");
  });

  it("rejects a full year payload and treats a missing series as the legacy chart", async () => {
    const june = buildYearSeriesDay(decodeYearSeries(series().bytes).document, 6, 20);
    expect(
      parseStoredYearDay(
        { ...june, intervals: june.intervals.slice(0, 95) },
        { weatherYear: 2006, month: 6, day: 20 },
      ),
    ).toBeNull();
    expect(
      parseStoredYearDay(
        { ...june, intervals: new Array(STEPS).fill(june.intervals[0]) },
        { weatherYear: 2006, month: 6, day: 20 },
      ),
    ).toBeNull();
    expect(parseStoredYearContext({ status: "unavailable" })).toBeNull();

    const controller = new AbortController();
    await expect(
      requestStoredYearContext(
        ID,
        controller.signal,
        (async () =>
          new Response(JSON.stringify({ status: "unavailable", reason: "missing" }), {
            status: 404,
          })) as typeof fetch,
      ),
    ).resolves.toEqual({ status: "legacy" });
    await expect(
      requestStoredYearContext("not-an-id", new AbortController().signal),
    ).resolves.toEqual({ status: "legacy" });

    const failed = new AbortController();
    await expect(
      requestStoredYearDay(
        ID,
        { weatherYear: 2006, month: 6, day: 20 },
        failed.signal,
        (async () => new Response("{}", { status: 400 })) as typeof fetch,
      ),
    ).resolves.toEqual({ status: "error" });

    const abort = new AbortController();
    const pending = requestStoredYearDay(
      ID,
      { weatherYear: 2006, month: 6, day: 20 },
      abort.signal,
      (() =>
        new Promise((_resolve, reject) => {
          abort.signal.addEventListener("abort", () => {
            reject(new DOMException("signal is aborted without reason", "AbortError"));
          });
        })) as typeof fetch,
    );
    abort.abort("superseded");
    await expect(pending).resolves.toEqual({ status: "aborted" });
  });
});
