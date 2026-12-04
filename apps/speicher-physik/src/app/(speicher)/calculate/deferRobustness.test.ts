import { describe, expect, it } from "vitest";

import type { EvCalculationInput } from "@/load/resolveEvLoadComponent";
import { defersHouseholdRobustness } from "./runHouseholdCalculation";

function ev(
  chargingStrategy: "unmanaged" | "pv-surplus",
  phaseMode?: "automatic",
): EvCalculationInput {
  return {
    enabled: true,
    chargingStrategy,
    phaseMode,
  } as EvCalculationInput;
}

describe("defersHouseholdRobustness", () => {
  it("keeps Standardladen in the main request", () => {
    expect(defersHouseholdRobustness(ev("unmanaged"))).toBe(false);
    expect(defersHouseholdRobustness(null)).toBe(false);
  });

  it("defers PV-Überschussladen once a wallbox mode is selected", () => {
    expect(defersHouseholdRobustness(ev("pv-surplus", "automatic"))).toBe(true);
    expect(defersHouseholdRobustness(ev("pv-surplus"))).toBe(false);
  });
});
