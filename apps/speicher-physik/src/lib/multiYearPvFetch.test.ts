import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: Array<{ systemSizeKwP: number }> = [];
let inFlight = 0;
let maxInFlight = 0;

vi.mock("../../../../packages/pvgis-adapter", async () => {
  const actual = await vi.importActual<typeof import("../../../../packages/pvgis-adapter")>(
    "../../../../packages/pvgis-adapter",
  );
  return {
    ...actual,
    loadPVGISHourlyProfilesByYear: vi.fn(async (params: { systemSizeKwP: number; startYear: number; endYear: number }) => {
      calls.push({ systemSizeKwP: params.systemSizeKwP });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight -= 1;
      const byYear: Record<number, number[]> = {};
      for (let year = params.startYear; year <= params.endYear; year += 1) {
        byYear[year] = new Array<number>(8760).fill(params.systemSizeKwP);
      }
      return byYear;
    }),
  };
});

import { loadCombinedHourlyPvByYear } from "./multiYearSimulation";

describe("combined PV fetch", () => {
  beforeEach(() => {
    calls.length = 0;
    inFlight = 0;
    maxInFlight = 0;
  });

  it("requests each roof only after the previous document can be released", async () => {
    const combined = await loadCombinedHourlyPvByYear(48.38, 10.87, [2006], [
      { systemSizeKwP: 6, tiltDeg: 30, azimuthDeg: 270 },
      { systemSizeKwP: 6, tiltDeg: 30, azimuthDeg: 90 },
    ]);

    expect(maxInFlight).toBe(1);
    expect(calls.map((call) => call.systemSizeKwP)).toEqual([6, 6]);
    expect(combined[2006]).toHaveLength(8760);
    expect(combined[2006][0]).toBe(12);
    expect(combined[2006].reduce((sum, value) => sum + value, 0)).toBe(8760 * 12);
  });
});
