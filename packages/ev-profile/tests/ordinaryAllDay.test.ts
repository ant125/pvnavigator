import { describe, expect, it } from "vitest";
import {
  EV_ALL_DAY_ASSUMED_CHARGE_END_SLOT,
  EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID,
  EV_ALL_DAY_ASSUMED_CHARGE_START_SLOT,
  EV_SLOTS_PER_DAY,
  EvProfileError,
  createEvProfile,
  evClock,
  evWindowBounded,
  simulateEvHorizon,
} from "../src/index";
import { commuterInput } from "./helpers";

const TRIP_KWH = 2.7;
const START = EV_ALL_DAY_ASSUMED_CHARGE_START_SLOT;
const END = EV_ALL_DAY_ASSUMED_CHARGE_END_SLOT;

function allDayInput(
  overrides: Parameters<typeof commuterInput>[0] = {}
) {
  const window = evWindowBounded(evClock(0, 0), evClock(24, 0));
  return commuterInput({
    annualKm: 15 * 365,
    typicalDailyKm: { WD: 15, SA: 15, SU: 15 },
    workplace: { enabled: false },
    homeWindow: { WD: window, SA: window, SU: window },
    ...overrides,
  });
}

function fullDayMask(days: number): {
  connected: boolean[];
  eventBoundarySlot: number[];
} {
  return {
    connected: new Array<boolean>(days * EV_SLOTS_PER_DAY).fill(true),
    eventBoundarySlot: new Array<number>(days).fill(0),
  };
}

function slotEnergy(profile: readonly number[], day: number, slot: number): number {
  return profile[day * EV_SLOTS_PER_DAY + slot];
}

describe("ordinary all-day charging", () => {
  it("charges 15 km only inside 11:00–16:00 across consecutive days", () => {
    const result = createEvProfile(allDayInput());
    expect(result.meta.methodologySourceIds).toContain(
      EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID
    );
    expect(result.meta.drivingUnservedKwh).toBe(0);
    expect(result.meta.drivingServedKwh).toBeCloseTo(TRIP_KWH * 365, 6);
    expect(result.meta.homeChargedKwh).toBeCloseTo(
      result.meta.drivingServedKwh,
      6
    );

    for (let day = 0; day < 3; day++) {
      for (let slot = 0; slot < EV_SLOTS_PER_DAY; slot++) {
        const energy = slotEnergy(result.profile, day, slot);
        const inside = slot >= START && slot < END;
        if (!inside) expect(energy).toBe(0);
      }
      expect(slotEnergy(result.profile, day, 0)).toBe(0);
      expect(slotEnergy(result.profile, day, START)).toBeCloseTo(TRIP_KWH, 6);
    }
  });

  it("carries state of charge across midnight and books each day's mileage once", () => {
    const days = 2;
    const mask = fullDayMask(days);
    const horizon = simulateEvHorizon({
      dailyKm: [15, 15],
      consumptionKwhPer100Km: 18,
      usableBatteryCapacityKwh: 60,
      maxHomeChargePowerKw: 11,
      connected: mask.connected,
      eventBoundarySlot: mask.eventBoundarySlot,
      workplaceOfferByDay: [0, 0],
      energyStartKwh: 30,
      strategy: "unmanaged",
    });

    expect(horizon.drivingServedKwh).toBeCloseTo(TRIP_KWH * days, 6);
    expect(horizon.drivingUnservedKwh).toBe(0);
    expect(horizon.drivingServedKwh + horizon.drivingUnservedKwh).toBeCloseTo(
      TRIP_KWH * days,
      6
    );

    for (let day = 0; day < days; day++) {
      expect(horizon.homeKwh[day * EV_SLOTS_PER_DAY]).toBe(0);
      for (let slot = 0; slot < START; slot++) {
        expect(horizon.homeKwh[day * EV_SLOTS_PER_DAY + slot]).toBe(0);
      }
      for (let slot = END; slot < EV_SLOTS_PER_DAY; slot++) {
        expect(horizon.homeKwh[day * EV_SLOTS_PER_DAY + slot]).toBe(0);
      }
    }

    const midnight = EV_SLOTS_PER_DAY;
    expect(horizon.energyBeforeSlotKwh[midnight]).toBeCloseTo(60, 6);
    expect(horizon.energyBeforeSlotKwh[midnight + START]).toBeCloseTo(60, 6);
    expect(horizon.homeKwh[START]).toBeGreaterThan(TRIP_KWH);
    expect(horizon.homeKwh[midnight + START]).toBeCloseTo(TRIP_KWH, 6);

    const outside = horizon.homeKwh.reduce(
      (sum, value, index) =>
        sum +
        (index % EV_SLOTS_PER_DAY < START || index % EV_SLOTS_PER_DAY >= END
          ? value
          : 0),
      0
    );
    expect(outside).toBe(0);
  });

  it("starts a known 18:00 return at plug-in and leaves midnight quiet for 15 km", () => {
    const window = evWindowBounded(evClock(18, 0), evClock(6, 0));
    const result = createEvProfile(
      commuterInput({
        annualKm: 15 * 365,
        typicalDailyKm: { WD: 15, SA: 15, SU: 15 },
        workplace: { enabled: false },
        homeWindow: { WD: window, SA: window, SU: window },
      })
    );
    expect(result.meta.drivingServedKwh).toBeCloseTo(TRIP_KWH * 365, 6);
    expect(result.meta.homeChargedKwh).toBeCloseTo(
      result.meta.drivingServedKwh,
      6
    );
    expect(result.meta.drivingUnservedKwh).toBe(0);
    expect(result.meta.methodologySourceIds).not.toContain(
      EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID
    );

    for (let day = 0; day < 2; day++) {
      for (let slot = 0; slot < 24; slot++) {
        expect(slotEnergy(result.profile, day, slot)).toBe(0);
      }
      expect(slotEnergy(result.profile, day, 72)).toBeCloseTo(TRIP_KWH, 6);
    }
  });

  it("leaves unmet driving energy visible when the buffer cannot cover the trip", () => {
    const days = 2;
    const mask = fullDayMask(days);
    const horizon = simulateEvHorizon({
      dailyKm: [100, 100],
      consumptionKwhPer100Km: 18,
      usableBatteryCapacityKwh: 8,
      maxHomeChargePowerKw: 11,
      connected: mask.connected,
      eventBoundarySlot: mask.eventBoundarySlot,
      workplaceOfferByDay: [0, 0],
      energyStartKwh: 8,
      strategy: "unmanaged",
    });
    expect(horizon.drivingServedKwh).toBeGreaterThan(0);
    expect(horizon.drivingUnservedKwh).toBeCloseTo(20, 6);
    expect(horizon.drivingServedKwh + horizon.drivingUnservedKwh).toBeCloseTo(
      36,
      6
    );
    expect(horizon.homeKwh[0]).toBe(0);

    try {
      createEvProfile(
        allDayInput({
          annualKm: 100 * 365,
          typicalDailyKm: { WD: 100, SA: 100, SU: 100 },
          usableBatteryCapacityKwh: 8,
        })
      );
      throw new Error("expected the year solver to reject uncovered driving");
    } catch (error) {
      expect(error).toBeInstanceOf(EvProfileError);
      const ev = error as EvProfileError;
      expect(ev.code).toBe("DRIVING_UNSERVED");
      expect(ev.details?.drivingUnservedKwh).toBeGreaterThan(0);
    }
  });
});
