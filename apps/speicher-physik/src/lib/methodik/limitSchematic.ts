/**
 * Shape of the explanatory figure on /methodik. It shows the sizing rule, not a
 * calculation result: the curve is drawn to fall like a typical cycle curve.
 * Threshold and planning reserve come from the production constants, so the
 * marked bars follow the implemented rule.
 */
import {
  DC_FULL_CYCLES_PER_YEAR_MINIMUM,
  SIMULATED_BATTERY_MAX_KWH,
  deriveRecommendedPlanningSize,
} from "@/lib/speicherRecommendation";

const SMALLEST_SIZE_KWH = 3;
const AXIS_MAX_CYCLES = 340;

function schematicCycles(sizeKwh: number): number {
  return 330 / (1 + (sizeKwh / 19.4) ** 1.594);
}

export type LimitSchematicBar = {
  sizeKwh: number;
  /** Bar height as a share of the plot height, 0–1. */
  height: number;
  kind: "meets" | "limit" | "below" | "initial";
};

export function buildLimitSchematic(): {
  bars: readonly LimitSchematicBar[];
  thresholdHeight: number;
  /** Horizontal bar centres as a share of the plot width, 0–1. */
  limitPosition: number;
  initialPosition: number;
} {
  const sizes = Array.from(
    { length: SIMULATED_BATTERY_MAX_KWH - SMALLEST_SIZE_KWH + 1 },
    (_, index) => SMALLEST_SIZE_KWH + index
  );
  const limitKwh = Math.max(
    ...sizes.filter(
      (size) => schematicCycles(size) >= DC_FULL_CYCLES_PER_YEAR_MINIMUM
    )
  );
  const initialKwh = deriveRecommendedPlanningSize(limitKwh);
  const position = (sizeKwh: number) =>
    (sizeKwh - SMALLEST_SIZE_KWH + 0.5) / sizes.length;

  return {
    bars: sizes.map((sizeKwh) => ({
      sizeKwh,
      height: schematicCycles(sizeKwh) / AXIS_MAX_CYCLES,
      kind:
        sizeKwh === limitKwh
          ? "limit"
          : sizeKwh === initialKwh
            ? "initial"
            : sizeKwh < limitKwh
              ? "meets"
              : "below",
    })),
    thresholdHeight: DC_FULL_CYCLES_PER_YEAR_MINIMUM / AXIS_MAX_CYCLES,
    limitPosition: position(limitKwh),
    initialPosition: position(initialKwh),
  };
}
