/**
 * C1 (owner-approved 2026-12-26): the technical Speichergrenze is determined
 * without backup reserve; the reserve R is added before the planning division
 * ⌈(C_tech + R) / 0.8⌉. Physical results stay those of the battery with R.
 * Synthetic PV, no network.
 */
import { describe, expect, it } from "vitest";
import { STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";
import {
  calculateSpeicherResult,
  type CalculateSpeicherResultOutput,
} from "./calculateSpeicherResult";
import { deriveSpeicherBusinessMetrics } from "./deriveSpeicherBusinessMetrics";
import {
  deriveDcFullCycleTechnicalSize,
  PLANNING_REMAINING_CAPACITY_FRACTION,
  SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
} from "./speicherRecommendation";

function syntheticPv(year: number): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < STEPS_PER_NON_LEAP_YEAR_15; i++) {
    const day = Math.floor(i / 96);
    const hour = (i % 96) / 4;
    const season = 0.55 + 0.45 * Math.cos(((day - 172) / 365) * 2 * Math.PI);
    const sun = hour > 6 && hour < 20 ? Math.sin(((hour - 6) / 14) * Math.PI) : 0;
    out[i] = 1.6 * season * sun * (1 + 0.03 * (year - 2018));
  }
  return out;
}

const SIZES = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const BASE = {
  annualConsumptionKWh: 4500,
  pvSystemKwP: 9,
  latitude: 48.14,
  longitude: 11.58,
  tiltDeg: 30,
  azimuthDeg: 180,
  years: [2018, 2019],
  batterySizes: SIZES,
  dynamisierungApplied: false,
  householdRobustness: "separate" as const,
  getPvForYear: (year: number) => syntheticPv(year),
};

function metricsOf(result: CalculateSpeicherResultOutput, reserveKwh: number) {
  return deriveSpeicherBusinessMetrics({
    verifiedResult: result.verifiedResult,
    speicherGrenz: result.speicherGrenz,
    annualConsumptionKwh: BASE.annualConsumptionKWh,
    heatPumpEnabled: false,
    heatPumpConsumptionKwh: undefined,
    backupReserveKwh: reserveKwh,
    totalKwPConfigured: BASE.pvSystemKwP,
    sizingMethodology: "dc-full-cycles",
  });
}

const cache = new Map<string, Promise<CalculateSpeicherResultOutput>>();
function run(reserveKwh: number, extra: Partial<typeof BASE> = {}) {
  const key = JSON.stringify({ reserveKwh, extra });
  let hit = cache.get(key);
  if (!hit) {
    hit = calculateSpeicherResult({ ...BASE, ...extra, backupReserveKwh: reserveKwh });
    cache.set(key, hit);
  }
  return hit;
}

