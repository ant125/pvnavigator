import { describe, expect, it } from "vitest";
import { ROBUSTNESS_BATCH_HOUSES } from "./wpuqRobustnessStats";
import { wpuqHouseholdIdsInWindow } from "./wpuqRobustness";
import { wpuqWwProfileIdsInWindow } from "./wpuqWwRobustness";
import { readRobustnessCalculationStatus } from "./robustnessStatus";

describe("readRobustnessCalculationStatus", () => {
  it("lists every household window as pending when nothing is stored", () => {
    const status = readRobustnessCalculationStatus({
      robustnessContinuation: {
        batchSize: ROBUSTNESS_BATCH_HOUSES,
        householdCount: 27,
        wasserWasserCount: 0,
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 8,
        productionTechnicalSizeKwh: null,
      },
      robustnessPartial: {},
    });
    expect(status.open).toBe(true);
    expect(status.household.completed).toBe(0);
    expect(status.household.pendingOffsets).toEqual([
      0, 4, 8, 12, 16, 20, 24,
    ]);
  });

  it("does not treat a high offset as completion when an earlier window is missing", () => {
    const ids = wpuqHouseholdIdsInWindow(0, 27);
    const later = ids.slice(8, 12).map((houseId) => ({
      houseId,
      technicalSpeichergrenzeKwh: 10,
      eigenverbrauchKwh: 1,
      eigenverbrauchsquotePct: 1,
      autarkiePct: 1,
      netzbezugKwh: 1,
      einspeisungKwh: 1,
    }));
    const status = readRobustnessCalculationStatus({
      robustnessContinuation: {
        batchSize: ROBUSTNESS_BATCH_HOUSES,
        householdCount: 27,
        wasserWasserCount: 0,
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 8,
        productionTechnicalSizeKwh: null,
      },
      robustnessPartial: { houses: later },
    });
    expect(status.household.completed).toBe(4);
    expect(status.household.pendingOffsets).toContain(0);
    expect(status.household.pendingOffsets).toContain(4);
    expect(status.household.pendingOffsets).not.toContain(8);
  });

  it("clears household pending once the payload exists and keeps WW pending", () => {
    const houseIds = wpuqHouseholdIdsInWindow(0, 27);
    const wwIds = wpuqWwProfileIdsInWindow(0, 24);
    const houses = houseIds.map((houseId) => ({
      houseId,
      technicalSpeichergrenzeKwh: 10,
      eigenverbrauchKwh: 1,
      eigenverbrauchsquotePct: 1,
      autarkiePct: 1,
      netzbezugKwh: 1,
      einspeisungKwh: 1,
    }));
    const wwDone = wwIds.slice(0, 4).map((profileId, i) => ({
      profileId,
      houseId: `WH${i}`,
      technicalSpeichergrenzeKwh: 12,
      eigenverbrauchKwh: 1,
      eigenverbrauchsquotePct: 1,
      autarkiePct: 1,
      netzbezugKwh: 1,
      einspeisungKwh: 1,
    }));
    const status = readRobustnessCalculationStatus({
      robustnessContinuation: {
        batchSize: ROBUSTNESS_BATCH_HOUSES,
        householdCount: 27,
        wasserWasserCount: 24,
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 8,
        productionTechnicalSizeKwh: 12,
      },
      robustness: {
        cohortSize: 27,
        householdAnnualKwh: 4000,
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 8,
        sizeUnchangedCount: 27,
        sizeFrequency: [],
        ranges: {},
        conclusionParagraphs: [],
        houses,
      },
      robustnessPartial: { houses, wwProfiles: wwDone },
    });
    expect(status.household.pendingOffsets).toEqual([]);
    expect(status.wasserWasser.pendingOffsets[0]).toBe(4);
    expect(status.wasserWasser.completed).toBe(4);
  });
});
