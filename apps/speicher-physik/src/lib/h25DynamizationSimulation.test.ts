import { describe, expect, it } from "vitest";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  runPhysicalKernel,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
} from "../../../../packages/pv-core";
import { commuterEvInput } from "@/test/evFixtures";
import { buildQuarterHourPhysicalInputsForYear } from "./buildQuarterHourPhysicalInputs";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { deriveSpeicherBusinessMetrics } from "./deriveSpeicherBusinessMetrics";
import { parseHistoricalSpeicherReport } from "./historicalSpeicherReport";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
} from "./householdLoadPipeline";
import { mapCompletedCalculation } from "./persistCompletedCalculation";

function syntheticPv15(scale: number): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const hour = Math.floor((i % 96) / 4);
    out[i] = hour >= 9 && hour < 16 ? 0.4 * scale : 0;
  }
  return out;
}

function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function storedVariant(
  result: Awaited<ReturnType<typeof calculateSpeicherResult>>
) {
  const mapped = mapCompletedCalculation({
    userId: "11111111-1111-4111-8111-111111111111",
    input: {
      annualConsumptionKWh: 5000,
      pvSystemKwP: 10,
      street: "Domkloster",
      houseNumber: "4",
      postalCode: "50667",
      city: "Köln",
      tiltDeg: 30,
      azimuthDeg: 180,
      backupReserveKwh: 0,
    },
    payload: {
      displayAddress: "Köln",
      verifiedResult: result.verifiedResult,
      speicherGrenz: result.speicherGrenz,
      robustness: result.robustness,
      wasserWasserRobustness: result.wasserWasserRobustness,
      heatPump: result.heatPump,
      ev: result.ev,
      dayProfiles: result.dayProfiles,
      householdLoadPipeline: result.householdLoadPipeline,
    },
  });
  const opened = parseHistoricalSpeicherReport({
    id: "22222222-2222-4222-8222-222222222222",
    product_key: mapped.product_key,
    input: mapped.input,
    result_snapshot: mapped.result_snapshot,
    input_schema_version: mapped.input_schema_version,
    result_schema_version: mapped.result_schema_version,
    battery_model_version: mapped.battery_model_version,
    created_at: "2026-11-20T12:00:00.000Z",
  });
  return { mapped, opened };
}

const BASE = {
  annualConsumptionKWh: 5000,
  pvSystemKwP: 10,
  latitude: 50.9375,
  longitude: 6.9603,
  tiltDeg: 30,
  azimuthDeg: 180,
  backupReserveKwh: 0,
  years: [2014] as const,
  batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
  getPvForYear: () => syntheticPv15(4),
};

