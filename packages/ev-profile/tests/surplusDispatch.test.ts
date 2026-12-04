import { describe, expect, it } from "vitest";
import { buildEvModelDays, countEvDayTypes } from "../src/calendar";
import { normalizeDrivingDistances } from "../src/normalize";
import { simulateEvYearPass } from "../src/simulate";
import {
  simulateEvHorizon,
  solveCyclicEvHorizon,
  type EvHorizonResult,
} from "../src/surplusDispatch";
import { materializeHomeAvailability } from "../src/windows";
import { placeWorkplaceEvents, workplaceOfferByDay } from "../src/workplace";
import { commuterInput } from "./helpers";

const CONSUMPTION = 18;
const CAPACITY = 60;
const POWER_KW = 11;
const RESERVE_KWH = 4;
const MAX_SLOT = POWER_KW * 0.25;

function slot(day: number, hour: number, minute = 0): number {
  return day * 96 + hour * 4 + minute / 15;
}

function tripKwh(km: number): number {
  return (km * CONSUMPTION) / 100;
}

/** Connected 16:00–06:00. Departure, and the driving event, is 06:00. */
function overnightWindow(days: number): {
  connected: boolean[];
  eventBoundarySlot: number[];
} {
  const connected = new Array<boolean>(days * 96).fill(false);
  const eventBoundarySlot = new Array<number>(days).fill(24);
  for (let day = 0; day < days; day++) {
    for (let s = 0; s < 24; s++) connected[day * 96 + s] = true;
    for (let s = 64; s < 96; s++) connected[day * 96 + s] = true;
  }
  return { connected, eventBoundarySlot };
}

function allDay(days: number): {
  connected: boolean[];
  eventBoundarySlot: number[];
} {
  return {
    connected: new Array<boolean>(days * 96).fill(true),
    eventBoundarySlot: new Array<number>(days).fill(0),
  };
}

function run(args: {
  days: number;
  km: number[];
  startKwh: number;
  strategy: "unmanaged" | "pv-surplus";
  surplus?: number[];
  window: ReturnType<typeof overnightWindow>;
}): EvHorizonResult {
  const steps = args.days * 96;
  return simulateEvHorizon({
    dailyKm: args.km,
    consumptionKwhPer100Km: CONSUMPTION,
    usableBatteryCapacityKwh: CAPACITY,
    maxHomeChargePowerKw: POWER_KW,
    connected: args.window.connected,
    eventBoundarySlot: args.window.eventBoundarySlot,
    workplaceOfferByDay: new Array(args.days).fill(0),
    energyStartKwh: args.startKwh,
    strategy: args.strategy,
    reserveKwh: RESERVE_KWH,
    pvSurplusKwh: args.surplus ?? new Array(steps).fill(0),
  });
}

describe("unmanaged horizon matches the EV v1 year pass", () => {
  it("reproduces a fixed-start commuter year", () => {
    const input = commuterInput();
    const days = buildEvModelDays(input.year);
    const dailyKm = normalizeDrivingDistances(
      input.annualKm,
      input.typicalDailyKm,
      days,
      countEvDayTypes(days)
    ).dailyKm;
    const availability = materializeHomeAvailability(days, input.homeWindow);
    const workplace = workplaceOfferByDay(
      days.length,
      placeWorkplaceEvents(days, input.workplace)
    );
    const start = 22;
    const legacy = simulateEvYearPass({
      dailyKm,
      consumptionKwhPer100Km: input.consumptionKwhPer100Km,
      usableBatteryCapacityKwh: input.usableBatteryCapacityKwh,
      maxHomeChargePowerKw: input.maxHomeChargePowerKw,
      availability,
      workplaceOfferByDay: workplace,
      energyStartKwh: start,
    });
    const horizon = simulateEvHorizon({
      dailyKm,
      consumptionKwhPer100Km: input.consumptionKwhPer100Km,
      usableBatteryCapacityKwh: input.usableBatteryCapacityKwh,
      maxHomeChargePowerKw: input.maxHomeChargePowerKw,
      connected: availability.mask,
      eventBoundarySlot: availability.eventBoundarySlot,
      workplaceOfferByDay: workplace,
      energyStartKwh: start,
      strategy: "unmanaged",
    });
    expect(horizon.homeKwh).toEqual(legacy.profile);
    expect(horizon.energyEndKwh).toBeCloseTo(legacy.energyEndKwh, 9);
    expect(horizon.homeChargedKwh).toBeCloseTo(legacy.homeChargedKwh, 9);
  });
});

