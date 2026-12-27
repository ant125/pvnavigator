import { describe, expect, it } from "vitest";
import {
  BackupReserveInputError,
  deriveRecommendedInitialCapacityKwh,
  deriveRecommendedPlanningSize,
  deriveRequiredRemainingCapacityKwh,
  PLANNING_REMAINING_CAPACITY_FRACTION,
  requireBackupReserveKwh,
  reserveTreatmentOfSizingRule,
  resolveReportedEnergyCapacity,
  SIMULATED_BATTERY_MAX_KWH,
  SIZING_RULE_DC_FULL_CYCLES,
  SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
  SIZING_RULE_LEGACY_PLATEAU,
} from "./speicherRecommendation";

/**
 * Exact reference for ⌈(C + R) / 0.8⌉ = ⌈5 (C + R) / 4⌉ with R given in
 * quarter kWh, so no binary fraction enters the reference.
 */
function exactInitialKwh(technicalKwh: number, reserveQuarterKwh: number): number {
  const numerator = 5 * (4 * technicalKwh + reserveQuarterKwh);
  return Math.ceil(numerator / 16);
}

describe("C1 planning: ⌈(C_tech + R) / 0.8⌉", () => {
  it("reproduces the reserve-free rule exactly when R = 0", () => {
    for (let technical = 0; technical <= 40; technical++) {
      expect(
        deriveRecommendedInitialCapacityKwh({
          technicalSizeKwh: technical,
          backupReserveKwh: 0,
        }),
      ).toBe(deriveRecommendedPlanningSize(technical));
    }
  });

  it("matches exact rational arithmetic for the offered reserves", () => {
    for (const [reserve, quarters] of [
      [1.5, 6],
      [2, 8],
      [3, 12],
      [2.25, 9],
      [0.25, 1],
    ] as const) {
      for (let technical = 1; technical <= SIMULATED_BATTERY_MAX_KWH; technical++) {
        expect(
          deriveRecommendedInitialCapacityKwh({
            technicalSizeKwh: technical,
            backupReserveKwh: reserve,
          }),
        ).toBe(exactInitialKwh(technical, quarters));
      }
    }
  });

  it("keeps C_tech available above the fixed reserve at 80 % remaining capacity", () => {
    for (const reserve of [0, 1.5, 2, 3, 2.25, 4.9, 5]) {
      for (let technical = 1; technical <= SIMULATED_BATTERY_MAX_KWH; technical++) {
        const initial = deriveRecommendedInitialCapacityKwh({
          technicalSizeKwh: technical,
          backupReserveKwh: reserve,
        });
        expect(Number.isInteger(initial)).toBe(true);
        expect(
          PLANNING_REMAINING_CAPACITY_FRACTION * initial - reserve,
        ).toBeGreaterThanOrEqual(technical - 1e-9);
        // Smallest such whole kWh: one kWh less no longer carries C_tech + R.
        expect(
          PLANNING_REMAINING_CAPACITY_FRACTION * (initial - 1) - reserve,
        ).toBeLessThan(technical - 1e-9);
      }
    }
  });

  it("reproduces the approved reference table for scenarios A–E", () => {
    const technical = { A: 4, B: 7, C: 9, D: 10, E: 8 } as const;
    const expected = {
      A: [5, 7, 8, 9],
      B: [9, 11, 12, 13],
      C: [12, 14, 14, 15],
      D: [13, 15, 15, 17],
      E: [10, 12, 13, 14],
    } as const;
    for (const id of Object.keys(technical) as Array<keyof typeof technical>) {
      const row = [0, 1.5, 2, 3].map((reserve) =>
        deriveRecommendedInitialCapacityKwh({
          technicalSizeKwh: technical[id],
          backupReserveKwh: reserve,
        }),
      );
      expect(row, id).toEqual(expected[id]);
    }
  });

  it("does not round a fractional reserve before the division", () => {
    // ⌈(4 + 1,5) / 0,8⌉ = ⌈6,875⌉ = 7; a reserve rounded to 2 kWh would give 8.
    expect(
      deriveRecommendedInitialCapacityKwh({ technicalSizeKwh: 4, backupReserveKwh: 1.5 }),
    ).toBe(7);
    expect(deriveRequiredRemainingCapacityKwh(4, 1.5)).toBe(5.5);
  });

  it("invents no capacity when no size reaches 250 cycles", () => {
    for (const reserve of [0, 1.5, 3]) {
      expect(
        deriveRecommendedInitialCapacityKwh({ technicalSizeKwh: 0, backupReserveKwh: reserve }),
      ).toBe(0);
      expect(deriveRequiredRemainingCapacityKwh(0, reserve)).toBe(0);
    }
  });

  it("rejects a reserve that is negative or not finite", () => {
    for (const bad of [-0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => requireBackupReserveKwh(bad)).toThrow(BackupReserveInputError);
      expect(() =>
        deriveRecommendedInitialCapacityKwh({ technicalSizeKwh: 6, backupReserveKwh: bad }),
      ).toThrow(BackupReserveInputError);
    }
    expect(requireBackupReserveKwh(undefined)).toBe(0);
  });

  it("is not clamped to the simulated sweep", () => {
    const initial = deriveRecommendedInitialCapacityKwh({
      technicalSizeKwh: 24,
      backupReserveKwh: 2,
    });
    expect(initial).toBe(33);
    const energy = resolveReportedEnergyCapacity({
      sizingMethodology: "dc-full-cycles",
      recommendedTechnicalSize: 24,
      recommendedPlanningSize: initial,
      batterySizes: Array.from({ length: 28 }, (_, i) => i + 3),
    });
    expect(energy).toEqual({
      capacityKwh: 33,
      availableInSweep: false,
      role: "initial-usable",
    });
  });
});

describe("sizing rule identifiers", () => {
  it("maps only the C1 rule to the additive reserve treatment", () => {
    expect(reserveTreatmentOfSizingRule(SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE)).toBe(
      "reserve-additive",
    );
    expect(reserveTreatmentOfSizingRule(SIZING_RULE_DC_FULL_CYCLES)).toBe("reserve-in-sweep");
    expect(reserveTreatmentOfSizingRule(SIZING_RULE_LEGACY_PLATEAU)).toBe("reserve-in-sweep");
    expect(reserveTreatmentOfSizingRule(undefined)).toBe("reserve-in-sweep");
  });
});
