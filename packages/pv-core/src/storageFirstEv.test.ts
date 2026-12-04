import { describe, expect, it } from "vitest";
import { runPhysicalKernel } from "./physicalKernel";

const HOURS = 8760;

function series(fill: (hour: number) => number): number[] {
  return Array.from({ length: HOURS }, (_, hour) => fill(hour));
}

describe("storage-first EV", () => {
  it("keeps the battery from discharging into the car and charges the car from residual PV", () => {
    const load = series(() => 0);
    const pv = series((hour) => (hour === 12 ? 4 : 0));
    const plain = runPhysicalKernel({
      years: [2018],
      batterySizes: [5],
      getLoadForYear: () => load,
      getPvForYear: () => pv,
    });
    const calls: Array<number | null> = [];
    const kernel = runPhysicalKernel({
      years: [2018],
      batterySizes: [5],
      getLoadForYear: () => load,
      getPvForYear: () => pv,
      applyStorageFirstEv: ({ usableCapacityKwh, residualKwh }) => {
        calls.push(usableCapacityKwh);
        const surplus = residualKwh.map((value) => value / 2);
        const grid = residualKwh.map(() => 0);
        grid[13] = 0.25;
        return { surplusKwh: surplus, gridKwh: grid };
      },
    });

    const plainBattery = plain.years[0].batteries[0];
    const battery = kernel.years[0].batteries[0];
    expect(calls).toEqual([null, 5]);
    expect(battery.batteryDischargedKwh).toBeCloseTo(
      plainBattery.batteryDischargedKwh,
      8
    );
    expect(battery.evSurplusKwh).toBeGreaterThan(0);
    expect(battery.evGridKwh).toBeCloseTo(0.25, 8);
    expect(battery.selfConsumptionWithStorageKwh).toBeCloseTo(
      plainBattery.selfConsumptionWithStorageKwh + (battery.evSurplusKwh ?? 0),
      8
    );
    expect(battery.gridExportKwh).toBeCloseTo(
      plainBattery.gridExportKwh - (battery.evSurplusKwh ?? 0),
      8
    );
    expect(battery.gridToHouseholdKwh).toBeCloseTo(
      plainBattery.gridToHouseholdKwh + 0.25,
      8
    );
    expect(kernel.years[0].evHomeWithoutStorageKwh).toBeGreaterThan(
      battery.evHomeKwh ?? 0
    );
    expect(kernel.storageFirstEv?.averageHomeKwh[5]).toBeCloseTo(
      battery.evHomeKwh ?? 0,
      8
    );
  });

  it("refuses to combine storage-first dispatch with a grid-only EV series", () => {
    expect(() =>
      runPhysicalKernel({
        years: [2018],
        batterySizes: [5],
        getLoadForYear: () => series(() => 0.1),
        getPvForYear: () => series(() => 0),
        getEvGridOnlyForYear: () => series(() => 0),
        applyStorageFirstEv: () => ({
          surplusKwh: series(() => 0),
          gridKwh: series(() => 0),
        }),
      })
    ).toThrow(/evGridOnly/);
  });
});
