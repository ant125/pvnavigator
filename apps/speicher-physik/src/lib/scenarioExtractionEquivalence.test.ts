/**
 * B4 extraction check: the shared package API (`prepareScenario` +
 * `runScenarioKernel`) must reproduce the SpeicherGrenze entry point exactly.
 * Compared with `toStrictEqual` (distinguishes -0/+0 and undefined keys).
 */
import { describe, expect, it } from "vitest";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import {
  prepareScenario,
  runScenarioKernel,
  type ScenarioStage,
} from "@energy-simulation/core";
import {
  STEPS_PER_NON_LEAP_YEAR_15,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "../../../../packages/pv-core";
import {
  calculateSpeicherResult,
  toSpeicherGrenzPayload,
  toTechnicalSizingSweep,
} from "./calculateSpeicherResult";
import { householdLoadPipelineFromOption } from "./householdLoadPipeline";
import { commuterEvInput } from "@/test/evFixtures";
import type { EvCalculationInput } from "@/load/resolveEvLoadComponent";

/** Seasonal bell-shaped PV, different per year so years are not identical. */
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

const afternoonWindow = evWindowBounded(evClock(18, 0), evClock(16, 0));

function afternoonEv(
  overrides: Parameters<typeof commuterEvInput>[0],
): EvCalculationInput {
  return commuterEvInput({
    homeWindow: { WD: afternoonWindow, SA: afternoonWindow, SU: afternoonWindow },
    workplace: { enabled: false },
    maxHomeChargePowerKw: 3.7,
    ...overrides,
  });
}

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

const CASES: Array<{ name: string; ev?: EvCalculationInput; marker: boolean }> = [
  { name: "no EV", marker: false },
  { name: "Standardladen", ev: afternoonEv({ chargingStrategy: "unmanaged" }), marker: false },
  {
    name: "EV-first PV-surplus",
    ev: afternoonEv({ chargingStrategy: "pv-surplus", reserveKwh: 10 }),
    marker: true,
  },
  {
    name: "storage-first PV-surplus",
    // Wallbox phase modes need the 11 kW fixture (3.7 kW is rejected by validation).
    ev: commuterEvInput({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }),
    marker: false,
  },
];

describe("B4 extraction: package API equals SpeicherGrenze entry point", () => {
  for (const testCase of CASES) {
    it(
      testCase.name,
      async () => {
        const viaApp = await calculateSpeicherResult({ ...BASE, ev: testCase.ev });

        const stages: ScenarioStage[] = [];
        const scenario = await prepareScenario({
          ...BASE,
          ev: testCase.ev,
          householdLoadPipeline: householdLoadPipelineFromOption(BASE.dynamisierungApplied),
          onStage: (stage) => {
            stages.push(stage);
          },
        });
        const kernel = await runScenarioKernel(scenario, {
          batterySizes: BASE.batterySizes,
          backupReserveKwh: BASE.backupReserveKwh,
        });

        // C1: with a reserve the app adds the reserve-free sizing sweep; the
        // main sweep (battery with reserve) is unchanged.
        const { technicalSizingSweep, ...mainSweep } = viaApp.speicherGrenz;
        expect(toSpeicherGrenzPayload(kernel)).toStrictEqual(mainSweep);
        const sizingKernel = await runScenarioKernel(scenario, {
          batterySizes: BASE.batterySizes,
          backupReserveKwh: 0,
          retainStorageFirst: false,
        });
        expect(technicalSizingSweep).toStrictEqual(toTechnicalSizingSweep(sizingKernel));
        expect(stages).toEqual(testCase.ev ? ["pv", "load", "ev"] : ["pv", "load"]);

        // Zero-storage baseline marker: EV-first PV-surplus only, same value
        // on the kernel and on the app result.
        expect(kernel.zeroStorageBaselineVersion).toBe(
          testCase.marker ? ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY : undefined,
        );
        expect(viaApp.zeroStorageBaselineVersion).toBe(kernel.zeroStorageBaselineVersion);
      },
      120_000,
    );
  }
});
