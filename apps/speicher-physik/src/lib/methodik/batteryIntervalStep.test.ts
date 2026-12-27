import { describe, expect, it } from "vitest";

import {
  calculateBatterySimulation,
  DEFAULT_BATTERY_SPEC,
  TIME_STEP_HOURS_15,
  resolveHybridBatteryPowerLimitKw,
} from "../../../../../packages/pv-core";

import {
  BATTERY_INTERVAL_SCENARIOS,
  getBatteryIntervalModelParams,
  simulateBatteryIntervalStep,
  type BatteryIntervalInputs,
} from "./batteryIntervalStep";

const DT = TIME_STEP_HOURS_15;
const TOL = 1e-12;

function specNoSelfDischarge() {
  return { ...DEFAULT_BATTERY_SPEC, selfDischargePerMonth: 0 };
}

/** Kernel starts at minSoc = clamp(reserve/C). Compare when demo SoC equals that. */
function expectMatchesKernelWhenSocEqualsMinSoc(
  capacityKwh: number,
  reserveKwh: number,
  pvPowerKw: number,
  loadPowerKw: number
) {
  const maxSoc = DEFAULT_BATTERY_SPEC.depthOfDischarge;
  const minSoc = Math.min(
    Math.max(reserveKwh / capacityKwh, 0),
    maxSoc
  );
  const inputs: BatteryIntervalInputs = {
    pvPowerKw,
    loadPowerKw,
    usableCapacityKwh: capacityKwh,
    socAfterSelfDischarge: minSoc,
    reserveKwh,
  };
  const demo = simulateBatteryIntervalStep(inputs, DEFAULT_BATTERY_SPEC, DT);
  const kernel = calculateBatterySimulation(
    [loadPowerKw * DT],
    [pvPowerKw * DT],
    capacityKwh,
    specNoSelfDischarge(),
    reserveKwh,
    { timeStepHours: DT, includeHourly: true }
  );

  expect(demo.directPvToHouseholdKwh).toBeCloseTo(
    kernel.directPvToHouseholdKwh,
    12
  );
  expect(demo.directPvToAuxiliaryKwh).toBeCloseTo(
    kernel.directPvToAuxiliaryKwh,
    12
  );
  expect(demo.chargePathKwh).toBeCloseTo(kernel.totalChargedKwh, 12);
  expect(demo.storedKwh).toBeCloseTo(kernel.totalChargedStoredKwh, 12);
  expect(demo.dischargeAcKwh).toBeCloseTo(kernel.totalDischargedKwh, 12);
  expect(demo.dischargeFromSocKwh).toBeCloseTo(
    kernel.totalDischargedFromSocKwh,
    12
  );
  expect(demo.chargeLossKwh).toBeCloseTo(kernel.chargeLossKwh, 12);
  expect(demo.dischargeLossKwh).toBeCloseTo(kernel.dischargeLossKwh, 12);
  expect(demo.gridToHouseholdKwh).toBeCloseTo(kernel.gridToHouseholdKwh, 12);
  expect(demo.gridToAuxiliaryKwh).toBeCloseTo(kernel.gridToAuxiliaryKwh, 12);
  expect(demo.gridExportKwh).toBeCloseTo(kernel.gridExportKwh, 12);
  expect(demo.socAfter).toBeCloseTo(kernel.socHourly[0], 12);
  expect(demo.auxiliaryKwh).toBeCloseTo(kernel.auxiliaryConsumptionKwh, 12);
}

