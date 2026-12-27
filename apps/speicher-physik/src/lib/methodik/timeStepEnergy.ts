import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  STEPS_PER_NON_LEAP_YEAR_15,
  STEPS_PER_NON_LEAP_YEAR_HOURLY,
  TIME_STEP_HOURS_15,
} from "../../../../../packages/pv-core";

/**
 * Figures of `/methodik/physikalisches-speichermodell`, section 03.
 * All values come from the production constants; nothing is re-declared.
 */

export const TIME_STEP_ENERGY_POWER_MIN_KW = 0;
export const TIME_STEP_ENERGY_POWER_MAX_KW = 10;
export const TIME_STEP_ENERGY_POWER_STEP_KW = 0.5;
export const TIME_STEP_ENERGY_DEFAULT_POWER_KW = 4;
export const TIME_STEP_MINUTES = TIME_STEP_HOURS_15 * 60;

/** E = P̄ · Δt for one 15-minute step (kWh), P̄ constant over the step. */
export function energyOfTimeStepKwh(meanPowerKw: number): number {
  if (!Number.isFinite(meanPowerKw) || meanPowerKw < 0) {
    throw new Error("meanPowerKw must be a finite number ≥ 0");
  }
  return meanPowerKw * TIME_STEP_HOURS_15;
}

export function timeStepEnergyPowerOptionsKw(): number[] {
  const count =
    Math.round(
      (TIME_STEP_ENERGY_POWER_MAX_KW - TIME_STEP_ENERGY_POWER_MIN_KW) /
        TIME_STEP_ENERGY_POWER_STEP_KW
    ) + 1;
  return Array.from(
    { length: count },
    (_, i) => TIME_STEP_ENERGY_POWER_MIN_KW + i * TIME_STEP_ENERGY_POWER_STEP_KW
  );
}

/** Display number with German decimal comma (`1,5`, `0,625`). */
export function formatDeNumber(
  value: number,
  minFractionDigits: number,
  maxFractionDigits = minFractionDigits
): string {
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: minFractionDigits,
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

/** German decimal comma for KaTeX (`0{,}25`), no grouping, trailing zeros trimmed. */
export function texNumberDe(value: number, maxFractionDigits = 3): string {
  const text = Number(value.toFixed(maxFractionDigits)).toString();
  return text.replace(".", "{,}");
}

export type SimulationScope = {
  timeStepHours: number;
  hoursPerYear: number;
  stepsPerYear: number;
  weatherYears: number;
  firstWeatherYear: number;
  lastWeatherYear: number;
  stepsPerCapacity: number;
  capacityCount: number;
  referenceScenarios: number;
};

export function simulationScope(): SimulationScope {
  const weatherYears = DEFAULT_MULTI_YEAR_YEARS.length;
  return {
    timeStepHours: TIME_STEP_HOURS_15,
    hoursPerYear: STEPS_PER_NON_LEAP_YEAR_HOURLY,
    stepsPerYear: STEPS_PER_NON_LEAP_YEAR_15,
    weatherYears,
    firstWeatherYear: DEFAULT_MULTI_YEAR_YEARS[0],
    lastWeatherYear: DEFAULT_MULTI_YEAR_YEARS[weatherYears - 1],
    stepsPerCapacity: weatherYears * STEPS_PER_NON_LEAP_YEAR_15,
    capacityCount: DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH.length,
    referenceScenarios: 1,
  };
}
