/**
 * B6: the operating-year simulator at SoH 100 % reproduces the corrected
 * SpeicherGrenze flows of the production entry point, and the v1 source
 * reuse policy pins the app's current result schema.
 */
import { describe, expect, it } from "vitest";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import {
  SOURCE_REUSE_POLICY_V1,
  USABLE_CAPACITY_CONSTANT_100_VERIFICATION,
  prepareScenario,
  simulateOperatingYears,
} from "@energy-simulation/core";
import { STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { householdLoadPipelineFromOption } from "./householdLoadPipeline";
import { SPEICHER_GRENZE_RESULT_SCHEMA_VERSION } from "./persistCompletedCalculation";
import { commuterEvInput } from "@/test/evFixtures";
import type { EvCalculationInput } from "@/load/resolveEvLoadComponent";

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

const window = evWindowBounded(evClock(18, 0), evClock(16, 0));

const BASE = {
  annualConsumptionKWh: 4500,
  pvSystemKwP: 9,
  latitude: 48.14,
  longitude: 11.58,
  tiltDeg: 30,
  azimuthDeg: 180,
  heatPumpEnabled: true,
  heatPumpConsumptionKWh: 2500,
  heatPumpTechnology: "luftwasser" as const,
  heatPumpDhwService: "space_heat_and_dhw" as const,
  years: [2018, 2019],
  batterySizes: [3, 5, 6, 10],
  backupReserveKwh: 1,
  dynamisierungApplied: false,
  getPvForYear: (year: number) => syntheticPv(year),
};

const CASES: Array<{ name: string; ev?: EvCalculationInput }> = [
  { name: "no EV" },
  {
    name: "EV-first PV-surplus (zero-storage-baseline/v3)",
    ev: commuterEvInput({
      chargingStrategy: "pv-surplus",
      reserveKwh: 10,
      maxHomeChargePowerKw: 3.7,
      homeWindow: { WD: window, SA: window, SU: window },
      workplace: { enabled: false },
    }),
  },
  {
    name: "storage-first PV-surplus",
    ev: commuterEvInput({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }),
  },
];

describe("B6 operating years at SoH 100 % equal SpeicherGrenze", () => {
  for (const testCase of CASES) {
    it(
      testCase.name,
      async () => {
        const speicherGrenze = (await calculateSpeicherResult({ ...BASE, ev: testCase.ev }))
          .speicherGrenz;
        const scenario = await prepareScenario({
          ...BASE,
          ev: testCase.ev,
          householdLoadPipeline: householdLoadPipelineFromOption(BASE.dynamisierungApplied),
        });
        const result = await simulateOperatingYears(scenario, {
          nominalCapacitiesKwh: BASE.batterySizes,
          operatingYears: [1],
          capacityCurve: USABLE_CAPACITY_CONSTANT_100_VERIFICATION,
          backupReserveKwh: BASE.backupReserveKwh,
        });

        for (const row of result.results) {
          const c = row.nominalCapacityKwh;
          expect(row.mean.gridToHouseholdKwh).toBe(speicherGrenze.averageGridToHouseholdKwh[c]);
          expect(row.mean.gridToAuxiliaryKwh).toBe(speicherGrenze.averageGridToAuxiliaryKwh[c]);
          expect(row.mean.gridExportKwh).toBe(speicherGrenze.averageGridExportKwh[c]);
        }
        const baselines = result.baseline.weatherYears;
        const meanSelfConsumption =
          baselines.reduce((s, b) => s + b.selfConsumptionKwh, 0) / baselines.length;
        expect(meanSelfConsumption).toBe(speicherGrenze.averageSelfConsumptionWithoutStorageKwh);
        // Both products also use the same load for the case without storage.
        const meanLoad = baselines.reduce((s, b) => s + b.loadKwh, 0) / baselines.length;
        expect(meanLoad).toBe(
          speicherGrenze.averageLoadWithoutStorageKwhAnnual ?? speicherGrenze.averageLoadKwhAnnual,
        );
      },
      120_000,
    );
  }
});

describe("source reuse policy v1", () => {
  it("pins the app's current SpeicherGrenze result schema", () => {
    expect(SOURCE_REUSE_POLICY_V1.resultSchemaVersion).toBe(SPEICHER_GRENZE_RESULT_SCHEMA_VERSION);
  });
});
