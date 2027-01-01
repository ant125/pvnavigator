/**
 * EV-first PV-surplus: the 0 kWh comparison case has no battery system, so
 * nothing may be reserved for its standby demand when the EV is planned
 * (zero-storage-baseline/v3). Battery rows reserve exactly the standby power
 * of the battery specification the kernel simulates.
 *
 * References below are built from the household, heat-pump and PV series with
 * plain loops. They do not use the scenario's own zero-storage plan.
 */
import { describe, expect, it } from "vitest";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import {
  DEFAULT_BATTERY_SPEC,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
  calculateBatterySimulation,
  type BatterySpec,
  type PhysicalKernelResult,
} from "@pv-core/calculations";
import {
  baselineMeterYear,
  prepareScenario,
  resolveEvSurplusLoadForYear,
  runScenarioKernel,
  simulateOperatingYears,
  type EvSurplusLoadResult,
  type PreparedScenario,
  type PrepareScenarioInput,
} from "../src/index";
import { EV_MODES, ev, scenarioInput, seasonalPv, yieldToEventLoop } from "./fixtures";

const AUXILIARY_W = [0, 15, 30, 50] as const;
const TOL = 1e-6;

const specWith = (auxiliaryPowerW: number): BatterySpec => ({
  ...DEFAULT_BATTERY_SPEC,
  auxiliaryPowerW,
});

const sum = (values: readonly number[]): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

function inflexibleLoad(scenario: PreparedScenario, year: number): number[] {
  const heatPump = scenario.heatPump?.component.profile;
  return scenario.householdByYear[year].map((h, i) => h + (heatPump?.[i] ?? 0));
}

/** EV plan for a given standby reservation, straight from the vehicle model. */
function planFor(
  scenario: PreparedScenario,
  year: number,
  auxiliaryPowerW: number,
): EvSurplusLoadResult {
  return resolveEvSurplusLoadForYear({
    evInput: scenario.evConfig!,
    year,
    pvKwh: scenario.capturedPvByYear[year],
    inflexibleLoadKwh: inflexibleLoad(scenario, year),
    auxiliaryKwhPerStep: (auxiliaryPowerW / 1000) * TIME_STEP_HOURS_15,
  });
}

/** Meter flows without storage for one EV plan, per step. */
function referenceWithoutStorage(
  scenario: PreparedScenario,
  year: number,
  plan: EvSurplusLoadResult,
) {
  const inflexible = inflexibleLoad(scenario, year);
  const pv = scenario.capturedPvByYear[year];
  let gridImport = 0;
  let gridExport = 0;
  let load = 0;
  for (let i = 0; i < pv.length; i++) {
    const evHome = plan.component.profile[i];
    const evGrid = plan.gridOnlyKwh[i];
    const pvServable = inflexible[i] + (evHome - evGrid);
    const direct = Math.min(pv[i], pvServable);
    gridImport += pvServable - direct + evGrid;
    gridExport += pv[i] - direct;
    load += inflexible[i] + evHome;
  }
  return { gridImport, gridExport, load };
}

const dayAndNight = evWindowBounded(evClock(18, 0), evClock(16, 0));
const midday = evWindowBounded(evClock(9, 0), evClock(17, 0));
const EV_FIRST = EV_MODES["ev-first"]!;

const SCENARIOS: Record<string, Partial<PrepareScenarioInput>> = {
  "high PV surplus, no heat pump": { ev: EV_FIRST, heatPumpEnabled: false },
  "high PV surplus, heat pump": { ev: EV_FIRST },
  "low PV surplus": {
    ev: EV_FIRST,
    getPvForYear: (year) => seasonalPv(year).map((value) => value * 0.3),
  },
  "low charging power, short window, tight departure": {
    ev: ev({
      chargingStrategy: "pv-surplus",
      homeWindow: { WD: midday, SA: midday, SU: midday },
      maxHomeChargePowerKw: 1.8,
      reserveKwh: 20,
    }),
  },
  "high charging power, overnight connection": {
    ev: ev({
      chargingStrategy: "pv-surplus",
      homeWindow: { WD: dayAndNight, SA: dayAndNight, SU: dayAndNight },
      maxHomeChargePowerKw: 11,
      reserveKwh: 5,
    }),
  },
};

