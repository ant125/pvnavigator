import { describe, expect, it } from "vitest";
import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "../../../../packages/pv-core";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { WPUQ_COHORT_SIZE } from "./wpuqCohort";
import {
  simulateWpuqHouseholdRobustness,
  wpuqHouseholdIdsInWindow,
} from "./wpuqRobustness";
import { ROBUSTNESS_BATCH_HOUSES } from "./wpuqRobustnessStats";

function syntheticPv15(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < STEPS_PER_NON_LEAP_YEAR_15; i++) {
    const hourOfDay = Math.floor(i / 4) % 24;
    out[i] = hourOfDay >= 8 && hourOfDay < 16 ? 0.15 : 0;
  }
  return out;
}

describe("customer WPuQ robustness pipeline", () => {
  it(
    "runs exactly 27 extra simulations on injected PV with scaled household load only",
    async () => {
      const annual = 4321;
      const pv = syntheticPv15();
      let pvCalls = 0;
      const getPvForYear = () => {
        pvCalls += 1;
        return pv;
      };
      const progressStages: string[] = [];
      const smartmeterCounts: number[] = [];

      const result = await calculateSpeicherResult({
        annualConsumptionKWh: annual,
        pvSystemKwP: 10,
        latitude: 48.14,
        longitude: 11.58,
        tiltDeg: 35,
        azimuthDeg: 180,
        getPvForYear,
        years: [2019],
        batterySizes: [5, 10, 15],
        onProgress: (event) => {
          progressStages.push(event.stage);
          if (event.stage === "smartmeter") {
            smartmeterCounts.push(event.completed);
          }
        },
      });

      expect(result.robustness.cohortSize).toBe(WPUQ_COHORT_SIZE);
      expect(result.robustness.houses).toHaveLength(WPUQ_COHORT_SIZE);
      expect(result.robustness.householdAnnualKwh).toBe(annual);
      expect(pvCalls).toBe(1 + WPUQ_COHORT_SIZE);

      const houseIds = result.robustness.houses.map((h) => h.houseId);
      expect(new Set(houseIds).size).toBe(WPUQ_COHORT_SIZE);

      for (const house of result.robustness.houses) {
        expect(house.eigenverbrauchKwh).toBeGreaterThan(0);
        expect(house.autarkiePct).toBeGreaterThan(0);
        expect(house.netzbezugKwh).toBeGreaterThanOrEqual(0);
        expect(house.einspeisungKwh).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(house.technicalSpeichergrenzeKwh)).toBe(true);
      }

      expect(result.robustness.sizeFrequency.reduce((s, r) => s + r.householdCount, 0)).toBe(
        WPUQ_COHORT_SIZE
      );
      expect(result.robustness.ranges.eigenverbrauchKwh.min).toBeLessThanOrEqual(
        result.robustness.ranges.eigenverbrauchKwh.max
      );
      expect(result.wasserWasserRobustness).toBeNull();
      expect(result.speicherGrenz.averageLoadKwhAnnual).toBeCloseTo(annual, 6);
      expect(result.speicherGrenz.averagePvYieldKwhAnnual).toBeCloseTo(
        pv.reduce((s, x) => s + x, 0),
        6
      );

      expect(progressStages.filter((s) => s === "pvgis")).toEqual(["pvgis"]);
      expect(progressStages.filter((s) => s === "consumption")).toEqual([
        "consumption",
      ]);
      expect(progressStages.filter((s) => s === "physics")).toEqual(["physics"]);
      expect(progressStages.filter((s) => s === "ev")).toEqual([]);
      expect(progressStages.filter((s) => s === "wwprofiles")).toEqual([]);
      expect(smartmeterCounts).toEqual(
        Array.from({ length: WPUQ_COHORT_SIZE + 1 }, (_, i) => i)
      );
      expect(progressStages.indexOf("physics")).toBeLessThan(
        progressStages.indexOf("smartmeter")
      );
    },
    60_000
  );

  it("covers each of the 27 households in exactly one window", () => {
    const seen = new Map<string, number>();
    for (let offset = 0; offset < WPUQ_COHORT_SIZE; offset += ROBUSTNESS_BATCH_HOUSES) {
      for (const houseId of wpuqHouseholdIdsInWindow(offset, ROBUSTNESS_BATCH_HOUSES)) {
        seen.set(houseId, (seen.get(houseId) ?? 0) + 1);
      }
    }
    expect(seen.size).toBe(WPUQ_COHORT_SIZE);
    expect([...seen.values()].every((count) => count === 1)).toBe(true);
  });

  it(
    "matches a single call when the same households are run in windows",
    async () => {
      const pv = syntheticPv15();
      const shared = {
        householdAnnualKwh: 4000,
        getPvForYear: () => pv,
        applyStorageFirstEv: () => ({
          surplusKwh: new Array<number>(STEPS_PER_NON_LEAP_YEAR_15).fill(0),
          gridKwh: new Array<number>(STEPS_PER_NON_LEAP_YEAR_15).fill(0),
        }),
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 13,
        years: DEFAULT_MULTI_YEAR_YEARS,
        batterySizes: DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
      };
      const unified = await simulateWpuqHouseholdRobustness({
        ...shared,
        profileOffset: 0,
        profileLimit: 2,
      });
      const first = await simulateWpuqHouseholdRobustness({
        ...shared,
        profileOffset: 0,
        profileLimit: 1,
      });
      const second = await simulateWpuqHouseholdRobustness({
        ...shared,
        profileOffset: 1,
        profileLimit: 1,
      });
      expect([...first, ...second]).toEqual(unified);
    },
    55_000,
  );
});
