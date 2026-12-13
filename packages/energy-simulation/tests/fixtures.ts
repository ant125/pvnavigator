import { evClock, evWindowBounded } from "@ev-profile/loader";
import { STEPS_PER_NON_LEAP_YEAR_15 } from "@pv-core/calculations";
import {
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  type EvCalculationInput,
  type PrepareScenarioInput,
} from "../src/index";

export type EnabledEv = Extract<EvCalculationInput, { enabled: true }>;

/** Home 18:00–16:00 every day, no workplace charging. */
export function ev(overrides: Partial<EnabledEv> = {}): EnabledEv {
  const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
  return {
    enabled: true,
    annualKm: 15000,
    consumptionKwhPer100Km: 18,
    usableBatteryCapacityKwh: 60,
    typicalDailyKm: { WD: 40, SA: 20, SU: 10 },
    maxHomeChargePowerKw: 11,
    homeWindow: { WD: window, SA: window, SU: window },
    workplace: { enabled: false },
    ...overrides,
  };
}

export const EV_MODES: Record<string, EvCalculationInput | undefined> = {
  none: undefined,
  standardladen: ev({ chargingStrategy: "unmanaged" }),
  "ev-first": ev({ chargingStrategy: "pv-surplus", reserveKwh: 10, maxHomeChargePowerKw: 3.7 }),
  "storage-first": ev({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }),
};

/** Seasonal bell-shaped PV (kWh per 15 min), slightly different per year. */
export function seasonalPv(year: number): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < STEPS_PER_NON_LEAP_YEAR_15; i++) {
    const day = Math.floor(i / 96);
    const hour = (i % 96) / 4;
    const season = 0.55 + 0.45 * Math.cos(((day - 172) / 365) * 2 * Math.PI);
    const sun = hour > 6 && hour < 20 ? Math.sin(((hour - 6) / 14) * Math.PI) : 0;
    out[i] = 1.6 * season * sun * (1 + 0.03 * ((year % 7) - 3));
  }
  return out;
}

export function scenarioInput(
  overrides: Partial<PrepareScenarioInput> = {},
): PrepareScenarioInput {
  return {
    annualConsumptionKWh: 4500,
    pvSystemKwP: 9,
    latitude: 48.14,
    longitude: 11.58,
    tiltDeg: 30,
    azimuthDeg: 180,
    heatPumpEnabled: true,
    heatPumpConsumptionKWh: 2500,
    heatPumpTechnology: "luftwasser",
    heatPumpDhwService: "space_heat_and_dhw",
    years: [2018, 2019],
    getPvForYear: (year) => seasonalPv(year),
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
    ...overrides,
  };
}

/** Let the event loop turn (vitest RPC keep-alive in long CPU-bound tests). */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