describe("EV-first 0 kWh comparison case without battery standby reservation", () => {
  for (const [name, overrides] of Object.entries(SCENARIOS)) {
    it(`${name}: meter flows equal the plan without any reservation`, async () => {
      const scenario = await prepareScenario(scenarioInput(overrides));
      const kernel = await runScenarioKernel(scenario, { batterySizes: [5] });
      let reservationEffect = 0;
      for (const yearRow of kernel.years) {
        const baseline = baselineMeterYear(yearRow);
        const expected = referenceWithoutStorage(
          scenario,
          yearRow.year,
          planFor(scenario, yearRow.year, 0),
        );
        const withReservation = referenceWithoutStorage(
          scenario,
          yearRow.year,
          planFor(scenario, yearRow.year, 15),
        );
        reservationEffect += Math.abs(withReservation.gridImport - expected.gridImport);
        expect(Math.abs(baseline.loadKwh - expected.load)).toBeLessThan(TOL);
        expect(Math.abs(baseline.gridImportKwh - expected.gridImport)).toBeLessThan(TOL);
        expect(Math.abs(baseline.gridExportKwh - expected.gridExport)).toBeLessThan(TOL);
      }
      // The scenario must be able to show the defect.
      expect(reservationEffect).toBeGreaterThan(0.01);
      await yieldToEventLoop();
    }, 60_000);
  }

  it("does not depend on the standby power of the battery specification", async () => {
    const scenario = await prepareScenario(scenarioInput({ ev: EV_FIRST }));
    const baselines: string[] = [];
    for (const auxiliaryPowerW of AUXILIARY_W) {
      for (const backupReserveKwh of [0, 2]) {
        const kernel = await runScenarioKernel(scenario, {
          batterySizes: [5],
          batterySpec: specWith(auxiliaryPowerW),
          backupReserveKwh,
        });
        baselines.push(JSON.stringify(kernel.years.map(baselineMeterYear)));
        await yieldToEventLoop();
      }
    }
    expect(new Set(baselines).size).toBe(1);
    // Anchored to the 0 W plan, so "constant" cannot mean "always 15 W".
    const first = JSON.parse(baselines[0]) as ReturnType<typeof baselineMeterYear>[];
    for (const row of first) {
      const expected = referenceWithoutStorage(
        scenario,
        row.weatherYear,
        planFor(scenario, row.weatherYear, 0),
      );
      expect(Math.abs(row.gridImportKwh - expected.gridImport)).toBeLessThan(TOL);
    }
  }, 120_000);
});

describe("EV-first battery rows reserve the standby power the kernel simulates", () => {
  for (const auxiliaryPowerW of AUXILIARY_W) {
    for (const backupReserveKwh of [0, 2]) {
      it(`${auxiliaryPowerW} W, reserve ${backupReserveKwh} kWh`, async () => {
        const scenario = await prepareScenario(scenarioInput({ ev: EV_FIRST }));
        const spec = specWith(auxiliaryPowerW);
        const kernel = await runScenarioKernel(scenario, {
          batterySizes: [5, 10],
          batterySpec: spec,
          backupReserveKwh,
        });
        for (const yearRow of kernel.years) {
          const plan = planFor(scenario, yearRow.year, auxiliaryPowerW);
          const inflexible = inflexibleLoad(scenario, yearRow.year);
          const load = inflexible.map((value, i) => value + plan.component.profile[i]);
          const pv = scenario.capturedPvByYear[yearRow.year];
          for (const row of yearRow.batteries) {
            const direct = calculateBatterySimulation(
              load,
              pv,
              row.usableCapacityKwh,
              spec,
              backupReserveKwh,
              { timeStepHours: TIME_STEP_HOURS_15, evGridOnlyKwh: plan.gridOnlyKwh },
            );
            expect(Math.abs(row.gridToHouseholdKwh - direct.gridToHouseholdKwh)).toBeLessThan(TOL);
            expect(Math.abs(row.gridToAuxiliaryKwh - direct.gridToAuxiliaryKwh)).toBeLessThan(TOL);
            expect(Math.abs(row.gridExportKwh - direct.gridExportKwh)).toBeLessThan(TOL);
            expect(Math.abs(row.batteryDischargedKwh - direct.totalDischargedKwh)).toBeLessThan(TOL);
            expect(row.auxiliaryConsumptionKwh).toBeCloseTo((auxiliaryPowerW * 8760) / 1000, 6);
          }
        }
        await yieldToEventLoop();
      }, 60_000);
    }
  }
});