describe("simulateBatteryIntervalStep", () => {
  it("uses production hybrid efficiencies and power curve", () => {
    const params = getBatteryIntervalModelParams();
    expect(params.pvToBatteryEfficiency).toBe(0.98);
    expect(params.batteryChargeEfficiency).toBe(0.99);
    expect(params.batteryDischargeEfficiency).toBe(0.99);
    expect(params.batteryToAcEfficiency).toBe(0.98);
    expect(params.etaCharge).toBeCloseTo(0.9702, 12);
    expect(params.etaDischarge).toBeCloseTo(0.9702, 12);
    expect(params.auxiliaryPowerW).toBe(15);
    expect(resolveHybridBatteryPowerLimitKw(5)).toBe(2.5);
    expect(resolveHybridBatteryPowerLimitKw(6)).toBe(5);
  });

  it("matches the documented charge-path Rechenbeispiel", () => {
    const demo = simulateBatteryIntervalStep(
      BATTERY_INTERVAL_SCENARIOS.ladung
    );
    expect(demo.pvKwh).toBeCloseTo(2, 12);
    expect(demo.loadKwh).toBeCloseTo(0.5, 12);
    expect(demo.directPvToHouseholdKwh).toBeCloseTo(0.5, 12);
    expect(demo.auxiliaryKwh).toBeCloseTo(0.00375, 12);
    expect(demo.directPvToAuxiliaryKwh).toBeCloseTo(0.00375, 12);
    expect(demo.chargePathKwh).toBeCloseTo(1.25, 12);
    expect(demo.storedKwh).toBeCloseTo(1.21275, 12);
    expect(demo.chargeLossKwh).toBeCloseTo(0.03725, 12);
    expect(demo.gridExportKwh).toBeCloseTo(0.24625, 12);
    expect(demo.dischargeAcKwh).toBeCloseTo(0, 12);
    expect(demo.socAfter).toBeCloseTo(0.521275, 12);
    expect(demo.powerLimitKw).toBe(5);
    expect(Math.abs(demo.acBalanceErrorKwh)).toBeLessThan(TOL);
    expect(Math.abs(demo.energyBalanceErrorKwh)).toBeLessThan(TOL);
  });

  it("matches the kernel whenever demo SoC equals minSoc", () => {
    expectMatchesKernelWhenSocEqualsMinSoc(10, 0, 8, 2);
    expectMatchesKernelWhenSocEqualsMinSoc(10, 0, 0.5, 3);
    expectMatchesKernelWhenSocEqualsMinSoc(10, 2, 0, 4);
    expectMatchesKernelWhenSocEqualsMinSoc(5, 0, 6, 1);
    expectMatchesKernelWhenSocEqualsMinSoc(6, 0, 6, 1);
    expectMatchesKernelWhenSocEqualsMinSoc(10, 10, 4, 1);
    expectMatchesKernelWhenSocEqualsMinSoc(8, 12, 3, 2);
  });

  it("covers surplus, deficit, empty, full, reserve and aux paths", () => {
    const surplus = simulateBatteryIntervalStep({
      pvPowerKw: 10,
      loadPowerKw: 1,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.2,
      reserveKwh: 0,
    });
    expect(surplus.chargePathKwh).toBeGreaterThan(0);
    expect(surplus.gridExportKwh).toBeGreaterThan(0);

    const deficit = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 4,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.5,
      reserveKwh: 0,
    });
    expect(deficit.dischargeAcKwh).toBeGreaterThan(0);
    expect(deficit.gridToHouseholdKwh).toBe(0);

    const deepDeficit = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 8,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.15,
      reserveKwh: 0,
    });
    expect(deepDeficit.dischargeAcKwh).toBeGreaterThan(0);
    expect(deepDeficit.gridToHouseholdKwh).toBeGreaterThan(0);

    const empty = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 2,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0,
      reserveKwh: 0,
    });
    expect(empty.dischargeAcKwh).toBe(0);
    expect(empty.gridToHouseholdKwh).toBeCloseTo(0.5, 12);

    const full = simulateBatteryIntervalStep({
      pvPowerKw: 8,
      loadPowerKw: 0,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 1,
      reserveKwh: 0,
    });
    expect(full.chargePathKwh).toBe(0);
    expect(full.gridExportKwh).toBeCloseTo(2 - 0.00375, 12);

    const belowReserve = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 3,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.1,
      reserveKwh: 2,
    });
    expect(belowReserve.minSoc).toBeCloseTo(0.2, 12);
    expect(belowReserve.dischargeAcKwh).toBe(0);
    // Battery model 1.3.0: the 1 kWh deficit is restored from the grid (no PV),
    // through the charge path (η = 0.9702), not by setting the SoC.
    expect(belowReserve.pvToReserveKwh).toBe(0);
    expect(belowReserve.gridToReserveKwh).toBeCloseTo(1 / 0.9702, 12);
    expect(belowReserve.storedKwh).toBeCloseTo(1, 12);
    expect(belowReserve.socAfter).toBeCloseTo(0.2, 12);
    expect(belowReserve.gridToHouseholdKwh).toBeCloseTo(0.75, 12);
    expect(belowReserve.gridImportTotalKwh).toBeCloseTo(
      belowReserve.gridToHouseholdKwh + belowReserve.gridToAuxiliaryKwh + belowReserve.gridToReserveKwh,
      12,
    );
    expect(Math.abs(belowReserve.energyBalanceErrorKwh)).toBeLessThan(TOL);
    expect(Math.abs(belowReserve.acBalanceErrorKwh)).toBeLessThan(TOL);

    // PV first: enough surplus restores the reserve without grid energy.
    const pvRestore = simulateBatteryIntervalStep({
      pvPowerKw: 8,
      loadPowerKw: 0,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.19,
      reserveKwh: 2,
    });
    expect(pvRestore.gridToReserveKwh).toBe(0);
    expect(pvRestore.pvToReserveKwh).toBeCloseTo(0.1 / 0.9702, 12);
    expect(Math.abs(pvRestore.acBalanceErrorKwh)).toBeLessThan(TOL);

    const reserveGtCapacity = simulateBatteryIntervalStep({
      pvPowerKw: 4,
      loadPowerKw: 1,
      usableCapacityKwh: 5,
      socAfterSelfDischarge: 0.5,
      reserveKwh: 8,
    });
    expect(reserveGtCapacity.minSoc).toBe(1);
    expect(reserveGtCapacity.dischargeAcKwh).toBe(0);

    const limit5 = simulateBatteryIntervalStep({
      pvPowerKw: 10,
      loadPowerKw: 0,
      usableCapacityKwh: 5,
      socAfterSelfDischarge: 0,
      reserveKwh: 0,
    });
    expect(limit5.powerLimitKw).toBe(2.5);
    expect(limit5.chargePathKwh).toBeCloseTo(0.625, 12);

    const limit6 = simulateBatteryIntervalStep({
      pvPowerKw: 10,
      loadPowerKw: 0,
      usableCapacityKwh: 6,
      socAfterSelfDischarge: 0,
      reserveKwh: 0,
    });
    expect(limit6.powerLimitKw).toBe(5);
    expect(limit6.chargePathKwh).toBeCloseTo(1.25, 12);

    const auxFromPv = simulateBatteryIntervalStep({
      pvPowerKw: 1,
      loadPowerKw: 0,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 1,
      reserveKwh: 0,
    });
    expect(auxFromPv.directPvToAuxiliaryKwh).toBeCloseTo(0.00375, 12);
    expect(auxFromPv.gridToAuxiliaryKwh).toBe(0);

    const auxFromBatt = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 0,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.5,
      reserveKwh: 0,
    });
    expect(auxFromBatt.batteryToAuxiliaryKwh).toBeCloseTo(0.00375, 12);
    expect(auxFromBatt.gridToAuxiliaryKwh).toBe(0);

    const auxFromGrid = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 0,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0,
      reserveKwh: 0,
    });
    expect(auxFromGrid.gridToAuxiliaryKwh).toBeCloseTo(0.00375, 12);

    for (const result of [
      surplus,
      deficit,
      empty,
      full,
      belowReserve,
      reserveGtCapacity,
      limit5,
      limit6,
      auxFromPv,
      auxFromBatt,
      auxFromGrid,
    ]) {
      expect(Math.abs(result.acBalanceErrorKwh)).toBeLessThan(TOL);
      expect(Math.abs(result.energyBalanceErrorKwh)).toBeLessThan(TOL);
    }
  });

  it("does not invent energy when SoC is clamped only for numerical safety", () => {
    const result = simulateBatteryIntervalStep({
      pvPowerKw: 0,
      loadPowerKw: 5,
      usableCapacityKwh: 10,
      socAfterSelfDischarge: 0.05,
      reserveKwh: 2,
    });
    // Battery model 1.3.0: the 1.5 kWh deficit exceeds the 5 kW · 0.25 h
    // charge budget, so only η · 1.25 kWh is restored; the rest stays a
    // deficit (no upward clamp, no invented energy).
    expect(result.gridToReserveKwh).toBeCloseTo(1.25, 12);
    expect(result.socAfter).toBeCloseTo(0.05 + (1.25 * 0.9702) / 10, 12);
    expect(result.socAfter).toBeLessThan(result.minSoc);
    expect(result.dischargeAcKwh).toBe(0);
    expect(Math.abs(result.energyBalanceErrorKwh)).toBeLessThan(TOL);
    expect(Math.abs(result.acBalanceErrorKwh)).toBeLessThan(TOL);
  });
});