describe("C1 reserve-additive sizing through calculateSpeicherResult", () => {
  it(
    "keeps the no-reserve payload free of a second sweep",
    async () => {
      const none = await run(0);
      expect(none.speicherGrenz).not.toHaveProperty("technicalSizingSweep");
      expect(none.verifiedResult).not.toHaveProperty("backupReserveKwh");
      expect(none.robustnessContinuation?.sizingRule).toBe(
        SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
      );
    },
    120_000,
  );

  for (const reserveKwh of [1.5, 2, 3]) {
    it(
      `R = ${reserveKwh} kWh: C250 without reserve, physics with reserve`,
      async () => {
        const none = await run(0);
        const withReserve = await run(reserveKwh);
        const sizing = withReserve.speicherGrenz.technicalSizingSweep;
        expect(sizing).toBeDefined();

        // The sizing sweep is exactly the reserve-free main sweep.
        expect(sizing).toStrictEqual({
          backupReserveKwh: 0,
          batterySizes: none.speicherGrenz.batterySizes,
          averageBatteryDischargedKwh: none.speicherGrenz.averageBatteryDischargedKwh,
          averageDischargeLossBatteryToAcKwh:
            none.speicherGrenz.averageDischargeLossBatteryToAcKwh,
        });

        const m0 = metricsOf(none, 0);
        const mR = metricsOf(withReserve, reserveKwh);
        expect(m0.sizingStatus).toBe("selected");
        // Technical limit independent of the reserve.
        expect(mR.recommendedTechnicalSize).toBe(m0.recommendedTechnicalSize);
        expect(mR.reserveTreatment).toBe("reserve-additive");
        expect(mR.recommendedPlanningSize).toBe(
          Math.ceil((m0.recommendedTechnicalSize + reserveKwh) / 0.8),
        );
        expect(mR.requiredRemainingCapacityKwh).toBe(
          m0.recommendedTechnicalSize + reserveKwh,
        );
        expect(
          PLANNING_REMAINING_CAPACITY_FRACTION * mR.recommendedPlanningSize - reserveKwh,
        ).toBeGreaterThanOrEqual(mR.recommendedTechnicalSize);
        expect(mR.remainingOperatingKwh).toBeCloseTo(
          PLANNING_REMAINING_CAPACITY_FRACTION * mR.recommendedPlanningSize - reserveKwh,
          12,
        );

        // Headline energies: the simulated battery with reserve at C_initial,
        // never the reserve-free figures.
        const c = mR.recommendedPlanningSize;
        expect(mR.energyKpiAvailable).toBe(true);
        expect(mR.physicalKpiLookupSize).toBe(c);
        expect(mR.eigenverbrauchMitSpeicher).toBe(withReserve.speicherGrenz.average[c]);
        expect(mR.eigenverbrauchMitSpeicher).not.toBe(none.speicherGrenz.average[c]);
        expect(mR.eigenverbrauchMitSpeicher!).toBeLessThan(none.speicherGrenz.average[c]);
        expect(mR.ledgerGridImportAvgKwh).toBe(
          withReserve.speicherGrenz.averageGridToHouseholdKwh[c],
        );
        expect(mR.ledgerGridExportAvgKwh).toBe(
          withReserve.speicherGrenz.averageGridExportKwh[c],
        );
        expect(mR.avgAuxiliaryConsumptionDisplayKwh).toBe(
          withReserve.speicherGrenz.averageAuxiliaryConsumptionKwh[c],
        );

        // Unchanged DC full-cycle definition on the battery with reserve:
        // (AC discharge + storage-to-AC loss) / total usable capacity.
        const withReserveCycles = deriveDcFullCycleTechnicalSize({
          batterySizes: withReserve.speicherGrenz.batterySizes,
          averageBatteryDischargedKwh: withReserve.speicherGrenz.averageBatteryDischargedKwh,
          averageDischargeLossBatteryToAcKwh:
            withReserve.speicherGrenz.averageDischargeLossBatteryToAcKwh,
        }).cyclesBySize[c];
        expect(withReserveCycles).toBeCloseTo(
          (withReserve.speicherGrenz.averageBatteryDischargedKwh[c] +
            withReserve.speicherGrenz.averageDischargeLossBatteryToAcKwh[c]) /
            c,
          12,
        );
        expect(withReserveCycles).toBeLessThan(250);

        // Energy balance of the battery with reserve, every simulated size.
        for (const size of SIZES) {
          expect(
            Math.abs(withReserve.speicherGrenz.averageEnergyBalanceErrorKwh[size]),
          ).toBeLessThan(1e-6);
          const sg = withReserve.speicherGrenz;
          // Household side: direct PV + battery + grid = household load.
          expect(
            sg.averageDirectPvToHouseholdKwh[size] +
              sg.averageBatteryToHouseholdKwh[size] +
              sg.averageGridToHouseholdKwh[size],
          ).toBeCloseTo(sg.averageLoadKwhAnnual, 6);
          // Auxiliary side: direct PV + battery + grid = auxiliary consumption.
          expect(
            sg.averageDirectPvToAuxiliaryKwh[size] +
              sg.averageBatteryToAuxiliaryKwh[size] +
              sg.averageGridToAuxiliaryKwh[size],
          ).toBeCloseTo(sg.averageAuxiliaryConsumptionKwh[size], 6);
        }

        // Day profiles belong to the battery with reserve at C_initial.
        expect(withReserve.dayProfiles.status).toBe("ready");
        if (withReserve.dayProfiles.status === "ready") {
          expect(withReserve.dayProfiles.technicalCapacityKwh).toBe(c);
          expect(withReserve.dayProfiles.backupReserveKwh).toBe(reserveKwh);
        }
      },
      120_000,
    );
  }

  it(
    "reserve ≥ capacity: the fully reserved battery adds no Eigenverbrauch",
    async () => {
      const withReserve = await run(3);
      const sg = withReserve.speicherGrenz;
      expect(sg.average[3]).toBeCloseTo(sg.averageSelfConsumptionWithoutStorageKwh, 0);
      expect(sg.average[3]).toBeLessThanOrEqual(
        sg.averageSelfConsumptionWithoutStorageKwh + 1e-9,
      );
      expect(sg.averageBatteryToHouseholdKwh[3]).toBeCloseTo(0, 6);
    },
    120_000,
  );

  it(
    "keeps the no-result semantics when no size reaches 250 cycles",
    async () => {
      const small = { annualConsumptionKWh: 400, batterySizes: [3, 4, 5] };
      const result = await run(2, small);
      const metrics = deriveSpeicherBusinessMetrics({
        verifiedResult: result.verifiedResult,
        speicherGrenz: result.speicherGrenz,
        annualConsumptionKwh: 400,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        backupReserveKwh: 2,
        totalKwPConfigured: BASE.pvSystemKwP,
        sizingMethodology: "dc-full-cycles",
      });
      expect(metrics.sizingStatus).toBe("none");
      expect(metrics.recommendedTechnicalSize).toBe(0);
      expect(metrics.recommendedPlanningSize).toBe(0);
      expect(metrics.requiredRemainingCapacityKwh).toBeNull();
      expect(metrics.energyKpiRole).toBe("none");
    },
    120_000,
  );

  it(
    "does not clamp an initial capacity outside the sweep",
    async () => {
      const narrow = { batterySizes: [3, 4, 5, 6, 7, 8] };
      const none = await run(0, narrow);
      const withReserve = await run(3, narrow);
      const m0 = deriveSpeicherBusinessMetrics({
        verifiedResult: none.verifiedResult,
        speicherGrenz: none.speicherGrenz,
        annualConsumptionKwh: BASE.annualConsumptionKWh,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        backupReserveKwh: 0,
        totalKwPConfigured: BASE.pvSystemKwP,
      });
      const mR = deriveSpeicherBusinessMetrics({
        verifiedResult: withReserve.verifiedResult,
        speicherGrenz: withReserve.speicherGrenz,
        annualConsumptionKwh: BASE.annualConsumptionKWh,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        backupReserveKwh: 3,
        totalKwPConfigured: BASE.pvSystemKwP,
      });
      expect(mR.recommendedTechnicalSize).toBe(m0.recommendedTechnicalSize);
      const expected = Math.ceil((m0.recommendedTechnicalSize + 3) / 0.8);
      expect(expected).toBeGreaterThan(8);
      expect(mR.recommendedPlanningSize).toBe(expected);
      expect(mR.energyKpiAvailable).toBe(false);
      expect(mR.physicalKpiLookupSize).toBe(-1);
      expect(mR.eigenverbrauchMitSpeicher).toBeUndefined();
      expect(mR.planningExceedsSimulatedRange).toBe(true);
      expect(withReserve.dayProfiles).toMatchObject({
        status: "unavailable",
        reason: "technical-capacity-not-in-simulation",
      });
    },
    120_000,
  );
});

describe("C1 without the reserve-free sizing sweep", () => {
  it(
    "yields no technical limit instead of sizing on the sweep with reserve",
    async () => {
      const withReserve = await run(2);
      const legacyShape = { ...withReserve.speicherGrenz };
      delete legacyShape.technicalSizingSweep;
      const metrics = deriveSpeicherBusinessMetrics({
        verifiedResult: withReserve.verifiedResult,
        speicherGrenz: legacyShape,
        annualConsumptionKwh: BASE.annualConsumptionKWh,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        backupReserveKwh: 2,
        totalKwPConfigured: BASE.pvSystemKwP,
      });
      expect(metrics.sizingStatus).toBe("incomplete");
      expect(metrics.recommendedTechnicalSize).toBe(0);
      expect(metrics.recommendedPlanningSize).toBe(0);
    },
    120_000,
  );
});