describe("midnight EV spike", () => {
  it("fills from the grid at the first connected midnight when the pack is not full", () => {
    const days = 2;
    const window = overnightWindow(days);
    const km = [15, 15];
    const unmanaged = run({
      days,
      km,
      startKwh: 30,
      strategy: "unmanaged",
      window,
    });

    expect(unmanaged.homeKwh[slot(0, 0)]).toBeCloseTo(MAX_SLOT, 9);
    expect(unmanaged.energyBeforeSlotKwh[slot(0, 0)]).toBeCloseTo(30, 9);
    // 30 kWh of headroom at 2.75 kWh per slot is full before 06:00.
    expect(unmanaged.energyBeforeSlotKwh[slot(0, 6)]).toBeCloseTo(CAPACITY, 6);
    // Back at 16:00 the trip has been deducted and the car is still nearly full,
    // so the rest of the afternoon surplus cannot enter the vehicle.
    expect(unmanaged.energyBeforeSlotKwh[slot(0, 16)]).toBeCloseTo(
      CAPACITY - tripKwh(15),
      6
    );
    expect(unmanaged.homeKwh[slot(0, 16)]).toBeCloseTo(tripKwh(15), 6);
    expect(unmanaged.energyBeforeSlotKwh[slot(1, 0)]).toBeCloseTo(CAPACITY, 6);
    expect(unmanaged.homeKwh[slot(1, 0)]).toBe(0);
    expect(unmanaged.energyBeforeSlotKwh[slot(1, 6)]).toBeCloseTo(CAPACITY, 6);
  });

  it("books an all-day trip at 11:00 and leaves both midnights uncharged", () => {
    const days = 2;
    const window = allDay(days);
    const surplus = new Array(days * 96).fill(0);
    for (let s = slot(0, 12); s < slot(0, 16); s++) surplus[s] = 1;
    const unmanaged = run({
      days,
      km: [15, 15],
      startKwh: CAPACITY,
      strategy: "unmanaged",
      surplus,
      window,
    });

    expect(unmanaged.homeKwh[slot(0, 0)]).toBe(0);
    expect(unmanaged.homeKwh[slot(0, 11)]).toBeCloseTo(tripKwh(15), 6);
    expect(unmanaged.energyBeforeSlotKwh[slot(0, 12)]).toBeCloseTo(CAPACITY, 6);
    expect(unmanaged.homeKwh.slice(slot(0, 12), slot(0, 16)).every((v) => v === 0)).toBe(
      true
    );
    expect(unmanaged.energyBeforeSlotKwh[slot(1, 0)]).toBeCloseTo(CAPACITY, 6);
    expect(unmanaged.homeKwh[slot(1, 0)]).toBe(0);
    expect(unmanaged.homeKwh[slot(1, 11)]).toBeCloseTo(tripKwh(15), 6);

    const surplusStrategy = run({
      days,
      km: [15, 15],
      startKwh: CAPACITY,
      strategy: "pv-surplus",
      surplus,
      window,
    });
    expect(surplusStrategy.gridKwh[slot(0, 0)]).toBe(0);
    expect(surplusStrategy.gridKwh[slot(1, 0)]).toBe(0);
    expect(surplusStrategy.homeKwh[slot(1, 0)]).toBe(0);
    const afternoon = surplusStrategy.surplusKwh
      .slice(slot(0, 12), slot(0, 16))
      .reduce((a, b) => a + b, 0);
    expect(afternoon).toBeCloseTo(tripKwh(15), 6);
    expect(surplusStrategy.gridChargedKwh).toBe(0);
  });
});

