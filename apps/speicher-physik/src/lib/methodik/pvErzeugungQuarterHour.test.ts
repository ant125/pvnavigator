import { describe, expect, it } from "vitest";

import {
  TEMPORAL_DISTRIBUTION_LOAD_KWH,
  TEMPORAL_DISTRIBUTION_PROFILE_A_KWH,
  TEMPORAL_DISTRIBUTION_PROFILE_B_KWH,
  expandHourEnergyToQuarterHours,
  hourEnergyFromMeanPowerKw,
  syntheticNoStorageBalance,
} from "./pvErzeugungQuarterHour";

describe("pvErzeugungQuarterHour", () => {
  it("expands hourly energy with E/4 energy conservation", () => {
    expect(hourEnergyFromMeanPowerKw(4)).toBe(4);
    const result = expandHourEnergyToQuarterHours(4);
    expect(result.quartersKwh).toEqual([1, 1, 1, 1]);
    expect(result.sumKwh).toBe(4);
    expect(result.differenceKwh).toBe(0);
  });

  it("reproduces the synthetic temporal-distribution balances", () => {
    const profileA = syntheticNoStorageBalance(
      TEMPORAL_DISTRIBUTION_PROFILE_A_KWH,
      TEMPORAL_DISTRIBUTION_LOAD_KWH
    );
    expect(profileA.pvEnergyKwh).toBe(1);
    expect(profileA.loadEnergyKwh).toBe(1);
    expect(profileA.directSelfConsumptionKwh).toBe(0);
    expect(profileA.gridImportKwh).toBe(1);
    expect(profileA.gridExportKwh).toBe(1);

    const profileB = syntheticNoStorageBalance(
      TEMPORAL_DISTRIBUTION_PROFILE_B_KWH,
      TEMPORAL_DISTRIBUTION_LOAD_KWH
    );
    expect(profileB.pvEnergyKwh).toBe(1);
    expect(profileB.loadEnergyKwh).toBe(1);
    expect(profileB.directSelfConsumptionKwh).toBe(0.5);
    expect(profileB.gridImportKwh).toBe(0.5);
    expect(profileB.gridExportKwh).toBe(0.5);
  });
});
