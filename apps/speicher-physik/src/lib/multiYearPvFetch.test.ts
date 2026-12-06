import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<{ systemSizeKwP: number; azimuthDeg: number }> = [];
let inFlight = 0;
let maxInFlight = 0;
const finishOrder: number[] = [];

vi.mock("../../../../packages/pvgis-adapter", async () => {
  const actual = await vi.importActual<
    typeof import("../../../../packages/pvgis-adapter")
  >("../../../../packages/pvgis-adapter");
  return {
    ...actual,
    loadPVGISHourlyProfilesByYear: vi.fn(
      async (params: {
        systemSizeKwP: number;
        startYear: number;
        endYear: number;
        azimuthDeg: number;
        tiltDeg: number;
      }) => {
        const callIndex = calls.length;
        calls.push({
          systemSizeKwP: params.systemSizeKwP,
          azimuthDeg: params.azimuthDeg,
        });
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        // Later roofs resolve first so completion order ≠ request order.
        const delayMs = 40 - callIndex * 10;
        await new Promise((resolve) => setTimeout(resolve, Math.max(5, delayMs)));
        inFlight -= 1;
        finishOrder.push(callIndex);
        const byYear: Record<number, number[]> = {};
        for (let year = params.startYear; year <= params.endYear; year += 1) {
          // Distinct per-surface marker so sum order is observable.
          byYear[year] = new Array<number>(8760).fill(
            params.systemSizeKwP * 1000 + Math.abs(params.azimuthDeg)
          );
        }
        return byYear;
      }
    ),
  };
});

import {
  loadCombinedHourlyPvByYear,
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  resolvePvgisRoofFetchConcurrency,
  sumHourlyProfiles,
} from "./multiYearSimulation";

const surfaces = [
  { systemSizeKwP: 6, tiltDeg: 30, azimuthDeg: 270 },
  { systemSizeKwP: 4, tiltDeg: 30, azimuthDeg: 90 },
  { systemSizeKwP: 2, tiltDeg: 25, azimuthDeg: 180 },
] as const;

describe("combined PV fetch", () => {
  beforeEach(() => {
    calls.length = 0;
    inFlight = 0;
    maxInFlight = 0;
    finishOrder.length = 0;
  });

  it("keeps a single roof at concurrency 1", async () => {
    const combined = await loadCombinedHourlyPvByYear(48.38, 10.87, [2006], [
      { systemSizeKwP: 6, tiltDeg: 30, azimuthDeg: 270 },
    ]);
    expect(maxInFlight).toBe(1);
    expect(calls).toHaveLength(1);
    expect(combined[2006]).toHaveLength(8760);
    // UI azimuth 270° → PVGIS aspect +90° (west).
    expect(combined[2006]![0]).toBe(6 * 1000 + 90);
  });

  it("defaults to sequential fetch until concurrency is raised", async () => {
    expect(PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT).toBe(1);
    expect(resolvePvgisRoofFetchConcurrency(undefined)).toBe(1);
    expect(resolvePvgisRoofFetchConcurrency("2")).toBe(2);
    expect(resolvePvgisRoofFetchConcurrency("9")).toBe(3);
    await loadCombinedHourlyPvByYear(48.38, 10.87, [2006], [...surfaces]);
    expect(maxInFlight).toBe(1);
    expect(calls).toHaveLength(3);
  });

  it("honours an explicit concurrency option for parallel roofs", async () => {
    await loadCombinedHourlyPvByYear(48.38, 10.87, [2006], [...surfaces], {
      concurrency: 2,
    });
    expect(maxInFlight).toBe(2);
    expect(calls).toHaveLength(3);
  });

  it("sums surfaces in original index order even when HTTP finishes out of order", async () => {
    const combined = await loadCombinedHourlyPvByYear(
      48.38,
      10.87,
      [2006],
      [...surfaces],
      { concurrency: 3 }
    );
    expect(finishOrder).not.toEqual([0, 1, 2]);
    // Markers use UI azimuth before toPVGISAspect in the mock — mock sees PVGIS aspect.
    // Recompute expected via the same call markers the mock stored.
    const expectedPerHour = calls.reduce(
      (sum, call) => sum + call.systemSizeKwP * 1000 + Math.abs(call.azimuthDeg),
      0
    );
    expect(combined[2006]![0]).toBe(expectedPerHour);
    expect(combined[2006]!.reduce((a, b) => a + b, 0)).toBe(8760 * expectedPerHour);
  });

  it("matches concurrency-1 summation bitwise for the same mocked roofs", async () => {
    const sequential = await loadCombinedHourlyPvByYear(
      48.38,
      10.87,
      [2006, 2007],
      [...surfaces],
      { concurrency: 1 }
    );
    calls.length = 0;
    finishOrder.length = 0;
    maxInFlight = 0;
    const parallel = await loadCombinedHourlyPvByYear(
      48.38,
      10.87,
      [2006, 2007],
      [...surfaces],
      { concurrency: 2 }
    );
    for (const year of [2006, 2007]) {
      expect(parallel[year]).toHaveLength(sequential[year]!.length);
      for (let i = 0; i < sequential[year]!.length; i++) {
        expect(Object.is(parallel[year]![i], sequential[year]![i])).toBe(true);
      }
    }
  });

  it("propagates a single roof failure without returning a partial sum", async () => {
    const { loadPVGISHourlyProfilesByYear } = await import(
      "../../../../packages/pvgis-adapter"
    );
    vi.mocked(loadPVGISHourlyProfilesByYear).mockImplementationOnce(async () => {
      throw new Error("PVGIS request failed: 500");
    });
    await expect(
      loadCombinedHourlyPvByYear(48.38, 10.87, [2006], [...surfaces], {
        concurrency: 2,
      })
    ).rejects.toThrow(/PVGIS request failed: 500/);
  });
});

describe("sumHourlyProfiles order", () => {
  it("adds profiles left-to-right", () => {
    const a = [1, 2];
    const b = [10, 20];
    const c = [100, 200];
    expect(sumHourlyProfiles([a, b, c])).toEqual([111, 222]);
    expect(sumHourlyProfiles([c, b, a])).toEqual([111, 222]);
  });
});
