import { describe, expect, it } from "vitest";
import {
  DEFAULT_BATTERY_SPEC,
  TIME_STEP_HOURS_15,
  STEPS_PER_NON_LEAP_YEAR_15,
  calculateBatterySimulation,
  calculateEigenverbrauch,
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "./index";
import { runPhysicalKernel } from "./physicalKernel";

/**
 * Regression: 0 kWh baseline for EV-first PV-surplus charging.
 *
 * The grid-only EV top-up (`evGridOnlyKwh`) must stay on the grid in the
 * baseline exactly as in the battery runs. Before the fix the baseline was
 * Σ min(pv, load), so PV served part of that top-up and both baseline grid
 * import and grid export were understated.
 *
 * Fixture (deliberately exaggerated so the discrepancy is large and exact;
 * real EV-first profiles leave at most the 15 W auxiliary reservation of PV
 * in a grid slot, see research/ev-first-baseline-discrepancy/REPORT.md).
 * All energies are dyadic, so every sum below is exact in float64.
 * Per day (96 quarter-hour slots):
 *   inflexible load 0.125 kWh/step all day
 *   PV 0.75 kWh/step in slots 40–63 (10:00–16:00), else 0
 *   EV surplus 0.5 kWh/step in slots 40–55, 0.25 kWh/step in slots 56–59
 *   EV grid-only 0.5 kWh/step in slots 56–59 (daylight, PV left over)
 *   EV grid-only 0.5 kWh/step in slots 88–91 (night, no PV)
 * Misattributed PV per daylight grid slot:
 *   min(0.75, 0.875) − min(0.75, 0.375) = 0.375 kWh → 1.5 kWh/day
 */
const STEPS = STEPS_PER_NON_LEAP_YEAR_15;
const DAYS = STEPS / 96;
const MISATTRIBUTED_PER_YEAR_KWH = DAYS * 4 * 0.375; // 547.5
const GRID_ONLY_PER_YEAR_KWH = DAYS * 8 * 0.5; // 1460
const YEARS = [2019, 2020] as const;

function fixture() {
  const pv = new Array<number>(STEPS).fill(0);
  const load = new Array<number>(STEPS).fill(0);
  const gridOnly = new Array<number>(STEPS).fill(0);
  for (let i = 0; i < STEPS; i++) {
    const slot = i % 96;
    let ev = 0;
    let grid = 0;
    if (slot >= 40 && slot < 64) pv[i] = 0.75;
    if (slot >= 40 && slot < 56) ev = 0.5;
    if (slot >= 56 && slot < 60) {
      ev = 0.25;
      grid = 0.5;
    }
    if (slot >= 88 && slot < 92) grid = 0.5;
    gridOnly[i] = grid;
    load[i] = 0.125 + ev + grid;
  }
  return { pv, load, gridOnly };
}

const sum = (values: readonly number[]): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

describe("0 kWh baseline with EV-first grid-only top-up", () => {
  const { pv, load, gridOnly } = fixture();
  const loadSum = sum(load);
  const pvSum = sum(pv);
  const legacySc0 = calculateEigenverbrauch(load, pv);

  const run = (withGridOnly: boolean, sizes = [3, 10, 30]) =>
    runPhysicalKernel({
      years: YEARS,
      batterySizes: sizes,
      getLoadForYear: () => load,
      getPvForYear: () => pv,
      ...(withGridOnly ? { getEvGridOnlyForYear: () => gridOnly } : {}),
      timeStepHours: TIME_STEP_HOURS_15,
    });

  it("fixture produces a nonzero, exact discrepancy", () => {
    let expected = 0;
    for (let i = 0; i < STEPS; i++) {
      expected += Math.min(pv[i], load[i]) - Math.min(pv[i], load[i] - gridOnly[i]);
    }
    expect(expected).toBe(MISATTRIBUTED_PER_YEAR_KWH);
    expect(MISATTRIBUTED_PER_YEAR_KWH).toBe(547.5);
  });

  it("keeps the whole grid-only top-up out of PV self-consumption", () => {
    const kernel = run(true);
    for (const year of kernel.years) {
      expect(year.selfConsumptionWithoutStorageKwh).toBe(
        legacySc0 - MISATTRIBUTED_PER_YEAR_KWH
      );
      // Independent reference: PV serves only load − gridOnly.
      let reference = 0;
      for (let i = 0; i < STEPS; i++) {
        reference += Math.min(pv[i], load[i] - gridOnly[i]);
      }
      expect(year.selfConsumptionWithoutStorageKwh).toBe(reference);
      expect(year.loadKwh).toBe(loadSum);
      expect(year.pvYieldKwh).toBe(pvSum);
    }
    expect(kernel.averageSelfConsumptionWithoutStorageKwh).toBe(
      legacySc0 - MISATTRIBUTED_PER_YEAR_KWH
    );
  });

  it("raises baseline grid import and export by exactly the misattributed energy", () => {
    const kernel = run(true);
    const sc0 = kernel.averageSelfConsumptionWithoutStorageKwh;
    const importBefore = loadSum - legacySc0;
    const exportBefore = pvSum - legacySc0;
    const importAfter = loadSum - sc0;
    const exportAfter = pvSum - sc0;
    expect(importAfter - importBefore).toBe(MISATTRIBUTED_PER_YEAR_KWH);
    expect(exportAfter - exportBefore).toBe(MISATTRIBUTED_PER_YEAR_KWH);
    // The top-up is counted entirely as grid import.
    expect(importAfter).toBeGreaterThanOrEqual(GRID_ONLY_PER_YEAR_KWH);
  });

  it("leaves nonzero battery sizes identical to the standalone battery run", () => {
    const kernel = run(true);
    for (const year of kernel.years) {
      for (const row of year.batteries) {
        const direct = calculateBatterySimulation(
          load,
          pv,
          row.usableCapacityKwh,
          DEFAULT_BATTERY_SPEC,
          0,
          { timeStepHours: TIME_STEP_HOURS_15, evGridOnlyKwh: gridOnly }
        );
        expect(row.selfConsumptionWithStorageKwh).toBe(
          direct.selfConsumptionWithStorage
        );
        expect(row.gridToHouseholdKwh).toBe(direct.gridToHouseholdKwh);
        expect(row.gridToAuxiliaryKwh).toBe(direct.gridToAuxiliaryKwh);
        expect(row.gridExportKwh).toBe(direct.gridExportKwh);
        expect(row.batteryDischargedKwh).toBe(direct.totalDischargedKwh);
        expect(row.batteryChargedKwh).toBe(direct.totalChargedKwh);
        expect(row.energyBalanceErrorKwh).toBe(direct.energyBalanceErrorKwh);
        // Battery rows also keep the whole top-up on the grid.
        expect(row.gridImportKwh).toBeGreaterThanOrEqual(GRID_ONLY_PER_YEAR_KWH);
      }
    }
  });

  it("is consistent with battery rows in the limit of a tiny battery without standby", () => {
    // With no auxiliary draw, no self-discharge and a near-zero capacity the
    // battery run must converge to the corrected baseline, not the legacy one.
    const spec = { ...DEFAULT_BATTERY_SPEC, auxiliaryPowerW: 0, selfDischargePerMonth: 0 };
    const kernel = runPhysicalKernel({
      years: [2019],
      batterySizes: [1e-9],
      getLoadForYear: () => load,
      getPvForYear: () => pv,
      getEvGridOnlyForYear: () => gridOnly,
      batterySpec: spec,
      timeStepHours: TIME_STEP_HOURS_15,
    });
    const year = kernel.years[0]!;
    const row = year.batteries[0]!;
    const baselineImport = year.loadKwh - year.selfConsumptionWithoutStorageKwh;
    const baselineExport = year.pvYieldKwh - year.selfConsumptionWithoutStorageKwh;
    expect(Math.abs(row.gridImportKwh - baselineImport)).toBeLessThan(1e-6);
    expect(Math.abs(row.gridExportKwh - baselineExport)).toBeLessThan(1e-6);
  });

  it("leaves the baseline unchanged when no grid-only series is supplied", () => {
    const kernel = run(false);
    for (const year of kernel.years) {
      expect(Object.is(year.selfConsumptionWithoutStorageKwh, legacySc0)).toBe(true);
    }
    const undefinedSeries = runPhysicalKernel({
      years: [2019],
      batterySizes: [10],
      getLoadForYear: () => load,
      getPvForYear: () => pv,
      getEvGridOnlyForYear: () => undefined,
      timeStepHours: TIME_STEP_HOURS_15,
    });
    expect(
      Object.is(undefinedSeries.years[0]!.selfConsumptionWithoutStorageKwh, legacySc0)
    ).toBe(true);
  });

  it("marks only grid-only runs with zero-storage-baseline/v2 and keeps the battery model version", () => {
    const corrected = run(true);
    const plain = run(false);
    expect(corrected.zeroStorageBaselineVersion).toBe("zero-storage-baseline/v2");
    expect(ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY).toBe("zero-storage-baseline/v2");
    expect("zeroStorageBaselineVersion" in plain).toBe(false);
    expect(corrected.batteryModelVersion).toBe("1.3.1");
    expect(plain.batteryModelVersion).toBe("1.3.1");
  });

  describe("own EV plan of the case without storage (v3)", () => {
    // Without a standby reservation the car takes 0.25 kWh more PV and
    // 0.25 kWh less grid energy in each daylight grid slot, and it needs
    // 0.125 kWh less from the grid in one night slot per day.
    const load0 = load.slice();
    const gridOnly0 = gridOnly.slice();
    for (let i = 0; i < STEPS; i++) {
      const slot = i % 96;
      if (slot >= 56 && slot < 60) gridOnly0[i] -= 0.25;
      if (slot === 91) {
        gridOnly0[i] -= 0.125;
        load0[i] -= 0.125;
      }
    }
    const runV3 = () =>
      runPhysicalKernel({
        years: YEARS,
        batterySizes: [3, 10, 30],
        getLoadForYear: () => load,
        getPvForYear: () => pv,
        getEvGridOnlyForYear: () => gridOnly,
        getEvFirstWithoutStorageForYear: () => ({ loadKwh: load0, evGridOnlyKwh: gridOnly0 }),
        timeStepHours: TIME_STEP_HOURS_15,
      });

    it("takes self-consumption and load of the 0 kWh case from that plan", () => {
      const v2 = run(true);
      const v3 = runV3();
      expect(v3.zeroStorageBaselineVersion).toBe("zero-storage-baseline/v3");
      expect(ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY).toBe("zero-storage-baseline/v3");
      for (const [i, year] of v3.years.entries()) {
        const before = v2.years[i];
        expect(year.selfConsumptionWithoutStorageKwh).toBe(
          before.selfConsumptionWithoutStorageKwh + DAYS * 4 * 0.25
        );
        expect(year.loadWithoutStorageKwh).toBe(loadSum - DAYS * 0.125);
        expect(year.loadKwh).toBe(loadSum);
        // All grid-only EV energy of that plan is baseline grid import.
        expect(
          year.loadWithoutStorageKwh! - year.selfConsumptionWithoutStorageKwh
        ).toBeGreaterThanOrEqual(sum(gridOnly0));
      }
      expect(v3.averageLoadWithoutStorageKwhAnnual).toBe(loadSum - DAYS * 0.125);
    });

    it("does not change any battery row", () => {
      const v2 = run(true);
      const v3 = runV3();
      expect(v3.years.map((y) => y.batteries)).toStrictEqual(v2.years.map((y) => y.batteries));
      expect(v3.batteryModelVersion).toBe(v2.batteryModelVersion);
    });

    it("adds no field to runs without that plan", () => {
      for (const kernel of [run(true), run(false)]) {
        expect("averageLoadWithoutStorageKwhAnnual" in kernel).toBe(false);
        for (const year of kernel.years) expect("loadWithoutStorageKwh" in year).toBe(false);
      }
    });

    it("rejects the plan without an EV-first battery plan and with a wrong length", () => {
      const base = {
        years: [2019],
        batterySizes: [10],
        getLoadForYear: () => load,
        getPvForYear: () => pv,
        timeStepHours: TIME_STEP_HOURS_15,
      };
      expect(() =>
        runPhysicalKernel({
          ...base,
          getEvFirstWithoutStorageForYear: () => ({ loadKwh: load0, evGridOnlyKwh: gridOnly0 }),
        })
      ).toThrow(/needs getEvGridOnlyForYear/);
      expect(() =>
        runPhysicalKernel({
          ...base,
          getEvGridOnlyForYear: () => gridOnly,
          getEvFirstWithoutStorageForYear: () => ({ loadKwh: load0.slice(1), evGridOnlyKwh: gridOnly0 }),
        })
      ).toThrow(/load without storage year 2019/);
    });
  });

  it("rejects a grid-only series that does not fit the load", () => {
    const tooLarge = gridOnly.slice();
    tooLarge[100] = load[100] + 1;
    expect(() =>
      runPhysicalKernel({
        years: [2019],
        batterySizes: [10],
        getLoadForYear: () => load,
        getPvForYear: () => pv,
        getEvGridOnlyForYear: () => tooLarge,
        timeStepHours: TIME_STEP_HOURS_15,
      })
    ).toThrow(/outside the step load/);
    expect(() =>
      runPhysicalKernel({
        years: [2019],
        batterySizes: [10],
        getLoadForYear: () => load,
        getPvForYear: () => pv,
        getEvGridOnlyForYear: () => gridOnly.slice(1),
        timeStepHours: TIME_STEP_HOURS_15,
      })
    ).toThrow(/length must match/);
  });
});
