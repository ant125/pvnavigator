import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import {
  runPhysicalKernel,
  STEPS_PER_DAY_15,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
  nonLeapQuarterHourDayStart,
} from "../../../../packages/pv-core";
import { mergeHouseholdLoadComponents } from "@/load/merge";
import { buildHeatPumpLoadComponent } from "@/load/resolveHeatPumpLoadComponent";
import { resolveEvLoadComponentForYear } from "@/load/resolveEvLoadComponent";
import { commuterEvInput } from "@/test/evFixtures";
import { HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1 } from "./householdLoadPipeline";
import { deriveRecommendedPlanningSize } from "./speicherRecommendation";
import {
  captureTechnicalYearDetail,
  technicalDayStepAuxiliaryKwh,
  type TechnicalDayProfilesReady,
  type TechnicalYearSeriesCapture,
} from "./technicalDayProfiles";
import {
  decodeYearSeries,
  encodeYearSeries,
  YEAR_SERIES_FORMAT_VERSION,
  YEAR_SERIES_MAX_UNCOMPRESSED_BYTES,
} from "./yearSeriesArtifact";

const ANNUAL_HOUSEHOLD_KWH = 5000;
const TECHNICAL_CAPACITY_KWH = 10;
const YEAR = 2014;

function sum(values: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < values.length; i++) total += values[i];
  return total;
}

function readyProfiles(
  profiles: Awaited<ReturnType<typeof captureTechnicalYearDetail>>["profiles"]
): TechnicalDayProfilesReady {
  expect(profiles.status).toBe("ready");
  if (profiles.status !== "ready") throw new Error(profiles.reason);
  return profiles;
}

