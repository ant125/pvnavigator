import { describe, expect, it } from "vitest";

import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "../../../../../packages/pv-core";
import { deriveDcFullCycleTechnicalSize } from "@/lib/speicherRecommendation";

const SIZES = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;

/** Production rule on a synthetic n_DC(C) curve; 1/64 of the DC energy is booked as conversion loss (exact in binary). */
function select(cyclesOf: (sizeKwh: number) => number, sizes = SIZES) {
  const dc = (size: number) => cyclesOf(size) * size;
  const loss = (size: number) => dc(size) / 64;
  return deriveDcFullCycleTechnicalSize({
    batterySizes: sizes,
    averageBatteryDischargedKwh: Object.fromEntries(sizes.map((s) => [s, dc(s) - loss(s)])),
    averageDischargeLossBatteryToAcKwh: Object.fromEntries(sizes.map((s) => [s, loss(s)])),
  });
}

/** The published definition: max{C : n_DC(C) >= 250}. */
function definition(cyclesOf: (sizeKwh: number) => number): number | undefined {
  return SIZES.filter((s) => cyclesOf(s) >= 250).at(-1);
}

describe("C250 as documented in „Technische Speicherdimensionierung“", () => {
  it("investigates 3 to 30 kWh in 1 kWh steps", () => {
    expect(SIZES).toEqual(Array.from({ length: 28 }, (_, i) => 3 + i));
  });

  it("includes a capacity with exactly 250 cycles and excludes one just below", () => {
    expect(select((s) => (s < 9 ? 300 : s === 9 ? 250 : 200)).technicalSizeKwh).toBe(9);
    expect(select((s) => (s < 9 ? 300 : s === 9 ? 249.999 : 200)).technicalSizeKwh).toBe(8);
  });

  it("reports no limit when no capacity qualifies", () => {
    expect(select(() => 249)).toMatchObject({ status: "none", technicalSizeKwh: 0 });
  });

  it("returns the upper boundary when 30 kWh still qualifies", () => {
    expect(select(() => 260)).toMatchObject({ status: "selected", technicalSizeKwh: 30 });
  });

  it("takes the largest qualifying capacity of nonmonotonic curves", () => {
    const rising = (s: number) => (s >= 6 && s <= 7 ? 255 : 240);
    const twoBands = (s: number) => (s <= 5 || (s >= 12 && s <= 14) ? 260 : 230);
    const isolated = (s: number) => (s === 30 ? 250 : 100);
    expect(select(rising).technicalSizeKwh).toBe(7);
    expect(select(twoBands).technicalSizeKwh).toBe(14);
    expect(select(isolated).technicalSizeKwh).toBe(30);
    for (const curve of [rising, twoBands, isolated]) {
      expect(select(curve).technicalSizeKwh).toBe(definition(curve));
    }
  });

  it("does not depend on the order of the capacities", () => {
    const curve = (s: number) => 330 - 8 * s;
    expect(select(curve, [...SIZES].reverse()).technicalSizeKwh).toBe(definition(curve));
  });
});
