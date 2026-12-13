/**
 * Usable-capacity (state-of-health) curves for operating-year simulation.
 *
 * Registry: `usable-capacity-linear-100-80-70-v1`. Spec:
 * docs/internal/speicherwert-model.md §4.
 */

export type CapacityCurve = {
  /** Registry / spec identifier, persisted with every result. */
  id: string;
  /** How operating year t is mapped to the curve. */
  sampling: "mid-year" | "constant";
  /**
   * Usable-capacity fraction for operating year t (1-based), relative to
   * the nominal usable capacity. Must be finite and in (0, 1].
   */
  stateOfHealth: (operatingYear: number) => number;
};

/** Linear fade of the locked scenario: 2 percentage points per year. */
export const LINEAR_USABLE_CAPACITY_FADE_PER_YEAR = 0.02;

/** s(τ) = 1 − 0.02·τ, τ in years since commissioning. */
export function linearUsableCapacityFraction(yearsSinceCommissioning: number): number {
  return 1 - LINEAR_USABLE_CAPACITY_FADE_PER_YEAR * yearsSinceCommissioning;
}

/**
 * Locked scenario: 100 % at commissioning, 80 % after 10 years, 70 % after
 * 15 years (the 15-year value is a linear extrapolation). Operating year t
 * uses the mid-year value s(t − 0.5), which equals the annual mean of a
 * linear fade: s_1 = 0.99, s_10 = 0.81, s_15 = 0.71.
 */
export const USABLE_CAPACITY_LINEAR_100_80_70_V1: CapacityCurve = {
  id: "usable-capacity-linear-100-80-70-v1",
  sampling: "mid-year",
  stateOfHealth: (operatingYear) => linearUsableCapacityFraction(operatingYear - 0.5),
};

/**
 * Verification only: no fade (SoH 100 % in every operating year). Used to
 * check parity with SpeicherGrenze. Not a product scenario.
 */
export const USABLE_CAPACITY_CONSTANT_100_VERIFICATION: CapacityCurve = {
  id: "usable-capacity-constant-100-verification",
  sampling: "constant",
  stateOfHealth: () => 1,
};
