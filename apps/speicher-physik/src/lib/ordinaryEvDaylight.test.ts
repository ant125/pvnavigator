import { describe, expect, it } from "vitest";
import {
  createEvProfile,
  evClock,
  evWindowBounded,
  type CreateEvProfileInput,
} from "@ev-profile/loader";
import {
  calculateBatterySimulation,
  DEFAULT_BATTERY_SPEC,
} from "../../../../packages/pv-core";

const STEPS_PER_DAY = 96;
const HOUSEHOLD_KWH = 0.05;

function yearInput(
  window: CreateEvProfileInput["homeWindow"]["WD"]
): CreateEvProfileInput {
  return {
    year: 2018,
    annualKm: 15 * 365,
    consumptionKwhPer100Km: 18,
    usableBatteryCapacityKwh: 60,
    typicalDailyKm: { WD: 15, SA: 15, SU: 15 },
    maxHomeChargePowerKw: 11,
    homeWindow: { WD: window, SA: window, SU: window },
    workplace: { enabled: false },
  };
}

function twoDayEv(window: CreateEvProfileInput["homeWindow"]["WD"]): number[] {
  return createEvProfile(yearInput(window)).profile.slice(0, STEPS_PER_DAY * 2);
}

function balance(ev: readonly number[], pv: readonly number[]) {
  const load = ev.map((value) => value + HOUSEHOLD_KWH);
  return calculateBatterySimulation(
    load,
    [...pv],
    8,
    DEFAULT_BATTERY_SPEC,
    0,
    { timeStepHours: 0.25 }
  );
}

describe("ordinary EV load in the normal energy balance", () => {
  it("covers the same 11:00–16:00 load from PV on a sunny day and from the grid on a cloudy day", () => {
    const ev = twoDayEv(evWindowBounded(evClock(0, 0), evClock(24, 0)));
    const steps = ev.length;
    let evKwh = 0;
    for (let index = 0; index < steps; index++) {
      const slot = index % STEPS_PER_DAY;
      const inside = slot >= 44 && slot < 64;
      if (!inside) expect(ev[index]).toBe(0);
      evKwh += ev[index];
    }
    expect(ev[44]).toBeCloseTo(2.7, 6);
    expect(ev[STEPS_PER_DAY]).toBe(0);
    expect(ev[STEPS_PER_DAY + 44]).toBeCloseTo(2.7, 6);

    const sunnyPv = new Array<number>(steps).fill(0);
    for (let day = 0; day < 2; day++) {
      for (let slot = 44; slot < 64; slot++) {
        sunnyPv[day * STEPS_PER_DAY + slot] = 1.5;
      }
    }
    const cloudyPv = new Array<number>(steps).fill(0);
    const sunny = balance(ev, sunnyPv);
    const cloudy = balance(ev, cloudyPv);

    expect(cloudy.directPvToHouseholdKwh).toBe(0);
    expect(sunny.directPvToHouseholdKwh).toBeGreaterThan(2);
    expect(cloudy.gridToHouseholdKwh).toBeGreaterThan(sunny.gridToHouseholdKwh);
    expect(cloudy.gridToHouseholdKwh).toBeGreaterThan(evKwh);
  });

  it("covers an 18:00 return on a cloudy evening from the grid, not at midnight", () => {
    const ev = twoDayEv(evWindowBounded(evClock(18, 0), evClock(6, 0)));
    expect(ev[0]).toBe(0);
    expect(ev[72]).toBeCloseTo(2.7, 6);
    expect(ev[STEPS_PER_DAY]).toBe(0);
    expect(ev[STEPS_PER_DAY + 72]).toBeCloseTo(2.7, 6);

    const cloudy = balance(ev, new Array<number>(ev.length).fill(0));
    expect(cloudy.directPvToHouseholdKwh).toBe(0);
    expect(cloudy.gridToHouseholdKwh).toBeGreaterThan(5.4);
  });
});