describe("EV-first demand, grid charging and energy conservation", () => {
  it("keeps grid-only charging in the grid import and serves the same mobility demand", async () => {
    const scenario = await prepareScenario(scenarioInput({ ev: EV_FIRST }));
    const kernel = await runScenarioKernel(scenario, { batterySizes: [5] });
    for (const yearRow of kernel.years) {
      const baseline = baselineMeterYear(yearRow);
      const without = planFor(scenario, yearRow.year, 0);
      const withBattery = planFor(scenario, yearRow.year, 15);
      const gridOnly = sum(without.gridOnlyKwh);
      expect(gridOnly).toBeGreaterThan(0);
      // All grid-only energy is import; the rest of the import is household
      // and heat-pump demand that PV did not cover in its own step.
      const pv = scenario.capturedPvByYear[yearRow.year];
      const uncovered = inflexibleLoad(scenario, yearRow.year).reduce(
        (total, load, i) => total + Math.max(0, load - pv[i]),
        0,
      );
      expect(Math.abs(baseline.gridImportKwh - (uncovered + gridOnly))).toBeLessThan(TOL);
      // PV + import = load + export.
      expect(
        Math.abs(
          baseline.pvKwh + baseline.gridImportKwh - baseline.loadKwh - baseline.gridExportKwh,
        ),
      ).toBeLessThan(TOL);
      // Same driving demand, fully served in both plans.
      for (const plan of [without, withBattery]) {
        expect(plan.meta.annualDrivingDemandKwh).toBe(without.meta.annualDrivingDemandKwh);
        expect(plan.meta.drivingUnservedKwh).toBeLessThan(1e-9);
        expect(Math.abs(plan.meta.drivingServedKwh - plan.meta.annualDrivingDemandKwh)).toBeLessThan(TOL);
        expect(plan.component.profile).toHaveLength(STEPS_PER_NON_LEAP_YEAR_15);
        const maxStep = scenario.evConfig!.maxHomeChargePowerKw * TIME_STEP_HOURS_15;
        expect(Math.max(...plan.component.profile)).toBeLessThanOrEqual(maxStep + 1e-9);
      }
      // Without a reservation PV can only replace grid charging, never add it.
      expect(gridOnly).toBeLessThan(sum(withBattery.gridOnlyKwh));
    }
  }, 60_000);

  it("leaves no usable PV surplus in a grid-charging step without storage", async () => {
    // Connected car, spare charging power and grid charging in the same step:
    // then all PV surplus must already be in the car. The former 15 W
    // reservation left up to 3.75 Wh per step unused.
    const scenario = await prepareScenario(scenarioInput({ ev: EV_FIRST }));
    const year = scenario.years[0];
    const plan = planFor(scenario, year, 0);
    const inflexible = inflexibleLoad(scenario, year);
    const pv = scenario.capturedPvByYear[year];
    const maxStep = scenario.evConfig!.maxHomeChargePowerKw * TIME_STEP_HOURS_15;
    let unused = 0;
    let steps = 0;
    for (let i = 0; i < pv.length; i++) {
      const grid = plan.gridOnlyKwh[i];
      const home = plan.component.profile[i];
      if (grid <= 1e-9 || home >= maxStep - 1e-9) continue;
      steps += 1;
      unused += Math.max(0, pv[i] - inflexible[i] - (home - grid));
    }
    expect(steps).toBeGreaterThan(0);
    expect(unused).toBeLessThan(TOL);
  }, 60_000);
});

describe("other charging strategies", () => {
  for (const mode of ["none", "standardladen", "storage-first"] as const) {
    it(`${mode}: 0 kWh case is unaffected by the battery specification`, async () => {
      const rows: string[] = [];
      for (const auxiliaryPowerW of AUXILIARY_W) {
        const scenario = await prepareScenario(scenarioInput({ ev: EV_MODES[mode] }));
        const kernel: PhysicalKernelResult = await runScenarioKernel(scenario, {
          batterySizes: [5],
          batterySpec: specWith(auxiliaryPowerW),
        });
        expect(kernel.zeroStorageBaselineVersion).toBeUndefined();
        rows.push(JSON.stringify(kernel.years.map(baselineMeterYear)));
        await yieldToEventLoop();
      }
      expect(new Set(rows).size).toBe(1);
    }, 60_000);
  }
});

describe("operating years (SPEICHERWERT physics input)", () => {
  it("EV-first benefit is measured against the plan without reservation", async () => {
    const scenario = await prepareScenario(scenarioInput({ ev: EV_FIRST }));
    const result = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [5, 12],
      operatingYears: [1, 15],
      onProgress: () => yieldToEventLoop(),
    });
    for (const [w, year] of scenario.years.entries()) {
      const expected = referenceWithoutStorage(scenario, year, planFor(scenario, year, 0));
      const base = result.baseline.weatherYears[w];
      expect(Math.abs(base.gridImportKwh - expected.gridImport)).toBeLessThan(TOL);
      expect(Math.abs(base.gridExportKwh - expected.gridExport)).toBeLessThan(TOL);
      expect(Math.abs(base.loadKwh - expected.load)).toBeLessThan(TOL);
    }
  }, 120_000);
});

describe("EV-first dispatch helper of the robustness analysis, by hand", () => {
  it("offers PV − load to the car without storage and 3.75 Wh less in the battery runs", async () => {
    const scenario = await prepareScenario(scenarioInput({ ev: EV_MODES["ev-first"], years: [2019] }));
    // 0.6 kWh PV per step from 08:00 to 16:00, constant load 0.1 kWh per step:
    // 0.5 kWh is left for the car (below its 3.7 kW × 0.25 h = 0.925 kWh);
    // 15 W × 0.25 h = 0.00375 kWh less when a battery system must be supplied.
    const pvKwh = Array.from({ length: 35040 }, (_, i) => (i % 96 >= 32 && i % 96 < 64 ? 0.6 : 0));
    const plan = scenario.dispatchEvSurplus!({
      year: 2019,
      inflexibleLoadKwh: new Array<number>(35040).fill(0.1),
      pvKwh,
    });
    const largestPvCharge = (p: { component: { profile: readonly number[] }; gridOnlyKwh: readonly number[] }) =>
      p.component.profile.reduce((max, value, i) => Math.max(max, value - p.gridOnlyKwh[i]), 0);
    expect(largestPvCharge(plan.withoutStorage)).toBeCloseTo(0.5, 12);
    expect(largestPvCharge(plan)).toBeCloseTo(0.49625, 12);
  });
});