describe("PV-Überschuss bevorzugen", () => {
  it("uses no overnight grid for a 15 km trip that is already covered", () => {
    const days = 2;
    const window = overnightWindow(days);
    const steps = days * 96;
    const surplus = new Array(steps).fill(0);
    for (let day = 0; day < days; day++) {
      for (let s = slot(day, 16); s < slot(day, 20); s++) surplus[s] = 0.8;
    }
    const target = tripKwh(15) + RESERVE_KWH;
    const managed = run({
      days,
      km: [15, 15],
      startKwh: 30,
      strategy: "pv-surplus",
      surplus,
      window,
    });

    expect(30).toBeGreaterThan(target);
    expect(managed.gridChargedKwh).toBe(0);
    expect(managed.homeKwh[slot(0, 0)]).toBe(0);
    expect(managed.homeKwh[slot(1, 0)]).toBe(0);
    expect(managed.energyBeforeSlotKwh[slot(0, 16)]).toBeCloseTo(30 - tripKwh(15), 6);
    expect(managed.surplusChargedKwh).toBeGreaterThan(tripKwh(15));
    expect(managed.energyBeforeSlotKwh[slot(1, 6)]).toBeGreaterThan(target);
    expect(managed.drivingUnservedKwh).toBe(0);
  });

  it("tops up only the shortfall before a 06:00 departure for 100 km", () => {
    const days = 1;
    const window = overnightWindow(days);
    const start = 5;
    const target = tripKwh(100) + RESERVE_KWH;
    const managed = run({
      days,
      km: [100],
      startKwh: start,
      strategy: "pv-surplus",
      surplus: new Array(96).fill(0),
      window,
    });

    expect(start).toBeLessThan(target);
    expect(managed.gridKwh[slot(0, 0)]).toBe(0);
    expect(managed.gridChargedKwh).toBeCloseTo(target - start, 6);
    expect(managed.energyBeforeSlotKwh[slot(0, 6)]).toBeCloseTo(target, 6);
    expect(managed.drivingUnservedKwh).toBe(0);
    const chargedSlots = managed.gridKwh
      .map((value, index) => (value > 0 ? index : -1))
      .filter((index) => index >= 0);
    expect(chargedSlots[0]).toBeGreaterThan(slot(0, 0));
    expect(chargedSlots[chargedSlots.length - 1]).toBe(slot(0, 5, 45));
    expect(managed.gridKwh[slot(0, 5, 45)]).toBeCloseTo(MAX_SLOT, 6);
  });

  it("does not grid-charge a connected midnight when the target is already met", () => {
    const days = 2;
    const window = allDay(days);
    const managed = run({
      days,
      km: [15, 15],
      startKwh: 8,
      strategy: "pv-surplus",
      surplus: new Array(days * 96).fill(0),
      window,
    });
    const target = tripKwh(15) + RESERVE_KWH;
    expect(managed.gridKwh[slot(0, 0)]).toBe(0);
    expect(managed.gridKwh[slot(1, 0)]).toBe(0);
    expect(managed.gridChargedKwh).toBeCloseTo(target - (8 - tripKwh(15)), 6);
    expect(managed.energyBeforeSlotKwh[slot(1, 0)]).toBeCloseTo(target, 6);
    expect(managed.gridKwh[slot(0, 23, 45)]).toBeGreaterThan(0);
  });
});

describe("cyclic PV-surplus year", () => {
  it("closes the year without a midnight grid charge when daytime surplus covers 15 km", () => {
    const days = 365;
    const window = overnightWindow(days);
    const surplus = new Array(days * 96).fill(0);
    for (let day = 0; day < days; day++) {
      for (let s = slot(day, 16); s < slot(day, 19); s++) surplus[s] = 0.5;
    }
    const { result } = solveCyclicEvHorizon({
      dailyKm: new Array(days).fill(15),
      consumptionKwhPer100Km: CONSUMPTION,
      usableBatteryCapacityKwh: CAPACITY,
      maxHomeChargePowerKw: POWER_KW,
      connected: window.connected,
      eventBoundarySlot: window.eventBoundarySlot,
      workplaceOfferByDay: new Array(days).fill(0),
      strategy: "pv-surplus",
      reserveKwh: RESERVE_KWH,
      pvSurplusKwh: surplus,
    });
    expect(result.energyEndKwh).toBeCloseTo(result.energyStartKwh, 6);
    expect(result.gridChargedKwh).toBeLessThan(1e-6);
    expect(result.drivingUnservedKwh).toBe(0);
    expect(result.homeKwh[slot(0, 0)]).toBe(0);
    expect(result.surplusChargedKwh).toBeGreaterThan(0);
  });
});
