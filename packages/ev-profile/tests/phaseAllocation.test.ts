import { describe, expect, it } from "vitest";
import { EV_ENERGY_ABS_TOL_KWH } from "../src/constants";
import { allocatePhasedInterval } from "../src/phaseAllocation";
import {
  EV_AUTOMATIC_SINGLE_MAX_KW,
  EV_MIN_POWER_SINGLE_KW,
  EV_MIN_POWER_THREE_KW,
  surplusSlotEnergyKwh,
} from "../src/phaseLimits";
import { simulateEvHorizon } from "../src/surplusDispatch";

const DT = 0.25;

function energyOf(powerKw: number): number {
  return powerKw * DT;
}

describe("phase power bands", () => {
  it("rejects surplus below 1.38 kW and accepts 1.38 kW", () => {
    const below = surplusSlotEnergyKwh({
      offerKwh: energyOf(1.37),
      roomKwh: 20,
      mode: "single",
      maxPowerKw: 3.7,
      dtHours: DT,
    });
    const at = surplusSlotEnergyKwh({
      offerKwh: energyOf(EV_MIN_POWER_SINGLE_KW),
      roomKwh: 20,
      mode: "single",
      maxPowerKw: 3.7,
      dtHours: DT,
    });
    expect(below.energyKwh).toBe(0);
    expect(at.energyKwh).toBeCloseTo(energyOf(EV_MIN_POWER_SINGLE_KW), 9);
  });

  it("keeps 4.0 kW on one phase and switches at 4.14 kW", () => {
    const one = surplusSlotEnergyKwh({
      offerKwh: energyOf(4),
      roomKwh: 20,
      mode: "automatic",
      maxPowerKw: 22,
      dtHours: DT,
    });
    const three = surplusSlotEnergyKwh({
      offerKwh: energyOf(EV_MIN_POWER_THREE_KW),
      roomKwh: 20,
      mode: "automatic",
      maxPowerKw: 22,
      dtHours: DT,
    });
    expect(one.band?.phases).toBe(1);
    expect(one.energyKwh).toBeCloseTo(energyOf(EV_AUTOMATIC_SINGLE_MAX_KW), 9);
    expect(three.band?.phases).toBe(3);
    expect(three.energyKwh).toBeCloseTo(energyOf(EV_MIN_POWER_THREE_KW), 9);
  });

  it("never uses 7.36 kW on one phase of a 22 kW wallbox", () => {
    const taken = surplusSlotEnergyKwh({
      offerKwh: energyOf(10),
      roomKwh: 20,
      mode: "automatic",
      maxPowerKw: 22,
      dtHours: DT,
    });
    expect(taken.band?.phases).toBe(3);
    expect(taken.band?.maxPowerKw).toBe(22);
    const singleCap = surplusSlotEnergyKwh({
      offerKwh: energyOf(3.5),
      roomKwh: 20,
      mode: "automatic",
      maxPowerKw: 22,
      dtHours: DT,
    });
    expect(singleCap.band?.phases).toBe(1);
    expect(singleCap.band?.maxPowerKw).toBe(EV_AUTOMATIC_SINGLE_MAX_KW);
    expect(singleCap.energyKwh).toBeCloseTo(energyOf(3.5), 9);
    expect(singleCap.energyKwh).toBeLessThan(energyOf(7.36));
  });

  it("finishes a charge when the remaining room is below the phase minimum", () => {
    const taken = surplusSlotEnergyKwh({
      offerKwh: energyOf(11),
      roomKwh: 0.2,
      mode: "three",
      maxPowerKw: 11,
      dtHours: DT,
    });
    expect(taken.energyKwh).toBeCloseTo(0.2, 9);
  });
});

describe("phased interval balance", () => {
  it("covers only the trip shortfall and stays inside the vehicle capacity", () => {
    const connected = [true, true, true, true];
    const offer = [0, 0, energyOf(2), energyOf(2)];
    const result = allocatePhasedInterval({
      from: 0,
      to: 4,
      energy0: 0,
      target: 1.2,
      extraGridKwh: 0,
      capacity: 10,
      maxPowerKw: 3.7,
      mode: "single",
      connected,
      offerKwh: offer,
    });
    const surplus = result.surplus.reduce((sum, value) => sum + value, 0);
    const grid = result.grid.reduce((sum, value) => sum + value, 0);
    expect(result.endEnergy).toBeGreaterThanOrEqual(1.2 - 1e-6);
    expect(result.endEnergy).toBeLessThanOrEqual(10);
    expect(surplus + grid).toBeCloseTo(result.endEnergy, 6);
    expect(grid).toBeLessThanOrEqual(Math.max(0, 1.2 - surplus) + 1e-6);
    expect(result.surplus.every((value) => value >= -1e-12)).toBe(true);
    expect(result.grid.every((value) => value >= -1e-12)).toBe(true);
    for (let i = 0; i < result.surplus.length; i++) {
      expect(result.surplus[i] + result.grid[i]).toBeLessThanOrEqual(
        energyOf(3.7) + 1e-9
      );
    }
  });

  it("does not import grid on a surplus slot to hold a higher phase", () => {
    const result = allocatePhasedInterval({
      from: 0,
      to: 1,
      energy0: 0,
      target: 0,
      extraGridKwh: 0,
      capacity: 40,
      maxPowerKw: 22,
      mode: "automatic",
      connected: [true],
      offerKwh: [energyOf(3)],
    });
    expect(result.grid[0]).toBe(0);
    expect(result.surplus[0]).toBeCloseTo(energyOf(3), 9);
  });
});

describe("phased year horizon", () => {
  it("serves the same trip as unmanaged charging and keeps SOC inside the battery", () => {
    const days = 3;
    const steps = days * 96;
    const connected = new Array<boolean>(steps).fill(true);
    const surplus = new Array<number>(steps).fill(0);
    for (let day = 0; day < days; day++) {
      const noon = day * 96 + 48;
      surplus[noon] = energyOf(3);
      surplus[noon + 1] = energyOf(3);
    }
    const shared = {
      dailyKm: [20, 20, 20],
      consumptionKwhPer100Km: 18,
      usableBatteryCapacityKwh: 40,
      maxHomeChargePowerKw: 3.7,
      connected,
      eventBoundarySlot: [0, 0, 0],
      workplaceOfferByDay: [0, 0, 0],
      energyStartKwh: 3.6,
    };
    const unmanaged = simulateEvHorizon({
      ...shared,
      strategy: "unmanaged",
    });
    const phased = simulateEvHorizon({
      ...shared,
      strategy: "pv-surplus",
      reserveKwh: 0,
      pvSurplusKwh: surplus,
      phaseMode: "single",
    });
    expect(phased.drivingUnservedKwh).toBeLessThanOrEqual(EV_ENERGY_ABS_TOL_KWH);
    expect(phased.drivingServedKwh).toBeCloseTo(unmanaged.drivingServedKwh, 6);
    expect(phased.minEnergyKwh).toBeGreaterThanOrEqual(-EV_ENERGY_ABS_TOL_KWH);
    expect(phased.maxEnergyKwh).toBeLessThanOrEqual(40 + EV_ENERGY_ABS_TOL_KWH);
    expect(phased.homeChargedKwh).toBeCloseTo(
      phased.surplusChargedKwh + phased.gridChargedKwh,
      6
    );
    expect(phased.gridChargedKwh).toBeGreaterThan(0);
    expect(phased.surplusChargedKwh).toBeGreaterThan(0);
  });
});
