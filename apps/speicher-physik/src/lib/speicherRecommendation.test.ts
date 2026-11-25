import { describe, expect, it } from "vitest";
import {
  DC_FULL_CYCLES_PER_YEAR_MINIMUM,
  DEFAULT_PLATEAU_DELTA_THRESHOLD_KWH,
  deriveDcFullCycleTechnicalSize,
  deriveRecommendedPlanningSize,
  deriveRecommendedTechnicalSize,
  getPhysicalKpiLookupSize,
  LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION,
  PLANNING_REMAINING_CAPACITY_FRACTION,
  resolveReportedEnergyCapacity,
} from "./speicherRecommendation";

function chartPoints(
  deltas: Array<{ size: number; deltaEigenverbrauch: number }>
) {
  return deltas;
}

describe("deriveRecommendedTechnicalSize", () => {
  it("returns the previous size when the first delta is below 50", () => {
    const data = chartPoints([
      { size: 0, deltaEigenverbrauch: 0 },
      { size: 5, deltaEigenverbrauch: 120 },
      { size: 6, deltaEigenverbrauch: 45 },
      { size: 7, deltaEigenverbrauch: 30 },
    ]);
    expect(
      deriveRecommendedTechnicalSize({
        data,
        plateauDeltaThresholdKwh: DEFAULT_PLATEAU_DELTA_THRESHOLD_KWH,
      })
    ).toBe(5);
  });

  it("returns the final size when no delta is below 50", () => {
    const data = chartPoints([
      { size: 0, deltaEigenverbrauch: 0 },
      { size: 5, deltaEigenverbrauch: 120 },
      { size: 6, deltaEigenverbrauch: 80 },
      { size: 30, deltaEigenverbrauch: 55 },
    ]);
    expect(deriveRecommendedTechnicalSize({ data })).toBe(30);
  });

  it("returns 0 when the first battery point is below 50", () => {
    const data = chartPoints([
      { size: 0, deltaEigenverbrauch: 0 },
      { size: 5, deltaEigenverbrauch: 40 },
      { size: 6, deltaEigenverbrauch: 30 },
    ]);
    expect(deriveRecommendedTechnicalSize({ data })).toBe(0);
  });

  it("does not trigger at exactly 50 because the rule is strict < 50", () => {
    const data = chartPoints([
      { size: 0, deltaEigenverbrauch: 0 },
      { size: 5, deltaEigenverbrauch: 120 },
      { size: 6, deltaEigenverbrauch: 50 },
      { size: 7, deltaEigenverbrauch: 20 },
    ]);
    expect(deriveRecommendedTechnicalSize({ data })).toBe(6);
  });
});

describe("deriveRecommendedPlanningSize", () => {
  it("technical 9 kWh → planning 12 kWh", () => {
    expect(deriveRecommendedPlanningSize(9)).toBe(12);
  });

  it("technical 0 kWh → planning 0 kWh (no division)", () => {
    expect(deriveRecommendedPlanningSize(0)).toBe(0);
  });

  it("uses Math.ceil for the 80 % planning case (6 / 0.80 = 7.5 → 8)", () => {
    expect(PLANNING_REMAINING_CAPACITY_FRACTION).toBe(0.8);
    expect(6 / PLANNING_REMAINING_CAPACITY_FRACTION).toBeCloseTo(7.5, 5);
    expect(deriveRecommendedPlanningSize(6)).toBe(8);
    expect(deriveRecommendedPlanningSize(6) * 0.8).toBeCloseTo(6.4, 5);
  });

  it("keeps the stored 75 % case for older reports (8 / 0.75 → 11)", () => {
    expect(LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION).toBe(0.75);
    expect(deriveRecommendedPlanningSize(8, 0.75)).toBe(11);
  });

  it.each([
    [0, 0],
    [6, 8],
    [8, 10],
    [9, 12],
    [10, 13],
    [22, 28],
    [23, 29],
    [30, 38],
  ])("technical %i kWh → planning %i kWh", (technical, planning) => {
    expect(deriveRecommendedPlanningSize(technical)).toBe(planning);
  });
});

describe("getPhysicalKpiLookupSize", () => {
  it("uses recommendedTechnicalSize, not recommendedPlanningSize", () => {
    const recommendedTechnicalSize = 9;
    const recommendedPlanningSize =
      deriveRecommendedPlanningSize(recommendedTechnicalSize);

    expect(recommendedPlanningSize).toBe(12);
    expect(getPhysicalKpiLookupSize(recommendedTechnicalSize)).toBe(9);
    expect(getPhysicalKpiLookupSize(recommendedTechnicalSize)).not.toBe(
      recommendedPlanningSize
    );
  });

  it("planning size does not enter physical KPI lookup", () => {
    const technical = 6;
    const planning = deriveRecommendedPlanningSize(technical);
    expect(planning).toBe(8);
    expect(getPhysicalKpiLookupSize(technical)).toBe(technical);
    expect(getPhysicalKpiLookupSize(technical)).not.toBe(planning);
  });
});

const AUGSBURG_DC_CYCLES: Array<[number, number, number]> = [
  [5, 295.376873, 301.404973],
  [6, 268.846323, 274.332983],
  [7, 243.180756, 248.143628],
  [8, 220.590902, 225.092757],
  [9, 201.17719, 205.282847],
];