describe("year series artifact", () => {
  const household = createUserLoadProfile15MinForYear(
    ANNUAL_HOUSEHOLD_KWH,
    YEAR,
    { dynamisierungApplied: true }
  );
  const heatPump = buildHeatPumpLoadComponent({
    annualElectricalKwh: 2500,
    year: YEAR,
    technology: "luftwasser",
    dhwService: "space_heat_and_dhw",
  });
  const ev = resolveEvLoadComponentForYear({
    evInput: commuterEvInput(),
    year: YEAR,
  });
  const load = mergeHouseholdLoadComponents({
    householdProfile: household,
    householdAnnualKwh: ANNUAL_HOUSEHOLD_KWH,
    extras: [heatPump.component, ev.component],
  });
  const pv = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < pv.length; i++) {
    const day = Math.floor(i / STEPS_PER_DAY_15);
    const hour = Math.floor((i % STEPS_PER_DAY_15) / 4);
    const season = day >= 120 && day < 250 ? 1 : 0.2;
    pv[i] = hour >= 9 && hour < 16 ? 0.4 * season : 0;
  }
  const kernel = runPhysicalKernel({
    years: [YEAR],
    batterySizes: [5, TECHNICAL_CAPACITY_KWH, 15],
    getLoadForYear: () => load,
    getPvForYear: () => pv,
    timeStepHours: TIME_STEP_HOURS_15,
    backupReserveKwh: 0,
    weatherDatabase: "PVGIS-SARAH2",
  });

  async function capture(): Promise<{
    profiles: TechnicalDayProfilesReady;
    series: TechnicalYearSeriesCapture;
  }> {
    const detail = await captureTechnicalYearDetail({
      kernel,
      technicalCapacityKwh: TECHNICAL_CAPACITY_KWH,
      backupReserveKwh: 0,
      latitude: 48.14,
      longitude: 11.58,
      getLoadForYear: () => load,
      getPvForYear: () => pv,
      getLoadComponentsForYear: () => ({
        householdKwh: household,
        heatPumpKwh: heatPump.component.profile,
        evKwh: ev.component.profile,
      }),
    });
    const profiles = readyProfiles(detail.profiles);
    expect(detail.series).not.toBeNull();
    if (!detail.series || !detail.series.householdKwh) {
      throw new Error("year series capture is missing");
    }
    return { profiles, series: detail.series };
  }

  it("round-trips the includeHourly year without changing the simulation", async () => {
    const { profiles, series } = await capture();
    const snapshotBefore = JSON.stringify({ dayProfiles: profiles });
    const heapBefore = process.memoryUsage();
    const encoded = encodeYearSeries({
      weatherYear: series.weatherYear,
      weatherDatabase: series.weatherDatabase,
      householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
      batteryModelVersion: series.batteryModelVersion,
      technicalCapacityKwh: series.technicalCapacityKwh,
      timeStepHours: series.timeStepHours,
      socStartFraction: series.socStartFraction,
      householdKwh: series.householdKwh!,
      heatPumpKwh: series.heatPumpKwh,
      evKwh: series.evKwh,
      loadKwh: series.loadKwh,
      pvKwh: series.pvKwh,
      batteryChargeKwh: series.batteryChargeKwh,
      batteryDischargeKwh: series.batteryDischargeKwh,
      soc: series.soc,
      gridImportKwh: series.gridImportKwh,
      gridExportKwh: series.gridExportKwh,
    });
    const decoded = decodeYearSeries(encoded.bytes, {
      expectedSha256: encoded.sha256,
    });
    const heapAfter = process.memoryUsage();
    const doc = decoded.document;

    expect(doc.formatVersion).toBe(YEAR_SERIES_FORMAT_VERSION);
    expect(doc.energyUnit).toBe("kWh");
    expect(doc.socUnit).toBe("fraction");
    expect(doc.steps).toBe(35040);
    expect(doc.householdKwh).toHaveLength(35040);
    expect(doc.days).toHaveLength(365);
    expect(doc.months).toHaveLength(12);
    expect(doc.weatherYear).toBe(YEAR);
    expect(doc.weatherDatabase).toBe("PVGIS-SARAH2");
    expect(doc.householdLoadPipeline).toBe(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1);
    expect(doc.batteryModelVersion).toBe(series.batteryModelVersion);
    expect(doc.technicalCapacityKwh).toBe(TECHNICAL_CAPACITY_KWH);
    expect(doc.technicalCapacityKwh).not.toBe(
      deriveRecommendedPlanningSize(TECHNICAL_CAPACITY_KWH)
    );
    expect(doc.pvBySurfaceKwh).toBeUndefined();
    expect(decoded.sha256).toBe(encoded.sha256);
    expect(encoded.sha256).toMatch(/^[0-9a-f]{64}$/);

    for (let i = 0; i < 35040; i++) {
      expect(Object.is(doc.householdKwh[i], series.householdKwh![i])).toBe(true);
      expect(Object.is(doc.heatPumpKwh[i], series.heatPumpKwh![i])).toBe(true);
      expect(Object.is(doc.evKwh[i], series.evKwh![i])).toBe(true);
      expect(Object.is(doc.loadKwh[i], series.loadKwh[i])).toBe(true);
      expect(Object.is(doc.pvKwh[i], series.pvKwh[i])).toBe(true);
      expect(Object.is(doc.batteryChargeKwh[i], series.batteryChargeKwh[i])).toBe(
        true
      );
      expect(
        Object.is(doc.batteryDischargeKwh[i], series.batteryDischargeKwh[i])
      ).toBe(true);
      expect(Object.is(doc.soc[i], series.soc[i])).toBe(true);
      expect(Object.is(doc.gridImportKwh[i], series.gridImportKwh[i])).toBe(true);
      expect(Object.is(doc.gridExportKwh[i], series.gridExportKwh[i])).toBe(true);
      expect(Number.isFinite(doc.pvKwh[i])).toBe(true);
      expect(doc.pvKwh[i]).toBeGreaterThanOrEqual(0);
      expect(doc.soc[i]).toBeGreaterThanOrEqual(0);
      expect(doc.soc[i]).toBeLessThanOrEqual(1);
    }

    expect(sum(doc.householdKwh)).toBe(sum(household));
    expect(Math.abs(sum(doc.householdKwh) - ANNUAL_HOUSEHOLD_KWH)).toBeLessThan(
      1e-6
    );
    expect(sum(doc.heatPumpKwh)).toBe(sum(heatPump.component.profile));
    expect(sum(doc.evKwh)).toBe(sum(ev.component.profile));
    expect(sum(doc.loadKwh)).toBe(series.ledger.loadKwh);
    expect(sum(doc.pvKwh)).toBe(series.ledger.pvYieldKwh);
    // The kernel's annual totals are a running sum. Adding the stored
    // steps again can differ by a few ulps. The stored steps themselves
    // stay bitwise identical.
    expect(Math.abs(sum(doc.batteryChargeKwh) - series.ledger.batteryChargedKwh)).toBeLessThan(1e-9);
    expect(Math.abs(sum(doc.batteryDischargeKwh) - series.ledger.batteryDischargedKwh)).toBeLessThan(1e-9);
    expect(Math.abs(sum(doc.gridImportKwh) - series.ledger.gridImportKwh)).toBeLessThan(1e-9);
    expect(Math.abs(sum(doc.gridExportKwh) - series.ledger.gridExportKwh)).toBeLessThan(1e-9);
    expect(Math.abs(series.ledger.energyBalanceErrorKwh)).toBeLessThan(1e-6);

    const auxiliaryKwh =
      technicalDayStepAuxiliaryKwh() * STEPS_PER_NON_LEAP_YEAR_15;
    const supplied =
      sum(doc.pvKwh) + sum(doc.gridImportKwh) + sum(doc.batteryDischargeKwh);
    const consumed =
      sum(doc.loadKwh) +
      auxiliaryKwh +
      sum(doc.batteryChargeKwh) +
      sum(doc.gridExportKwh);
    expect(Math.abs(supplied - consumed)).toBeLessThan(1e-8);

    let monthEnergy = 0;
    for (const month of doc.months) monthEnergy += month.householdKwh;
    expect(Math.abs(monthEnergy - sum(doc.householdKwh))).toBeLessThan(1e-9);

    expect(doc.days[0].socStartFraction).toBe(series.socStartFraction);
    for (let day = 0; day < doc.days.length; day++) {
      const start = day * 96;
      const expectedStart =
        day === 0 ? series.socStartFraction : doc.soc[start - 1];
      expect(doc.days[day].socStartFraction).toBe(expectedStart);
      expect(doc.days[day].socEndFraction).toBe(doc.soc[start + 95]);
      if (day > 0) {
        expect(doc.days[day].socStartFraction).toBe(
          doc.days[day - 1].socEndFraction
        );
      }
    }
    expect(doc.days[doc.days.length - 1].socEndFraction).toBe(
      series.ledger.socEndKwh / TECHNICAL_CAPACITY_KWH
    );

    for (const key of ["summer", "winter"] as const) {
      const slice = profiles.days[key];
      const day = doc.days.find(
        (row) => row.month === slice.month && row.day === slice.day
      );
      expect(day?.socStartFraction).toBe(
        slice.socStartKwh / TECHNICAL_CAPACITY_KWH
      );
      expect(slice.intervals).toHaveLength(96);
      for (const step of slice.intervals) {
        expect(Object.is(doc.pvKwh[step.yearIndex], step.pvKwh)).toBe(true);
        expect(Object.is(doc.loadKwh[step.yearIndex], step.loadKwh)).toBe(true);
        expect(
          Object.is(doc.batteryChargeKwh[step.yearIndex], step.batteryChargeKwh)
        ).toBe(true);
        expect(
          Object.is(
            doc.batteryDischargeKwh[step.yearIndex],
            step.batteryDischargeKwh
          )
        ).toBe(true);
        expect(Object.is(doc.soc[step.yearIndex], step.soc)).toBe(true);
        expect(
          Object.is(doc.gridImportKwh[step.yearIndex], step.gridImportKwh)
        ).toBe(true);
        expect(
          Object.is(doc.gridExportKwh[step.yearIndex], step.gridExportKwh)
        ).toBe(true);
        expect(
          Object.is(doc.householdKwh[step.yearIndex], step.householdLoadKwh)
        ).toBe(true);
        expect(
          Object.is(doc.heatPumpKwh[step.yearIndex], step.heatPumpLoadKwh)
        ).toBe(true);
        expect(Object.is(doc.evKwh[step.yearIndex], step.evLoadKwh)).toBe(true);
      }
    }
    expect(nonLeapQuarterHourDayStart(6, 20)).toBe(16320);
    expect(nonLeapQuarterHourDayStart(12, 20)).toBe(33888);
    expect(doc.days[170]).toMatchObject({ month: 6, day: 20 });
    expect(doc.days[353]).toMatchObject({ month: 12, day: 20 });

    expect(snapshotBefore).not.toContain(YEAR_SERIES_FORMAT_VERSION);
    expect(JSON.stringify({ dayProfiles: profiles })).toBe(snapshotBefore);
    const persist = readFileSync(
      resolve(process.cwd(), "src/lib/persistCompletedCalculation.ts"),
      "utf8"
    );
    expect(persist).not.toContain(YEAR_SERIES_FORMAT_VERSION);
    expect(persist).not.toContain("yearSeries");

    const tampered = Buffer.from(encoded.bytes);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => decodeYearSeries(tampered)).toThrow();

    console.info(
      JSON.stringify({
        event: "year-series-benchmark",
        node: process.version,
        jsonBytes: encoded.jsonBytes,
        gzipBytes: encoded.gzipBytes,
        stringifyMs: Number(encoded.stringifyMs.toFixed(1)),
        gzipMs: Number(encoded.gzipMs.toFixed(1)),
        gunzipMs: Number(decoded.gunzipMs.toFixed(1)),
        parseMs: Number(decoded.parseMs.toFixed(1)),
        acResidualKwh: Number(Math.abs(supplied - consumed).toExponential(2)),
        energyBalanceErrorKwh: series.ledger.energyBalanceErrorKwh,
        heapDeltaMb: Number(
          ((heapAfter.heapUsed - heapBefore.heapUsed) / 1048576).toFixed(2)
        ),
        rssMb: Number((heapAfter.rss / 1048576).toFixed(1)),
      })
    );
  }, 60_000);

  it("rejects a non-finite simulation value instead of replacing it", async () => {
    const { series } = await capture();
    const broken = series.householdKwh!.slice();
    broken[10] = Number.NaN;
    expect(() =>
      encodeYearSeries({
        weatherYear: series.weatherYear,
        weatherDatabase: series.weatherDatabase,
        householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
        batteryModelVersion: series.batteryModelVersion,
        technicalCapacityKwh: series.technicalCapacityKwh,
        timeStepHours: series.timeStepHours,
        socStartFraction: series.socStartFraction,
        householdKwh: broken,
        heatPumpKwh: series.heatPumpKwh,
        evKwh: series.evKwh,
        loadKwh: series.loadKwh,
        pvKwh: series.pvKwh,
        batteryChargeKwh: series.batteryChargeKwh,
        batteryDischargeKwh: series.batteryDischargeKwh,
        soc: series.soc,
        gridImportKwh: series.gridImportKwh,
        gridExportKwh: series.gridExportKwh,
      })
    ).toThrow(/not a finite number/);
  }, 60_000);

  it("rejects a damaged gzip payload, a wrong checksum, and an incomplete series", () => {
    const valid = gzipSync(Buffer.from('{"formatVersion":"speicher-grenze-year-series/v1"}'));
    expect(() => decodeYearSeries(Buffer.from([0x1f, 0x8b, 0x00]))).toThrow(
      /not readable/,
    );
    expect(() =>
      decodeYearSeries(valid, { expectedSha256: "0".repeat(64) }),
    ).toThrow(/checksum does not match/);
    expect(() => decodeYearSeries(gzipSync(Buffer.from("{")))).toThrow(
      /JSON is not readable/,
    );
    expect(() =>
      decodeYearSeries(
        gzipSync(
          Buffer.from(
            JSON.stringify({
              formatVersion: YEAR_SERIES_FORMAT_VERSION,
              energyUnit: "kWh",
              socUnit: "fraction",
              weatherYear: 2006,
              weatherDatabase: "PVGIS-SARAH2",
              householdLoadPipeline: "h25-dynamized-v1",
              batteryModelVersion: "1.1.0",
              technicalCapacityKwh: 10,
              timeStepHours: 0.25,
              steps: 35040,
              heatPumpEnabled: false,
              evEnabled: false,
              socStartFraction: 0,
              householdKwh: [0],
              heatPumpKwh: [],
              evKwh: [],
              loadKwh: [],
              pvKwh: [],
              batteryChargeKwh: [],
              batteryDischargeKwh: [],
              soc: [],
              gridImportKwh: [],
              gridExportKwh: [],
              days: [],
              months: [],
            }),
          ),
        ),
      ),
    ).toThrow(/householdKwh must contain 35040 values/);
  });

  it("stops gunzip at the 20 MB uncompressed limit", () => {
    const oversized = gzipSync(
      Buffer.alloc(YEAR_SERIES_MAX_UNCOMPRESSED_BYTES + 1),
    );
    expect(oversized.length).toBeLessThan(YEAR_SERIES_MAX_UNCOMPRESSED_BYTES);
    expect(() => decodeYearSeries(oversized)).toThrow(
      /uncompressed payload exceeds 20 MB/,
    );
  });
});
