import {
  deriveDcFullCycleTechnicalSize,
  DC_FULL_CYCLES_PER_YEAR_MINIMUM,
} from "@/lib/speicherRecommendation";

/**
 * Data of `/methodik/technische-speicherdimensionierung`: section roadmap,
 * planning horizon and the illustrative capacity series of section 04.
 */

/**
 * The article is published section by section. Planned sections are never
 * rendered (no empty sections, no anchors); the article test compares both.
 */
export const DIMENSIONIERUNG_ROADMAP = [
  { number: "01", title: "Zielsetzung", status: "veröffentlicht" },
  { number: "02", title: "Wissenschaftliche Grundlagen", status: "veröffentlicht" },
  { number: "03", title: "Kapazitätsabhängige Simulation", status: "veröffentlicht" },
  { number: "04", title: "Technische Speichergrenze C250", status: "veröffentlicht" },
  { number: "05", title: "Reserve-additive Dimensionierung", status: "geplant" },
  { number: "06", title: "Alterung und Restkapazität", status: "geplant" },
  { number: "07", title: "Empfohlene Anfangskapazität", status: "geplant" },
  { number: "08", title: "Vergleichsrechnungen", status: "geplant" },
  { number: "09", title: "Interpretation und Modellgrenzen", status: "geplant" },
  { number: "10", title: "Wissenschaftliche Quellen", status: "veröffentlicht" },
] as const;

/**
 * Planning horizon named by the methodology. Display value only: production
 * has no separate constant, the horizon is part of the meaning of
 * `PLANNING_REMAINING_CAPACITY_FRACTION` (remaining capacity after 10 years).
 */
export const PLANNING_HORIZON_YEARS = 10;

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