function mapsFromCycles(
  rows: Array<[number, number, number]>,
  numerator: "dc" | "ac"
) {
  const batterySizes = rows.map(([size]) => size);
  const averageBatteryDischargedKwh: Record<number, number> = {};
  const averageDischargeLossBatteryToAcKwh: Record<number, number> = {};
  for (const [size, acCycles, dcCycles] of rows) {
    const acKwh = acCycles * size;
    const dcKwh = dcCycles * size;
    averageBatteryDischargedKwh[size] = numerator === "ac" ? acKwh : acKwh;
    averageDischargeLossBatteryToAcKwh[size] =
      numerator === "dc" ? dcKwh - acKwh : 0;
  }
  return {
    batterySizes,
    averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh,
  };
}

describe("deriveDcFullCycleTechnicalSize", () => {
  it("selects 6 kWh for the Augsburg DC means and rejects the SoC numerator", () => {
    const dc = deriveDcFullCycleTechnicalSize(mapsFromCycles(AUGSBURG_DC_CYCLES, "dc"));
    expect(dc.status).toBe("selected");
    expect(dc.technicalSizeKwh).toBe(6);
    expect(dc.cyclesBySize[6]).toBeCloseTo(274.332983, 5);
    expect(dc.cyclesBySize[7]).toBeCloseTo(248.143628, 5);
    expect(dc.cyclesBySize[7]).toBeLessThan(DC_FULL_CYCLES_PER_YEAR_MINIMUM);

    const socAsIfDc = deriveDcFullCycleTechnicalSize({
      batterySizes: [6, 7],
      averageBatteryDischargedKwh: { 6: 274.33 * 6, 7: 250.65 * 7 },
      averageDischargeLossBatteryToAcKwh: { 6: 0, 7: 0 },
    });
    expect(socAsIfDc.technicalSizeKwh).toBe(7);
  });

  it("accepts exactly 250 cycles and keeps the largest qualifying size", () => {
    const exact = deriveDcFullCycleTechnicalSize({
      batterySizes: [5, 8, 6],
      averageBatteryDischargedKwh: { 5: 1240, 6: 1500, 8: 1900 },
      averageDischargeLossBatteryToAcKwh: { 5: 10, 6: 0, 8: 0 },
    });
    expect((1240 + 10) / 5).toBe(250);
    expect(exact.technicalSizeKwh).toBe(6);
    expect(exact.status).toBe("selected");
  });

  it("selects 4 kWh when 3 and 4 reach 250 cycles and 5 does not", () => {
    const selected = deriveDcFullCycleTechnicalSize({
      batterySizes: [3, 4, 5],
      averageBatteryDischargedKwh: { 3: 750, 4: 1000, 5: 1000 },
      averageDischargeLossBatteryToAcKwh: { 3: 0, 4: 0, 5: 0 },
    });
    expect(selected.cyclesBySize[3]).toBe(250);
    expect(selected.cyclesBySize[4]).toBe(250);
    expect(selected.cyclesBySize[5]).toBe(200);
    expect(selected.status).toBe("selected");
    expect(selected.technicalSizeKwh).toBe(4);
    expect(deriveRecommendedPlanningSize(selected.technicalSizeKwh)).toBe(5);
  });

  it("returns none when 3 and 4 kWh also stay below 250 cycles", () => {
    const none = deriveDcFullCycleTechnicalSize({
      batterySizes: [3, 4, 5, 30],
      averageBatteryDischargedKwh: { 3: 600, 4: 800, 5: 1000, 30: 6000 },
      averageDischargeLossBatteryToAcKwh: { 3: 0, 4: 0, 5: 0, 30: 0 },
    });
    expect(none.status).toBe("none");
    expect(none.technicalSizeKwh).toBe(0);
    expect(deriveRecommendedPlanningSize(none.technicalSizeKwh)).toBe(0);
    const energy = resolveReportedEnergyCapacity({
      sizingMethodology: "dc-full-cycles",
      recommendedTechnicalSize: none.technicalSizeKwh,
      recommendedPlanningSize: 0,
      batterySizes: [3, 4, 5, 30],
    });
    expect(energy.capacityKwh).toBe(0);
    expect(energy.role).toBe("none");
  });

  it("returns none when every investigated size stays below 250", () => {
    const none = deriveDcFullCycleTechnicalSize({
      batterySizes: [5, 6, 30],
      averageBatteryDischargedKwh: { 5: 1000, 6: 1200, 30: 7000 },
      averageDischargeLossBatteryToAcKwh: { 5: 0, 6: 0, 30: 0 },
    });
    expect(none.status).toBe("none");
    expect(none.technicalSizeKwh).toBe(0);
    expect(deriveRecommendedPlanningSize(none.technicalSizeKwh)).toBe(0);
  });

  it("returns incomplete instead of falling back to SoC withdrawal or the 50 kWh rule", () => {
    const incomplete = deriveDcFullCycleTechnicalSize({
      batterySizes: [5, 6],
      averageBatteryDischargedKwh: { 5: 2000, 6: 2000 },
      averageDischargeLossBatteryToAcKwh: { 5: 40 },
    });
    expect(incomplete.status).toBe("incomplete");
    expect(incomplete.technicalSizeKwh).toBe(0);
  });

  it("does not invent a substitute when the purchase size leaves the sweep", () => {
    const selected = deriveDcFullCycleTechnicalSize({
      batterySizes: [30],
      averageBatteryDischargedKwh: { 30: 7500 },
      averageDischargeLossBatteryToAcKwh: { 30: 0 },
    });
    expect(selected.technicalSizeKwh).toBe(30);
    const energy = resolveReportedEnergyCapacity({
      sizingMethodology: "dc-full-cycles",
      recommendedTechnicalSize: 30,
      recommendedPlanningSize: deriveRecommendedPlanningSize(30),
      batterySizes: [30],
    });
    expect(energy.capacityKwh).toBe(38);
    expect(energy.availableInSweep).toBe(false);
    expect(energy.role).toBe("initial-usable");
  });
});
