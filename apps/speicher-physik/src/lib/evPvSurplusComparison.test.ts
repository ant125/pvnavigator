import { describe, expect, it } from "vitest";
import {
  calculateBatterySimulation,
  DEFAULT_BATTERY_SPEC,
  type BatterySimulationResult,
} from "../../../../packages/pv-core";
import {
  simulateEvHorizon,
  solveCyclicEvHorizon,
  type EvHorizonResult,
} from "@ev-profile/loader";
import { deriveDcFullCycleTechnicalSize } from "./speicherRecommendation";

const DAYS = 365;
const STEPS = DAYS * 96;
const CONSUMPTION = 18;
const CAPACITY = 60;
const POWER_KW = 11;
const RESERVE_KWH = 4;
const SIZES = [5, 8, 12] as const;

function slot(day: number, hour: number): number {
  return day * 96 + hour * 4;
}

function overnight(): { connected: boolean[]; eventBoundarySlot: number[] } {
  const connected = new Array<boolean>(STEPS).fill(false);
  const eventBoundarySlot = new Array<number>(DAYS).fill(24);
  for (let day = 0; day < DAYS; day++) {
    for (let s = 0; s < 24; s++) connected[day * 96 + s] = true;
    for (let s = 64; s < 96; s++) connected[day * 96 + s] = true;
  }
  return { connected, eventBoundarySlot };
}

function household(): number[] {
  const each = 4000 / STEPS;
  return new Array<number>(STEPS).fill(each);
}

/** PV while the car is away (10:00–15:00) plus a late shoulder (16:00–18:00). */
function pvSeries(): number[] {
  const pv = new Array<number>(STEPS).fill(0);
  for (let day = 0; day < DAYS; day++) {
    for (let s = slot(day, 10); s < slot(day, 18); s++) pv[s] = 0.7;
  }
  return pv;
}

function surplusSeries(pv: readonly number[], house: readonly number[]): number[] {
  const aux = ((DEFAULT_BATTERY_SPEC.auxiliaryPowerW ?? 0) / 1000) * 0.25;
  return pv.map((value, index) => Math.max(0, value - house[index] - aux));
}

function evYear(args: {
  km: number;
  strategy: "unmanaged" | "pv-surplus";
  pvSurplus: number[];
  window: ReturnType<typeof overnight>;
}): EvHorizonResult {
  const solved = solveCyclicEvHorizon({
    dailyKm: new Array(DAYS).fill(args.km),
    consumptionKwhPer100Km: CONSUMPTION,
    usableBatteryCapacityKwh: CAPACITY,
    maxHomeChargePowerKw: POWER_KW,
    connected: args.window.connected,
    eventBoundarySlot: args.window.eventBoundarySlot,
    workplaceOfferByDay: new Array(DAYS).fill(0),
    strategy: args.strategy,
    reserveKwh: RESERVE_KWH,
    pvSurplusKwh: args.pvSurplus,
  });
  return solved.result;
}

function add(base: readonly number[], extra: readonly number[]): number[] {
  return base.map((value, index) => value + extra[index]);
}

function simulateSize(
  load: number[],
  pv: number[],
  size: number,
  evGridOnly?: number[]
): BatterySimulationResult {
  return calculateBatterySimulation(load, pv, size, DEFAULT_BATTERY_SPEC, 0, {
    timeStepHours: 0.25,
    ...(evGridOnly ? { evGridOnlyKwh: evGridOnly } : {}),
  });
}

function technicalSizeKwh(
  bySize: Record<number, BatterySimulationResult>
): number {
  const discharged: Record<number, number> = {};
  const loss: Record<number, number> = {};
  for (const [size, result] of Object.entries(bySize)) {
    const key = Number(size);
    discharged[key] = result.totalDischargedKwh;
    loss[key] = result.dischargeLossBatteryToAcKwh ?? Number.NaN;
  }
  const recommendation = deriveDcFullCycleTechnicalSize({
    batterySizes: SIZES,
    averageBatteryDischargedKwh: discharged,
    averageDischargeLossBatteryToAcKwh: loss,
  });
  return recommendation.technicalSizeKwh;
}

describe("PV-surplus strategy against unmanaged charging", () => {
  const window = overnight();
  const house = household();
  const pv = pvSeries();
  const offered = surplusSeries(pv, house);

  function compare(km: number) {
    const unmanaged = evYear({
      km,
      strategy: "unmanaged",
      pvSurplus: offered,
      window,
    });
    const managed = evYear({
      km,
      strategy: "pv-surplus",
      pvSurplus: offered,
      window,
    });
    const unmanagedBySize: Record<number, BatterySimulationResult> = {};
    const managedBySize: Record<number, BatterySimulationResult> = {};
    for (const size of SIZES) {
      unmanagedBySize[size] = simulateSize(add(house, unmanaged.homeKwh), pv, size);
      managedBySize[size] = simulateSize(
        add(house, managed.homeKwh),
        pv,
        size,
        managed.gridKwh
      );
    }
    const unmanagedSize = technicalSizeKwh(unmanagedBySize);
    const managedSize = technicalSizeKwh(managedBySize);
    return {
      unmanaged,
      managed,
      unmanagedBySize,
      managedBySize,
      unmanagedSize,
      managedSize,
    };
  }

  it("keeps a covered 15 km trip off overnight grid and lowers PV export", () => {
    const {
      unmanaged,
      managed,
      unmanagedBySize,
      managedBySize,
      unmanagedSize,
      managedSize,
    } = compare(15);
    expect(managed.gridChargedKwh).toBeLessThan(1);
    expect(managed.homeKwh[slot(0, 0)]).toBe(0);
    // Cyclic unmanaged charging fills the 2.7 kWh hole at 16:00, when the
    // car reconnects, so the later midnight slot is already full.
    expect(unmanaged.homeKwh[slot(0, 16)]).toBeGreaterThan(0);
    expect(managed.drivingUnservedKwh).toBe(0);
    expect(managedSize).toBeLessThan(unmanagedSize);
    for (const size of SIZES) {
      expect(managedBySize[size].gridExportKwh).toBeLessThan(
        unmanagedBySize[size].gridExportKwh
      );
    }
  });

  it("delivers the 100 km 06:00 top-up before departure and not at midnight", () => {
    const explicit = simulateEvHorizon({
      dailyKm: [100],
      consumptionKwhPer100Km: CONSUMPTION,
      usableBatteryCapacityKwh: CAPACITY,
      maxHomeChargePowerKw: POWER_KW,
      connected: window.connected.slice(0, 96),
      eventBoundarySlot: [24],
      workplaceOfferByDay: [0],
      energyStartKwh: 5,
      strategy: "pv-surplus",
      reserveKwh: RESERVE_KWH,
      pvSurplusKwh: new Array(96).fill(0),
    });
    expect(explicit.energyBeforeSlotKwh[24]).toBeCloseTo(
      (100 * CONSUMPTION) / 100 + RESERVE_KWH,
      6
    );
    expect(explicit.gridKwh[0]).toBe(0);
    expect(explicit.drivingUnservedKwh).toBe(0);

    const year = compare(100);
    expect(year.managed.drivingUnservedKwh).toBe(0);
    expect(year.managed.gridKwh[slot(10, 0)]).toBe(0);
    expect(year.managed.energyBeforeSlotKwh[slot(10, 6)]).toBeGreaterThanOrEqual(
      (100 * CONSUMPTION) / 100 + RESERVE_KWH - 1e-4
    );
    expect(year.managed.gridChargedKwh).toBeGreaterThan(1000);
  });
});
