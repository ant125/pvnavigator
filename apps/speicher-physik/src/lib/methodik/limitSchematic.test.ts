import { describe, expect, it } from "vitest";

import {
  DC_FULL_CYCLES_PER_YEAR_MINIMUM,
  deriveDcFullCycleTechnicalSize,
  deriveRecommendedPlanningSize,
} from "@/lib/speicherRecommendation";

import { METHODIK_STORAGE_SCENARIOS } from "./computeVolume";
import { buildLimitSchematic } from "./limitSchematic";

describe("limit schematic", () => {
  const { bars, thresholdHeight } = buildLimitSchematic();
  const limit = bars.find((bar) => bar.kind === "limit");
  const initial = bars.find((bar) => bar.kind === "initial");

  it("draws one bar per investigated capacity, 3 to 30 kWh", () => {
    expect(bars).toHaveLength(METHODIK_STORAGE_SCENARIOS - 1);
    expect(bars[0].sizeKwh).toBe(3);
    expect(bars.at(-1)?.sizeKwh).toBe(30);
    expect(bars.every((bar) => bar.height > 0 && bar.height < 1)).toBe(true);
  });

  it("marks the same bars as the implemented sizing rule", () => {
    const sizes = bars.map((bar) => bar.sizeKwh);
    const cycles = (height: number) =>
      (height / thresholdHeight) * DC_FULL_CYCLES_PER_YEAR_MINIMUM;
    const sizing = deriveDcFullCycleTechnicalSize({
      batterySizes: sizes,
      averageBatteryDischargedKwh: Object.fromEntries(
        bars.map((bar) => [bar.sizeKwh, cycles(bar.height) * bar.sizeKwh])
      ),
      averageDischargeLossBatteryToAcKwh: Object.fromEntries(
        sizes.map((size) => [size, 0])
      ),
    });

    expect(limit?.sizeKwh).toBe(sizing.technicalSizeKwh);
    expect(initial?.sizeKwh).toBe(
      deriveRecommendedPlanningSize(sizing.technicalSizeKwh)
    );
  });
});
