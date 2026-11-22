import {
  STEPS_PER_DAY_15,
  nonLeapQuarterHourDayStart,
} from "../../../../packages/pv-core";

import type { YearSeriesDocument, YearSeriesEnergyTotals } from "./yearSeriesArtifact";

const ENERGY_KEYS = [
  "householdKwh",
  "heatPumpKwh",
  "evKwh",
  "loadKwh",
  "pvKwh",
  "batteryChargeKwh",
  "batteryDischargeKwh",
  "gridImportKwh",
  "gridExportKwh",
] as const satisfies readonly (keyof YearSeriesEnergyTotals)[];

export type YearSeriesDayInterval = {
  index: number;
  yearIndex: number;
  start: string;
  pvKwh: number;
  loadKwh: number;
  householdLoadKwh: number;
  heatPumpLoadKwh: number;
  evLoadKwh: number;
  batteryChargeKwh: number;
  batteryDischargeKwh: number;
  soc: number;
  gridImportKwh: number;
  gridExportKwh: number;
};

function emptyTotals(): YearSeriesEnergyTotals {
  return {
    householdKwh: 0,
    heatPumpKwh: 0,
    evKwh: 0,
    loadKwh: 0,
    pvKwh: 0,
    batteryChargeKwh: 0,
    batteryDischargeKwh: 0,
    gridImportKwh: 0,
    gridExportKwh: 0,
  };
}

function addTotals(
  target: YearSeriesEnergyTotals,
  source: YearSeriesEnergyTotals,
): void {
  for (const key of ENERGY_KEYS) target[key] += source[key];
}

function clockLabel(indexInDay: number): string {
  const minutes = indexInDay * 15;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Year totals and the twelve month rows. No quarter-hour arrays.
 */
export function buildYearSeriesSummary(document: YearSeriesDocument) {
  const year = emptyTotals();
  for (const month of document.months) addTotals(year, month);
  return {
    view: "summary" as const,
    formatVersion: document.formatVersion,
    weatherYear: document.weatherYear,
    weatherDatabase: document.weatherDatabase,
    householdLoadPipeline: document.householdLoadPipeline,
    batteryModelVersion: document.batteryModelVersion,
    technicalCapacityKwh: document.technicalCapacityKwh,
    timeStepHours: document.timeStepHours,
    energyUnit: document.energyUnit,
    socUnit: document.socUnit,
    steps: document.steps,
    dayCount: document.days.length,
    monthCount: document.months.length,
    heatPumpEnabled: document.heatPumpEnabled,
    evEnabled: document.evEnabled,
    year,
    months: document.months,
  };
}

/**
 * One civil day, 96 quarter-hours, from the decoded year.
 */
export function buildYearSeriesDay(
  document: YearSeriesDocument,
  month: number,
  day: number,
) {
  const yearIndexStart = nonLeapQuarterHourDayStart(month, day);
  const aggregate = document.days.find(
    (entry) => entry.month === month && entry.day === day,
  );
  if (!aggregate) {
    throw new Error("Year series day is missing");
  }
  const intervals: YearSeriesDayInterval[] = [];
  for (let index = 0; index < STEPS_PER_DAY_15; index++) {
    const yearIndex = yearIndexStart + index;
    intervals.push({
      index,
      yearIndex,
      start: clockLabel(index),
      pvKwh: document.pvKwh[yearIndex],
      loadKwh: document.loadKwh[yearIndex],
      householdLoadKwh: document.householdKwh[yearIndex],
      heatPumpLoadKwh: document.heatPumpKwh[yearIndex],
      evLoadKwh: document.evKwh[yearIndex],
      batteryChargeKwh: document.batteryChargeKwh[yearIndex],
      batteryDischargeKwh: document.batteryDischargeKwh[yearIndex],
      soc: document.soc[yearIndex],
      gridImportKwh: document.gridImportKwh[yearIndex],
      gridExportKwh: document.gridExportKwh[yearIndex],
    });
  }
  return {
    view: "day" as const,
    weatherYear: document.weatherYear,
    weatherDatabase: document.weatherDatabase,
    technicalCapacityKwh: document.technicalCapacityKwh,
    energyUnit: document.energyUnit,
    socUnit: document.socUnit,
    month,
    day,
    date: `${document.weatherYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    yearIndexStart,
    socStartFraction: aggregate.socStartFraction,
    socEndFraction: aggregate.socEndFraction,
    intervals,
  };
}
