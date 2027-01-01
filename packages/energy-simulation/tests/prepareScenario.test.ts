import { describe, expect, it, vi } from "vitest";
import {
  evClock,
  evWindowBounded,
  evWindowUnavailable,
  EvProfileError,
} from "@ev-profile/loader";
import {
  STEPS_PER_NON_LEAP_YEAR_15,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "@pv-core/calculations";
import {
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  prepareScenario,
  runScenarioKernel,
  type EvCalculationInput,
  type PrepareScenarioInput,
  type ScenarioStage,
} from "../src/index";

type EnabledEv = Extract<EvCalculationInput, { enabled: true }>;

function ev(overrides: Partial<EnabledEv> = {}): EnabledEv {
  const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
  return {
    enabled: true,
    annualKm: 15000,
    consumptionKwhPer100Km: 18,
    usableBatteryCapacityKwh: 60,
    typicalDailyKm: { WD: 40, SA: 20, SU: 10 },
    maxHomeChargePowerKw: 11,
    homeWindow: { WD: window, SA: window, SU: window },
    workplace: { enabled: false },
    ...overrides,
  };
}

function syntheticPv(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < STEPS_PER_NON_LEAP_YEAR_15; i++) {
    const hour = (i % 96) / 4;
    out[i] = hour > 7 && hour < 19 ? 1.2 * Math.sin(((hour - 7) / 12) * Math.PI) : 0;
  }
  return out;
}

const PV = syntheticPv();

function input(overrides: Partial<PrepareScenarioInput> = {}): PrepareScenarioInput {
  return {
    annualConsumptionKWh: 4000,
    pvSystemKwP: 8,
    latitude: 48.14,
    longitude: 11.58,
    tiltDeg: 30,
    azimuthDeg: 180,
    heatPumpEnabled: true,
    heatPumpConsumptionKWh: 2000,
    heatPumpTechnology: "luftwasser",
    heatPumpDhwService: "space_heat_and_dhw",
    years: [2018, 2019],
    getPvForYear: () => PV,
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
    ...overrides,
  };
}

function maxAbsDiff(a: readonly number[], b: readonly number[]): number {
  expect(a).toHaveLength(b.length);
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  return max;
}

describe("prepareScenario", () => {
  it("merges household + heat pump + Standardladen EV per 15-minute step", async () => {
    const stages: ScenarioStage[] = [];
    const scenario = await prepareScenario(
      input({ ev: ev(), onStage: (stage) => void stages.push(stage) }),
    );
    expect(stages).toEqual(["pv", "load", "ev"]);
    expect(scenario.storageFirst).toBe(false);
    expect(scenario.surplusStrategy).toBe(false);
    expect(scenario.getEvGridOnlyForYear).toBeUndefined();
    const hp = scenario.heatPump!.component.profile;
    for (const year of scenario.years) {
      const household = scenario.householdByYear[year];
      const evProfile = scenario.evComponentByYear[year].profile;
      const expected = household.map((h, i) => h + hp[i] + evProfile[i]);
      expect(maxAbsDiff(scenario.loadByYear[year], expected)).toBeLessThan(1e-12);
      expect(scenario.loadByYear[year]).toHaveLength(STEPS_PER_NON_LEAP_YEAR_15);
    }
  });

  it("storage-first keeps the EV out of the inflexible load and allocates per capacity", async () => {
    const scenario = await prepareScenario(
      input({ ev: ev({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }) }),
    );
    expect(scenario.storageFirst).toBe(true);
    expect(scenario.storageFirstEv).not.toBeNull();
    expect(scenario.getEvGridOnlyForYear).toBeUndefined();
    const hp = scenario.heatPump!.component.profile;
    for (const year of scenario.years) {
      const expected = scenario.householdByYear[year].map((h, i) => h + hp[i]);
      expect(maxAbsDiff(scenario.loadByYear[year], expected)).toBeLessThan(1e-12);
    }
    const kernel = await runScenarioKernel(scenario, { batterySizes: [5] });
    expect(kernel.zeroStorageBaselineVersion).toBeUndefined();
    // Metadata is retained per (year, capacity) by default, profiles only on request.
    expect(scenario.storageFirstEv!.meta.size).toBeGreaterThan(0);
    expect(scenario.storageFirstEv!.profiles.size).toBe(0);
  });

  it("EV-first PV-surplus exposes the grid-only top-up and sets the baseline marker", async () => {
    const scenario = await prepareScenario(
      input({ ev: ev({ chargingStrategy: "pv-surplus", reserveKwh: 10, maxHomeChargePowerKw: 3.7 }) }),
    );
    expect(scenario.surplusStrategy).toBe(true);
    expect(scenario.storageFirst).toBe(false);
    for (const year of scenario.years) {
      const gridOnly = scenario.getEvGridOnlyForYear!(year);
      expect(gridOnly).toHaveLength(STEPS_PER_NON_LEAP_YEAR_15);
      expect(gridOnly.every((v) => v >= 0 && Number.isFinite(v))).toBe(true);
    }
    expect(() => scenario.getEvGridOnlyForYear!(2007)).toThrow(/Missing EV grid top-up/);
    const kernel = await runScenarioKernel(scenario, { batterySizes: [5] });
    expect(kernel.zeroStorageBaselineVersion).toBe(ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY);
  });

  it("captures the PV series actually used", async () => {
    const scenario = await prepareScenario(input());
    expect(scenario.getEvGridOnlyForYear).toBeUndefined();
    await runScenarioKernel(scenario, { batterySizes: [5] });
    for (const year of scenario.years) {
      expect(scenario.capturedPvByYear[year]).toEqual(PV);
    }
  });

  it("fails on an infeasible EV before reading any PV", async () => {
    const getPvForYear = vi.fn(() => PV);
    await expect(
      prepareScenario(
        input({
          getPvForYear,
          ev: ev({
            usableBatteryCapacityKwh: 1,
            maxHomeChargePowerKw: 0,
            homeWindow: {
              WD: evWindowUnavailable(),
              SA: evWindowUnavailable(),
              SU: evWindowUnavailable(),
            },
          }),
        }),
      ),
    ).rejects.toBeInstanceOf(EvProfileError);
    expect(getPvForYear).not.toHaveBeenCalled();
  });
});
