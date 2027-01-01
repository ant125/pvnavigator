import {
  deriveDcFullCycleTechnicalSize,
  DC_FULL_CYCLES_PER_YEAR_MINIMUM,
} from "@/lib/speicherRecommendation";

/** Illustrative capacity series of `/methodik/technische-speicherdimensionierung` (section 04, Abbildung 2). */

export type IllustrativeCapacityPoint = {
  sizeKwh: number;
  cyclesPerYear: number;
  qualifies: boolean;
};

/** Freely chosen example values (owner text), not simulation results. */
const ILLUSTRATIVE_CYCLES: readonly (readonly [sizeKwh: number, cycles: number])[] = [
  [6, 280],
  [7, 263],
  [8, 248],
  [9, 230],
];

/** Example series of section 04, evaluated with the production selection rule. */
export function illustrativeCapacitySeries(): {
  points: readonly IllustrativeCapacityPoint[];
  thresholdCycles: number;
  technicalLimitKwh: number;
} {
  const sizing = deriveDcFullCycleTechnicalSize({
    batterySizes: ILLUSTRATIVE_CYCLES.map(([size]) => size),
    averageBatteryDischargedKwh: Object.fromEntries(
      ILLUSTRATIVE_CYCLES.map(([size, cycles]) => [size, size * cycles])
    ),
    averageDischargeLossBatteryToAcKwh: Object.fromEntries(
      ILLUSTRATIVE_CYCLES.map(([size]) => [size, 0])
    ),
  });
  return {
    points: ILLUSTRATIVE_CYCLES.map(([sizeKwh, cyclesPerYear]) => ({
      sizeKwh,
      cyclesPerYear,
      qualifies: cyclesPerYear >= DC_FULL_CYCLES_PER_YEAR_MINIMUM,
    })),
    thresholdCycles: DC_FULL_CYCLES_PER_YEAR_MINIMUM,
    technicalLimitKwh: sizing.technicalSizeKwh,
  };
}
