/**
 * B7 benchmark scenarios. Production defaults: dynamised H25, PVGIS via the
 * shared scenario preparation (no injected PV), 28 nominal capacities ×
 * 15 operating years × 15 weather years.
 *
 * Location is a generic reference point (Munich city centre), not a customer.
 */
import { evClock, evWindowBounded } from "@ev-profile/loader";
import type { PrepareScenarioInput } from "../../packages/energy-simulation/src/index";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  type EvCalculationInput,
} from "../../packages/energy-simulation/src/index";

type EnabledEv = Extract<EvCalculationInput, { enabled: true }>;

function commuter(overrides: Partial<EnabledEv>): EnabledEv {
  return {
    enabled: true,
    annualKm: 15000,
    consumptionKwhPer100Km: 18,
    usableBatteryCapacityKwh: 60,
    typicalDailyKm: { WD: 40, SA: 20, SU: 10 },
    maxHomeChargePowerKw: 11,
    homeWindow: {
      WD: evWindowBounded(evClock(18, 0), evClock(7, 0)),
      SA: evWindowBounded(evClock(10, 0), evClock(16, 0)),
      SU: evWindowBounded(evClock(10, 0), evClock(20, 0)),
    },
    workplace: { enabled: true, kwhPerMonth: 80, chargingDaysPerMonth: 8 },
    ...overrides,
  };
}

/** Home most of the day: EV-first has PV to take (non-zero baseline correction). */
const homeOfficeWindow = evWindowBounded(evClock(18, 0), evClock(16, 0));

const LOCATION = { latitude: 48.1374, longitude: 11.5755 };

/** Single roof = roof A of the multi-roof layout (same PVGIS request). */
const SINGLE_ROOF = { pvSystemKwP: 6, tiltDeg: 35, azimuthDeg: 180 };
const THREE_ROOFS = [
  { systemSizeKwP: 6, tiltDeg: 35, azimuthDeg: 180 },
  { systemSizeKwP: 3, tiltDeg: 35, azimuthDeg: 90 },
  { systemSizeKwP: 3, tiltDeg: 35, azimuthDeg: 270 },
];

const BASE: Omit<PrepareScenarioInput, "householdLoadPipeline"> = {
  ...LOCATION,
  ...SINGLE_ROOF,
  annualConsumptionKWh: 4500,
};

export type BenchmarkScenario = {
  name: string;
  input: Omit<PrepareScenarioInput, "householdLoadPipeline" | "pvgisRoofFetchConcurrency">;
  backupReserveKwh: number;
};

export const SCENARIOS: BenchmarkScenario[] = [
  { name: "no-ev", input: BASE, backupReserveKwh: 0 },
  {
    name: "heat-pump",
    input: {
      ...BASE,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3500,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_and_dhw",
    },
    backupReserveKwh: 0,
  },
  {
    name: "standardladen",
    input: { ...BASE, ev: commuter({ chargingStrategy: "unmanaged" }) },
    backupReserveKwh: 0,
  },
  {
    name: "ev-first",
    input: {
      ...BASE,
      ev: commuter({
        chargingStrategy: "pv-surplus",
        reserveKwh: 10,
        maxHomeChargePowerKw: 3.7,
        homeWindow: { WD: homeOfficeWindow, SA: homeOfficeWindow, SU: homeOfficeWindow },
        workplace: { enabled: false },
      }),
    },
    backupReserveKwh: 0,
  },
  {
    name: "storage-first",
    input: { ...BASE, ev: commuter({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }) },
    backupReserveKwh: 0,
  },
  {
    name: "multi-roof",
    input: { ...BASE, pvSystemKwP: 12, pvSurfaces: THREE_ROOFS },
    backupReserveKwh: 0,
  },
  {
    name: "combined",
    input: {
      ...BASE,
      annualConsumptionKWh: 5000,
      pvSystemKwP: 12,
      pvSurfaces: THREE_ROOFS,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 4000,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: commuter({ chargingStrategy: "pv-surplus", phaseMode: "automatic" }),
    },
    backupReserveKwh: 1,
  },
];

export const HOUSEHOLD_LOAD_PIPELINE = HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1;

export function scenarioByName(name: string): BenchmarkScenario {
  const found = SCENARIOS.find((s) => s.name === name);
  if (!found) throw new Error(`Unknown scenario ${name}`);
  return found;
}
