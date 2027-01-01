import { describe, expect, it } from "vitest";
import type { PhysicalKernelResult } from "../../../../packages/pv-core";

import {
  energyKpisAtSize,
  robustnessEnergyMatchesCapacity,
  robustnessMetricsAtEnergyCapacity,
} from "@/lib/robustnessSimHelpers";

function kernelAt(sizes: {
  9?: { eigenverbrauch: number; grid: number; exportKwh: number };
  12?: { eigenverbrauch: number; grid: number; exportKwh: number };
  15?: { eigenverbrauch: number; grid: number; exportKwh: number };
}): PhysicalKernelResult {
  const batterySizes = Object.keys(sizes).map(Number);
  const average: Record<number, number> = {};
  const averageGridToHouseholdKwh: Record<number, number> = {};
  const averageGridExportKwh: Record<number, number> = {};
  const averageBatteryDischargedKwh: Record<number, number> = {};
  const averageDischargeLossBatteryToAcKwh: Record<number, number> = {};
  for (const size of batterySizes) {
    const point = sizes[size as 9 | 12 | 15];
    if (!point) continue;
    average[size] = point.eigenverbrauch;
    averageGridToHouseholdKwh[size] = point.grid;
    averageGridExportKwh[size] = point.exportKwh;
    // 250 full cycles at 9 kWh, fewer at every larger size.
    averageBatteryDischargedKwh[size] = size === 9 ? 2240 : size * 100;
    averageDischargeLossBatteryToAcKwh[size] = 10;
  }
  return {
    batterySizes,
    average,
    averageGridToHouseholdKwh,
    averageGridExportKwh,
    averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh,
    averageSelfConsumptionWithoutStorageKwh: 3000,
    averagePvYieldKwhAnnual: 13000,
    averageLoadKwhAnnual: 9000,
  } as PhysicalKernelResult;
}

describe("energyKpisAtSize", () => {
  const kernel = kernelAt({
    9: { eigenverbrauch: 5516.61, grid: 3483.39, exportKwh: 7845 },
    12: { eigenverbrauch: 5807.95, grid: 3192.05, exportKwh: 7554 },
    15: { eigenverbrauch: 6000, grid: 3000, exportKwh: 7362 },
  });

  it("reads the exact simulated point and leaves the technical limit unchanged", () => {
    const at9 = energyKpisAtSize(kernel, 9);
    const at12 = energyKpisAtSize(kernel, 12);
    expect(at9?.eigenverbrauchKwh).toBe(5516.61);
    expect(at12?.eigenverbrauchKwh).toBe(5807.95);
    expect(at12?.autarkiePct).toBeCloseTo((5807.95 / 9000) * 100, 6);
    expect(at9?.autarkiePct).not.toBeCloseTo(at12?.autarkiePct ?? 0, 1);

    const metrics = robustnessMetricsAtEnergyCapacity(kernel, 12);
    expect(metrics.technicalSpeichergrenzeKwh).toBe(9);
    expect(metrics.eigenverbrauchKwh).toBe(5807.95);
    expect(metrics.autarkiePct).toBe(at12?.autarkiePct);
  });

  it("returns null when the size was not simulated and does not interpolate", () => {
    const without12 = kernelAt({
      9: { eigenverbrauch: 5516.61, grid: 3483.39, exportKwh: 7845 },
      15: { eigenverbrauch: 6000, grid: 3000, exportKwh: 7362 },
    });
    expect(energyKpisAtSize(without12, 12)).toBeNull();
    expect(() => robustnessMetricsAtEnergyCapacity(without12, 12)).toThrow(
      /no simulated point at 12/,
    );
    expect(robustnessMetricsAtEnergyCapacity(without12, 9).technicalSpeichergrenzeKwh).toBe(
      9,
    );
  });

  it("matches only the recommended capacity", () => {
    expect(robustnessEnergyMatchesCapacity(12, 12)).toBe(true);
    expect(robustnessEnergyMatchesCapacity(12.0000001, 12)).toBe(true);
    expect(robustnessEnergyMatchesCapacity(9, 12)).toBe(false);
    expect(robustnessEnergyMatchesCapacity(null, 12)).toBe(false);
    expect(robustnessEnergyMatchesCapacity(undefined, 12)).toBe(false);
  });
});

describe("robustness energies at 0 kWh, EV-first (baseline v3)", () => {
  // By hand: 2 000 kWh of 8 000 kWh load = 25 %, import 6 000, export 13 000 − 2 000.
  const evFirst = (loadWithoutStorage: unknown) =>
    ({
      ...kernelAt({ 9: { eigenverbrauch: 6000, grid: 4000, exportKwh: 6500 } }),
      averageSelfConsumptionWithoutStorageKwh: 2000,
      averageLoadKwhAnnual: 10000,
      averageLoadWithoutStorageKwhAnnual: loadWithoutStorage,
      zeroStorageBaselineVersion: "zero-storage-baseline/v3",
    }) as PhysicalKernelResult;

  it("uses the load of the case without storage, and the battery load at other sizes", () => {
    expect(energyKpisAtSize(evFirst(8000), 0)).toMatchObject({
      autarkiePct: 25,
      netzbezugKwh: 6000,
      einspeisungKwh: 11000,
    });
    expect(energyKpisAtSize(evFirst(8000), 9)?.autarkiePct).toBe(60);
  });

  it("rejects a missing or invalid load instead of using the battery load", () => {
    for (const bad of [undefined, null, 0, -5, Number.NaN]) {
      expect(() => energyKpisAtSize(evFirst(bad), 0)).toThrow(/finite load above 0 kWh/);
    }
  });
});
