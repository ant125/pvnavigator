/**
 * Deterministic SpeicherGrenze golden-master fixtures (B3).
 *
 * Covers every EV mode: none, Standardladen (unmanaged), legacy EV-first
 * PV-Überschussladen (`pv-surplus` without `phaseMode`, corrected 0 kWh
 * baseline with a nonzero correction), and storage-first PV-Überschussladen
 * with `phaseMode` automatic, single and three. Heat pump Luft/Wasser and
 * Wasser/Wasser, dynamised and undynamised H25, 1–3 roofs, backup reserve,
 * and one inline robustness run (27 WPuQ households + Wasser/Wasser cohort).
 *
 * The coordinates are public city reference points (München), as in the
 * existing integration tests. PV comes from the deterministic PVGIS stub
 * in `@/test/speicherGoldenMaster`, never from the network.
 */
import { evClock, evWindowBounded } from "@ev-profile/loader";
import { commuterEvInput } from "@/test/evFixtures";
import type { CalculateSpeicherResultInput } from "../calculateSpeicherResult";

export type GoldenCase = {
  name: string;
  input: Omit<CalculateSpeicherResultInput, "onProgress" | "getPvForYear">;
  /** true when the case must show a nonzero EV-first baseline correction. */
  expectEvFirstCorrection?: boolean;
};

const LOCATION = { latitude: 48.14, longitude: 11.58 } as const;

/** At home during the day, departure 16:00 every day, 3.7 kW, reserve 10 kWh. */
function afternoonDepartureEv(
  overrides: Parameters<typeof commuterEvInput>[0] = {},
) {
  const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
  return commuterEvInput({
    homeWindow: { WD: window, SA: window, SU: window },
    workplace: { enabled: false },
    maxHomeChargePowerKw: 3.7,
    ...overrides,
  });
}

export const GOLDEN_CASES = {
  noEvDynamized: {
    name: "no-ev-dynamized-2roofs",
    input: {
      ...LOCATION,
      annualConsumptionKWh: 4500,
      pvSystemKwP: 10,
      tiltDeg: 35,
      azimuthDeg: 180,
      pvSurfaces: [
        { systemSizeKwP: 6, tiltDeg: 35, azimuthDeg: 180 },
        { systemSizeKwP: 4, tiltDeg: 25, azimuthDeg: 270 },
      ],
      ev: { enabled: false },
      householdRobustness: "separate",
    },
  },
  unmanagedEvLuftWasser: {
    name: "unmanaged-ev-luftwasser",
    input: {
      ...LOCATION,
      annualConsumptionKWh: 4000,
      pvSystemKwP: 9,
      tiltDeg: 30,
      azimuthDeg: 180,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3500,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_only",
      ev: commuterEvInput(),
      householdRobustness: "separate",
    },
  },
  evFirstSurplus: {
    name: "ev-first-surplus-3roofs-undynamized",
    expectEvFirstCorrection: true,
    input: {
      ...LOCATION,
      annualConsumptionKWh: 4000,
      pvSystemKwP: 10,
      tiltDeg: 30,
      azimuthDeg: 180,
      pvSurfaces: [
        { systemSizeKwP: 4, tiltDeg: 30, azimuthDeg: 180 },
        { systemSizeKwP: 3, tiltDeg: 30, azimuthDeg: 90 },
        { systemSizeKwP: 3, tiltDeg: 30, azimuthDeg: 270 },
      ],
      backupReserveKwh: 1.5,
      dynamisierungApplied: false,
      ev: afternoonDepartureEv({ chargingStrategy: "pv-surplus", reserveKwh: 10 }),
      householdRobustness: "separate",
    },
  },
  storageFirstAutomaticWasserWasser: {
    name: "storage-first-automatic-wasserwasser",
    input: {
      ...LOCATION,
      annualConsumptionKWh: 5000,
      pvSystemKwP: 12,
      tiltDeg: 30,
      azimuthDeg: 180,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 4500,
      heatPumpTechnology: "wasserwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuterEvInput({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }),
      householdRobustness: "separate",
    },
  },
  storageFirstSingle: {
    name: "storage-first-single-2years",
    input: {
      ...LOCATION,
      annualConsumptionKWh: 4000,
      pvSystemKwP: 8,
      tiltDeg: 30,
      azimuthDeg: 180,
      years: [2013, 2019],
      ev: afternoonDepartureEv({ chargingStrategy: "pv-surplus", phaseMode: "single" }),
      householdRobustness: "separate",
    },
  },
  storageFirstThree: {
    name: "storage-first-three-2years",
    input: {
      ...LOCATION,
      annualConsumptionKWh: 4000,
      pvSystemKwP: 14,
      tiltDeg: 30,
      azimuthDeg: 180,
      years: [2006, 2020],
      ev: commuterEvInput({ chargingStrategy: "pv-surplus", phaseMode: "three" }),
      householdRobustness: "separate",
    },
  },
  /**
   * Weekday commuter (away 07:00–18:00, so the stationary battery cycles
   * and the technical size lies in the sweep: day profiles are pinned on
   * the EV-first path). Saturday 10:00–16:00 still puts some grid top-up
   * into daylight.
   */
  robustnessInline: {
    name: "robustness-inline-ev-first-wasserwasser-2years",
    input: {
      ...LOCATION,
      annualConsumptionKWh: 4000,
      pvSystemKwP: 10,
      tiltDeg: 30,
      azimuthDeg: 180,
      years: [2010, 2019],
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 4000,
      heatPumpTechnology: "wasserwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuterEvInput({
        chargingStrategy: "pv-surplus",
        reserveKwh: 10,
        maxHomeChargePowerKw: 3.7,
        workplace: { enabled: false },
      }),
      householdRobustness: "included",
    },
  },
} satisfies Record<string, GoldenCase>;
