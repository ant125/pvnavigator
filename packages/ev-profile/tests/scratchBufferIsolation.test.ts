import { describe, expect, it } from "vitest";
import { allocatePhasedInterval } from "../src/phaseAllocation";
import { simulateEvHorizon } from "../src/surplusDispatch";

/**
 * Module-level yearScratch / intervalScratch are safe under concurrent HTTP on
 * one Node process when every mutation stays inside a synchronous call and
 * results are detached with .slice() before return. These tests lock that in.
 */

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

function runHorizon(days: number, dailyKm: number) {
  const { connected, eventBoundarySlot } = overnightWindow(days);
  return simulateEvHorizon({
    strategy: "unmanaged",
    dailyKm: new Array(days).fill(dailyKm),
    connected,
    eventBoundarySlot,
    workplaceOfferByDay: new Array(days).fill(0),
    usableBatteryCapacityKwh: 60,
    maxHomeChargePowerKw: 11,
    consumptionKwhPer100Km: 18,
    energyStartKwh: 30,
    reserveKwh: 4,
    pvSurplusKwh: new Array(days * 96).fill(0),
  });
}

describe("EV scratch buffer isolation", () => {
  it("simulateEvHorizon detaches arrays from yearScratch", () => {
    const first = runHorizon(3, 40);
    const firstHome = first.homeKwh.slice();
    const firstSurplus = first.surplusKwh.slice();
    const firstGrid = first.gridKwh.slice();
    const firstBefore = first.energyBeforeSlotKwh.slice();

    const second = runHorizon(3, 5);

    expect(first.homeKwh).toEqual(firstHome);
    expect(first.surplusKwh).toEqual(firstSurplus);
    expect(first.gridKwh).toEqual(firstGrid);
    expect(first.energyBeforeSlotKwh).toEqual(firstBefore);
    expect(second.homeKwh).not.toEqual(first.homeKwh);
  });

  it("allocatePhasedInterval detaches surplus and grid from intervalScratch", () => {
    const n = 8;
    const offer = new Array(n).fill(0.4);
    const connected = new Array(n).fill(true);
    const first = allocatePhasedInterval({
      from: 0,
      to: n,
      energy0: 10,
      capacity: 60,
      target: 40,
      offerKwh: offer,
      connected,
      mode: "3p",
      maxPowerKw: 11,
      extraGridKwh: 0,
    });
    const firstSurplus = first.surplus.slice();
    const firstGrid = first.grid.slice();

    const second = allocatePhasedInterval({
      from: 0,
      to: n,
      energy0: 50,
      capacity: 60,
      target: 55,
      offerKwh: new Array(n).fill(0.05),
      connected,
      mode: "1p",
      maxPowerKw: 3.7,
      extraGridKwh: 2,
    });

    expect(first.surplus).toEqual(firstSurplus);
    expect(first.grid).toEqual(firstGrid);
    expect(second.surplus).not.toEqual(first.surplus);
  });

  it("interleaved async callers keep prior results after await between sync kernels", async () => {
    const tasks = [30, 40, 50, 60].map(async (km, index) => {
      await Promise.resolve();
      if (index % 2 === 1) await Promise.resolve();
      return runHorizon(2, km);
    });
    const results = await Promise.all(tasks);
    const again = [30, 40, 50, 60].map((km) => runHorizon(2, km));
    for (let i = 0; i < results.length; i++) {
      expect(results[i].homeKwh).toEqual(again[i].homeKwh);
      expect(results[i].gridKwh).toEqual(again[i].gridKwh);
      expect(results[i].surplusKwh).toEqual(again[i].surplusKwh);
      expect(results[i].energyBeforeSlotKwh).toEqual(again[i].energyBeforeSlotKwh);
    }
  });

  it("simulateEvHorizon is synchronous (no await between scratch write and detach)", () => {
    expect(simulateEvHorizon.constructor.name).toBe("Function");
    expect(allocatePhasedInterval.constructor.name).toBe("Function");
  });
});
