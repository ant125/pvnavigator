/**
 * EV-first PV-surplus: every production kernel run (main run, day detail, 27
 * household shapes, 24 water/water heat-pump shapes) must plan the car
 * without any battery standby reservation in the 0 kWh case, and with exactly
 * the standby power in the battery runs.
 *
 * Expected values are derived by hand from the inputs, never from the code
 * under test:
 * - a reservation of 15 W for a quarter hour is 0.015 kW × 0.25 h = 3.75 Wh;
 *   when the car absorbs the offered PV surplus, exactly that amount of PV
 *   stays unused in the step, and nothing stays unused without a reservation;
 * - the annual load is household + heat pump + driving demand, because the
 *   car charges only at home and its battery ends the year where it started.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import type {
  PhysicalKernelResult,
  RunPhysicalKernelParams,
} from "../../../../packages/pv-core";
import { commuterEvInput } from "@/test/evFixtures";
import { calculateSpeicherResult } from "./calculateSpeicherResult";

type KernelCall = { params: RunPhysicalKernelParams; result: PhysicalKernelResult };
const calls = vi.hoisted(() => [] as KernelCall[]);

vi.mock("../../../../packages/pv-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../packages/pv-core")>();
  return {
    ...actual,
    runPhysicalKernel: (params: RunPhysicalKernelParams) => {
      const result = actual.runPhysicalKernel(params);
      calls.push({ params, result });
      return result;
    },
  };
});

const YEAR = 2019;
const HOUSEHOLD_KWH = 4000;
const HEAT_PUMP_KWH = 4000;
const ANNUAL_KM = 15000;
const KWH_PER_100_KM = 18;
/** 15 000 km × 18 kWh / 100 km. */
const DRIVING_DEMAND_KWH = 2700;
/** 15 W for 15 minutes. */
const STANDBY_STEP_KWH = 0.00375;
const HOUSEHOLD_SHAPES = 27;
const WATER_WATER_SHAPES = 24;

/** Seasonal bell between 06:00 and 20:00 (kWh per quarter hour). */
function pvYear(): number[] {
  return Array.from({ length: 35040 }, (_, i) => {
    const hour = (i % 96) / 4;
    if (hour <= 6 || hour >= 20) return 0;
    const season = 0.55 + 0.45 * Math.cos(((Math.floor(i / 96) - 172) / 365) * 2 * Math.PI);
    return 1.6 * season * Math.sin(((hour - 6) / 14) * Math.PI);
  });
}

/** Daylight steps whose PV left over after the PV-servable load equals `kwh`. */
function stepsWithUnusedPv(
  pv: readonly number[],
  load: readonly number[],
  gridOnly: readonly number[],
  kwh: number,
): number {
  let count = 0;
  for (let i = 0; i < pv.length; i++) {
    if (pv[i] > 0.01 && Math.abs(pv[i] - (load[i] - gridOnly[i]) - kwh) < 1e-9) count += 1;
  }
  return count;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

describe("EV-first plans of every production kernel run", () => {
  const pv = pvYear();

  beforeAll(async () => {
    calls.length = 0;
    const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
    await calculateSpeicherResult({
      annualConsumptionKWh: HOUSEHOLD_KWH,
      pvSystemKwP: 9,
      latitude: 48.14,
      longitude: 11.58,
      tiltDeg: 30,
      azimuthDeg: 180,
      years: [YEAR],
      // Small sizes on purpose: they reach the cycle limit here, so a day detail exists.
      batterySizes: [1, 2, 3, 4],
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: HEAT_PUMP_KWH,
      heatPumpTechnology: "wasserwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuterEvInput({
        annualKm: ANNUAL_KM,
        consumptionKwhPer100Km: KWH_PER_100_KM,
        chargingStrategy: "pv-surplus",
        homeWindow: { WD: window, SA: window, SU: window },
        workplace: { enabled: false },
        maxHomeChargePowerKw: 3.7,
        reserveKwh: 10,
      }),
      getPvForYear: () => pv,
      householdRobustness: "included",
    });
  }, 180_000);

  it("covers the main run, the day detail and both robustness cohorts", () => {
    expect(calls.filter((call) => call.params.includeHourly).length).toBeGreaterThanOrEqual(1);
    expect(calls.length).toBeGreaterThanOrEqual(2 + HOUSEHOLD_SHAPES + WATER_WATER_SHAPES);
  });

  it("marks every run with the baseline rule v3", () => {
    expect(new Set(calls.map((call) => call.result.zeroStorageBaselineVersion))).toEqual(
      new Set(["zero-storage-baseline/v3"]),
    );
  });

  it("reserves nothing without storage and exactly 3.75 Wh per step with storage", () => {
    for (const [index, { params }] of calls.entries()) {
      const without = params.getEvFirstWithoutStorageForYear!(YEAR);
      const withStorage = {
        load: params.getLoadForYear(YEAR),
        gridOnly: params.getEvGridOnlyForYear!(YEAR)!,
      };
      const label = `kernel run ${index}`;
      expect(stepsWithUnusedPv(pv, without.loadKwh, without.evGridOnlyKwh, 0), label).toBeGreaterThan(200);
      expect(stepsWithUnusedPv(pv, without.loadKwh, without.evGridOnlyKwh, STANDBY_STEP_KWH), label).toBe(0);
      expect(stepsWithUnusedPv(pv, withStorage.load, withStorage.gridOnly, STANDBY_STEP_KWH), label).toBeGreaterThan(200);
      expect(stepsWithUnusedPv(pv, withStorage.load, withStorage.gridOnly, 0), label).toBe(0);
    }
  });

  it("serves household, heat pump and the same driving demand in both cases", () => {
    const expected = HOUSEHOLD_KWH + HEAT_PUMP_KWH + DRIVING_DEMAND_KWH;
    for (const [index, { params, result }] of calls.entries()) {
      const label = `kernel run ${index}`;
      expect(Math.abs(sum(params.getEvFirstWithoutStorageForYear!(YEAR).loadKwh) - expected), label).toBeLessThan(1e-4);
      expect(Math.abs(sum(params.getLoadForYear(YEAR)) - expected), label).toBeLessThan(1e-4);
      expect(Math.abs(result.averageLoadWithoutStorageKwhAnnual! - expected), label).toBeLessThan(1e-4);
    }
  });
});
