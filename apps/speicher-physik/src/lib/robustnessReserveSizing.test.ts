import { describe, expect, it } from "vitest";
import type { PhysicalKernelResult } from "../../../../packages/pv-core";
import {
  simulateRobustnessProfile,
  type RobustnessKernelRun,
} from "./robustnessSimHelpers";

/**
 * Minimal kernel: the reserve lowers the discharge and the Eigenverbrauch of
 * every size, so a technical limit read from the reserve sweep would differ.
 */
function fakeKernel(
  sizes: readonly number[],
  reserveKwh: number,
): PhysicalKernelResult {
  const map = (f: (size: number) => number) =>
    Object.fromEntries(sizes.map((size) => [size, f(size)]));
  // Without reserve: 300 cycles up to 5 kWh, then 1450 kWh DC (< 250 at 6 kWh).
  const dc = (size: number) =>
    (size <= 5 ? 300 * size : 1450) - (reserveKwh * 120 * Math.min(size, 5)) / 5;
  return {
    batterySizes: [...sizes],
    averageBatteryDischargedKwh: map(dc),
    averageDischargeLossBatteryToAcKwh: map(() => 0),
    average: map((size) => 1000 + 40 * size - 30 * reserveKwh),
    averageGridToHouseholdKwh: map((size) => 3000 - 40 * size + 30 * reserveKwh),
    averageGridExportKwh: map((size) => 5000 - 38 * size + 29 * reserveKwh),
    averageLoadKwhAnnual: 4000,
    averagePvYieldKwhAnnual: 6000,
    averageSelfConsumptionWithoutStorageKwh: 1000,
  } as unknown as PhysicalKernelResult;
}

function recordingRun() {
  const calls: Array<{ sizes: readonly number[] | undefined; reserve: number }> = [];
  const run: RobustnessKernelRun = async ({ batterySizes, backupReserveKwh }) => {
    calls.push({ sizes: batterySizes, reserve: backupReserveKwh });
    return fakeKernel(batterySizes ?? [3, 4, 5, 6, 7, 8], backupReserveKwh);
  };
  return { run, calls };
}

const SIZES = [3, 4, 5, 6, 7, 8];

describe("simulateRobustnessProfile", () => {
  it("runs one sweep without reserve, as before C1", async () => {
    const { run, calls } = recordingRun();
    const kpis = await simulateRobustnessProfile({
      run,
      batterySizes: SIZES,
      backupReserveKwh: 0,
      reserveTreatment: "reserve-additive",
      energyCapacityKwh: 7,
    });
    expect(calls).toEqual([{ sizes: SIZES, reserve: 0 }]);
    expect(kpis.technicalSpeichergrenzeKwh).toBe(5);
    expect(kpis.eigenverbrauchKwh).toBe(1000 + 40 * 7);
  });

  it("keeps the reserve inside the sizing sweep for continuations opened before C1", async () => {
    const { run, calls } = recordingRun();
    const kpis = await simulateRobustnessProfile({
      run,
      batterySizes: SIZES,
      backupReserveKwh: 2,
      reserveTreatment: "reserve-in-sweep",
      energyCapacityKwh: 7,
    });
    expect(calls).toEqual([{ sizes: SIZES, reserve: 2 }]);
    // 3 kWh: 900 − 144 = 756 → 252/kWh; 4 kWh: 1200 − 192 → 252; 5 kWh: 1260 → 252;
    // 6 kWh: 1210 / 6 ≈ 202. Limit 5 kWh as well, but read from the reserve sweep.
    expect(kpis.technicalSpeichergrenzeKwh).toBe(5);
    expect(kpis.eigenverbrauchKwh).toBe(1000 + 40 * 7 - 30 * 2);
  });

  it("C1: limit from the reserve-free sweep, energies from the battery with reserve", async () => {
    const { run, calls } = recordingRun();
    const kpis = await simulateRobustnessProfile({
      run,
      batterySizes: SIZES,
      backupReserveKwh: 3,
      reserveTreatment: "reserve-additive",
      energyCapacityKwh: 10,
    });
    expect(calls).toEqual([
      { sizes: SIZES, reserve: 0 },
      { sizes: [10], reserve: 3 },
    ]);
    expect(kpis.technicalSpeichergrenzeKwh).toBe(5);
    expect(kpis.dcFullCyclesPerYear).toBe(300);
    expect(kpis.eigenverbrauchKwh).toBe(1000 + 40 * 10 - 30 * 3);
    expect(kpis.netzbezugKwh).toBe(3000 - 40 * 10 + 30 * 3);
    expect(kpis.einspeisungKwh).toBe(5000 - 38 * 10 + 29 * 3);
  });

  it("C1 without a simulated initial capacity reports the battery with reserve at the limit", async () => {
    const { run, calls } = recordingRun();
    const kpis = await simulateRobustnessProfile({
      run,
      batterySizes: SIZES,
      backupReserveKwh: 1.5,
      reserveTreatment: "reserve-additive",
      energyCapacityKwh: null,
    });
    expect(calls).toEqual([
      { sizes: SIZES, reserve: 0 },
      { sizes: [5], reserve: 1.5 },
    ]);
    expect(kpis.technicalSpeichergrenzeKwh).toBe(5);
    expect(kpis.eigenverbrauchKwh).toBe(1000 + 40 * 5 - 30 * 1.5);
  });

  it("C1 without a technical limit reads the storage-free baseline", async () => {
    const run: RobustnessKernelRun = async ({ batterySizes, backupReserveKwh }) => {
      const kernel = fakeKernel(batterySizes ?? SIZES, backupReserveKwh);
      for (const size of kernel.batterySizes) {
        kernel.averageBatteryDischargedKwh[size] = 100;
      }
      return kernel;
    };
    const kpis = await simulateRobustnessProfile({
      run,
      batterySizes: SIZES,
      backupReserveKwh: 2,
      reserveTreatment: "reserve-additive",
      energyCapacityKwh: 0,
    });
    expect(kpis.technicalSpeichergrenzeKwh).toBe(0);
    expect(kpis.eigenverbrauchKwh).toBe(1000);
  });
});