describe("simulateBatteryIntervalStep: 1.3.1 charging boundary", () => {
  it.each([0.9, 0.95, 0.99, 1])(
    "fills exactly to C from SoC %s and matches the kernel",
    (soc) => {
      const capacityKwh = 10;
      const reserveKwh = soc * capacityKwh;
      // Ample PV: 8 kW · 0.25 h = 2 kWh, load 0.4 kW.
      expectMatchesKernelWhenSocEqualsMinSoc(capacityKwh, reserveKwh, 8, 0.4);
      const demo = simulateBatteryIntervalStep({
        pvPowerKw: 8,
        loadPowerKw: 0.4,
        usableCapacityKwh: capacityKwh,
        socAfterSelfDischarge: soc,
        reserveKwh,
      });
      const free = (1 - soc) * capacityKwh;
      expect(demo.socAfter).toBe(1);
      expect(demo.storedKwh).toBe(free);
      expect(demo.chargePathKwh).toBeCloseTo(free / (0.98 * 0.99), 12);
      expect(demo.chargeLossKwh).toBeCloseTo(free / (0.98 * 0.99) - free, 12);
      expect(Math.abs(demo.acBalanceErrorKwh)).toBeLessThan(TOL);
      expect(Math.abs(demo.energyBalanceErrorKwh)).toBeLessThan(TOL);
    }
  );
});