describe("H25 Dynamisierung through calculateSpeicherResult", () => {
  it("uses the dynamized series by default and keeps an explicit legacy path", async () => {
    const plain = await calculateSpeicherResult({ ...BASE });
    const on = await calculateSpeicherResult({
      ...BASE,
      dynamisierungApplied: true,
    });
    const off = await calculateSpeicherResult({
      ...BASE,
      dynamisierungApplied: false,
    });
    expect(plain.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(on.householdLoadPipeline).toBe(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1);
    expect(off.householdLoadPipeline).toBe(HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED);
    expect(on.speicherGrenz.averageSelfConsumptionWithoutStorageKwh).toBe(
      plain.speicherGrenz.averageSelfConsumptionWithoutStorageKwh
    );
    expect(on.speicherGrenz.averagePvYieldKwhAnnual).toBe(
      plain.speicherGrenz.averagePvYieldKwhAnnual
    );
    expect(on.dayProfiles).toEqual(plain.dayProfiles);
    expect(off.speicherGrenz.averagePvYieldKwhAnnual).toBe(
      plain.speicherGrenz.averagePvYieldKwhAnnual
    );
    expect(off.dayProfiles).not.toEqual(plain.dayProfiles);
    const stored = storedVariant(plain);
    expect(stored.opened.status).toBe("ok");
    if (stored.opened.status !== "ok") return;
    expect(stored.mapped.result_snapshot.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(stored.mapped.input).not.toHaveProperty("dynamisierungApplied");
    expect(stored.opened.report.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(stored.opened.report.speicherGrenz).toEqual(
      stored.mapped.result_snapshot.speicherGrenz
    );
    expect(stored.opened.report.dayProfiles).toEqual(
      stored.mapped.result_snapshot.dayProfiles
    );
    const legacy = storedVariant(off);
    expect(legacy.opened.status).toBe("ok");
    if (legacy.opened.status !== "ok") return;
    expect(legacy.opened.report.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
    expect(legacy.opened.report.speicherGrenz.averagePvYieldKwhAnnual).toBe(
      off.speicherGrenz.averagePvYieldKwhAnnual
    );
  }, 120000);

  it("uses dynamized household load only when opted in, including the day diagram", async () => {
    // Technical size 26 kWh plans to 33 kWh. Sizes 27–30 stay below 250
    // cycles, so 31–33 close the sweep without changing the technical limit.
    const batterySizes = [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH, 31, 32, 33];
    const off = await calculateSpeicherResult({
      ...BASE,
      batterySizes,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3000,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuterEvInput(),
      dynamisierungApplied: false,
    });
    const on = await calculateSpeicherResult({
      ...BASE,
      batterySizes,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3000,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuterEvInput(),
      dynamisierungApplied: true,
    });
    const again = await calculateSpeicherResult({
      ...BASE,
      batterySizes,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3000,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuterEvInput(),
      dynamisierungApplied: true,
    });

    expect(on.householdLoadPipeline).toBe(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1);
    expect(on.speicherGrenz.averagePvYieldKwhAnnual).toBe(
      off.speicherGrenz.averagePvYieldKwhAnnual
    );
    expect(on.speicherGrenz.averageLoadKwhAnnual).toBeCloseTo(
      off.speicherGrenz.averageLoadKwhAnnual,
      6
    );
    expect(again.speicherGrenz).toEqual(on.speicherGrenz);
    expect(again.dayProfiles).toEqual(on.dayProfiles);

    if (off.dayProfiles.status !== "ready" || on.dayProfiles.status !== "ready") {
      throw new Error(
        `expected ready day profiles, got ${off.dayProfiles.status}/${on.dayProfiles.status}`
      );
    }
    expect(on.dayProfiles.weatherYear).toBe(off.dayProfiles.weatherYear);
    expect(on.dayProfiles.technicalCapacityKwh).toBe(off.dayProfiles.technicalCapacityKwh);
    expect(batterySizes).toContain(on.dayProfiles.technicalCapacityKwh);
    const household = createUserLoadProfile15MinForYear(5000, 2014, {
      dynamisierungApplied: true,
    });
    const plainHousehold = createUserLoadProfile15MinForYear(5000, 2014);
    for (const key of ["summer", "winter"] as const) {
      const offDay = off.dayProfiles.days[key];
      const onDay = on.dayProfiles.days[key];
      expect(onDay.intervals).toHaveLength(96);
      let householdDiffers = false;
      for (let i = 0; i < 96; i++) {
        expect(onDay.intervals[i].pvKwh).toBe(offDay.intervals[i].pvKwh);
        expect(onDay.intervals[i].heatPumpLoadKwh).toBe(
          offDay.intervals[i].heatPumpLoadKwh
        );
        expect(onDay.intervals[i].evLoadKwh).toBe(offDay.intervals[i].evLoadKwh);
        expect(onDay.intervals[i].householdLoadKwh).toBe(
          household[onDay.yearIndexStart + i]
        );
        expect(offDay.intervals[i].householdLoadKwh).toBe(
          plainHousehold[offDay.yearIndexStart + i]
        );
        if (onDay.intervals[i].householdLoadKwh !== offDay.intervals[i].householdLoadKwh) {
          householdDiffers = true;
        }
        expect(onDay.intervals[i].loadKwh).toBeCloseTo(
          (onDay.intervals[i].householdLoadKwh ?? 0) +
            (onDay.intervals[i].heatPumpLoadKwh ?? 0) +
            (onDay.intervals[i].evLoadKwh ?? 0),
          8
        );
      }
      expect(householdDiffers).toBe(true);
    }
    const stored = storedVariant(on);
    expect(stored.opened.status).toBe("ok");
    if (stored.opened.status !== "ok") return;
    expect(stored.mapped.result_snapshot.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(stored.opened.report.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(stored.opened.report.speicherGrenz).toEqual(
      stored.mapped.result_snapshot.speicherGrenz
    );
    expect(stored.opened.report.dayProfiles).toEqual(
      stored.mapped.result_snapshot.dayProfiles
    );
    expect(
      stored.opened.report.speicherGrenz.averageSelfConsumptionWithoutStorageKwh
    ).toBe(on.speicherGrenz.averageSelfConsumptionWithoutStorageKwh);
    expect(stored.opened.report.heatPump).toEqual(
      stored.mapped.result_snapshot.heatPump
    );
    expect(stored.opened.report.ev).toEqual(stored.mapped.result_snapshot.ev);
  }, 180000);

  it("does not substitute another size when the recommended initial capacity was not simulated", async () => {
    const sparse = [5, 10, 15, 20] as const;
    const result = await calculateSpeicherResult({
      ...BASE,
      batterySizes: [...sparse],
    });
    const metrics = deriveSpeicherBusinessMetrics({
      verifiedResult: result.verifiedResult,
      speicherGrenz: result.speicherGrenz,
      annualConsumptionKwh: BASE.annualConsumptionKWh,
      heatPumpEnabled: false,
      heatPumpConsumptionKwh: undefined,
      backupReserveKwh: BASE.backupReserveKwh,
      totalKwPConfigured: BASE.pvSystemKwP,
      sizingMethodology: "dc-full-cycles",
    });
    const technicalEv = result.speicherGrenz.averageBatteryDischargedKwh[
      metrics.recommendedTechnicalSize
    ];

    expect(metrics.recommendedTechnicalSize).toBeGreaterThan(0);
    expect(sparse).not.toContain(metrics.recommendedPlanningSize);
    expect(metrics.energyKpiCapacityKwh).toBe(metrics.recommendedPlanningSize);
    expect(metrics.energyKpiAvailable).toBe(false);
    expect(metrics.eigenverbrauchMitSpeicher).toBeUndefined();
    expect(metrics.autarkieMitPct).toBeNull();
    expect(technicalEv).toEqual(expect.any(Number));
    expect(result.speicherGrenz.averageBatteryDischargedKwh[
      metrics.recommendedPlanningSize
    ]).toBeUndefined();
    expect(result.dayProfiles).toMatchObject({
      status: "unavailable",
      reason: "technical-capacity-not-in-simulation",
    });
    expect(result.yearSeries).toBeNull();
    expect(result.robustness?.energyCapacityKwh ?? null).toBeNull();
    expect(result.robustness?.houses.length).toBeGreaterThan(0);
    for (const house of result.robustness?.houses ?? []) {
      expect([0, ...sparse]).toContain(house.technicalSpeichergrenzeKwh);
      expect(house.technicalSpeichergrenzeKwh).not.toBe(
        metrics.recommendedPlanningSize,
      );
    }
  }, 180000);
});

describe("15 weather years stay on the 35040 grid", () => {
  it("processes 2006–2020 for both pipelines without changing PV", () => {
    const pv = syntheticPv15(1);
    const pvByYear: Record<number, number[]> = {};
    const loadOff: Record<number, number[]> = {};
    const loadOn: Record<number, number[]> = {};
    for (const year of DEFAULT_MULTI_YEAR_YEARS) {
      pvByYear[year] = pv;
      loadOff[year] = createUserLoadProfile15MinForYear(5000, year);
      loadOn[year] = createUserLoadProfile15MinForYear(5000, year, {
        dynamisierungApplied: true,
      });
      expect(loadOff[year]).toHaveLength(35040);
      expect(loadOn[year]).toHaveLength(35040);
      expect(Math.abs(sum(loadOff[year]) - 5000)).toBeLessThanOrEqual(5e-9);
      expect(Math.abs(sum(loadOn[year]) - 5000)).toBeLessThanOrEqual(5e-9);
    }
    const shared = {
      years: [...DEFAULT_MULTI_YEAR_YEARS],
      batterySizes: [10],
      timeStepHours: TIME_STEP_HOURS_15,
      getPvForYear: (year: number) => pvByYear[year],
    };
    const off = runPhysicalKernel({
      ...shared,
      getLoadForYear: (year) => loadOff[year],
    });
    const on = runPhysicalKernel({
      ...shared,
      getLoadForYear: (year) => loadOn[year],
    });
    expect(off.years).toHaveLength(15);
    expect(on.years).toHaveLength(15);
    expect(on.averagePvYieldKwhAnnual).toBe(off.averagePvYieldKwhAnnual);
    expect(on.averageLoadKwhAnnual).toBeCloseTo(off.averageLoadKwhAnnual, 8);
    for (const year of on.years) {
      const match = off.years.find((row) => row.year === year.year);
      expect(match?.pvYieldKwh).toBe(year.pvYieldKwh);
      expect(Math.abs(year.batteries[0].energyBalanceErrorKwh)).toBeLessThan(
        1e-6
      );
    }
  });
});

describe("buildQuarterHourPhysicalInputsForYear default", () => {
  it("uses the dynamized household series unless the legacy path is requested", () => {
    const hourly = new Array<number>(8760).fill(0.2);
    const shared = {
      year: 2006,
      annualConsumptionKWh: 5000,
      hourlyPvKwh: hourly,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3000,
      heatPumpTechnology: "luftwasser" as const,
      heatPumpDhwService: "space_heat_and_dhw" as const,
      ev: commuterEvInput(),
    };
    const legacy = buildQuarterHourPhysicalInputsForYear({
      ...shared,
      dynamisierungApplied: false,
    });
    const current = buildQuarterHourPhysicalInputsForYear(shared);
    expect(legacy.householdLoadKwh).toEqual(
      createUserLoadProfile15MinForYear(5000, 2006)
    );
    expect(current.householdLoadKwh).toEqual(
      createUserLoadProfile15MinForYear(5000, 2006, {
        dynamisierungApplied: true,
      })
    );
    expect(current.householdLoadKwh).not.toEqual(legacy.householdLoadKwh);
    expect(current.pvKwh).toEqual(legacy.pvKwh);
    expect(current.heatPumpLoadKwh).toEqual(legacy.heatPumpLoadKwh);
    expect(current.evLoadKwh).toEqual(legacy.evLoadKwh);
    expect(current.pvKwh).toHaveLength(35040);
  });
});
