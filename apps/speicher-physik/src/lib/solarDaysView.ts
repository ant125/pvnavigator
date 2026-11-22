import { nonLeapCivilHourIndex } from "../../../../packages/pvgis-adapter";

import {
  SOLAR_DAYS_SUN_HOUR_NOTE,
  type SolarDaysDocument,
  type SolarDayRecord,
} from "./solarDaysArtifact";

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export type SolarDayHour = {
  hour: number;
  globalKwhM2: number | null;
  beamKwhM2: number | null;
  diffuseKwhM2: number | null;
  reflectedKwhM2: number | null;
  sunElevationDeg: number | null;
  temperatureC: number | null;
};

export type SolarDayView = {
  view: "day";
  weatherYear: number;
  date: string;
  month: number;
  day: number;
  globalKwhM2: number | null;
  beamKwhM2: number | null;
  diffuseKwhM2: number | null;
  reflectedKwhM2: number | null;
  directFractionPercent: number | null;
  daylightMeanTemperatureC: number | null;
  maxSunElevationDeg: number | null;
  /** Local hours with sun elevation above 0°. Not measured sunshine duration. */
  sunElevationHours: number;
  sunHourNote: typeof SOLAR_DAYS_SUN_HOUR_NOTE;
  /** Null when PVGIS did not send the reconstruction flag. */
  reconstructedHours: number | null;
  unobservedIrradianceHours: number;
  hours?: SolarDayHour[];
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function findDay(
  document: SolarDaysDocument,
  month: number,
  day: number,
): SolarDayRecord {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("Invalid month");
  }
  const length = MONTH_LENGTHS[month - 1];
  if (!Number.isInteger(day) || day < 1 || day > length) {
    throw new Error("Invalid day");
  }
  const record = document.days.find(
    (entry) => entry.month === month && entry.day === day,
  );
  if (!record) throw new Error("Invalid day");
  return record;
}

/**
 * One civil day from an already decoded solar year.
 * Hourly values are the 24 Europe/Berlin hours of that day only.
 */
export function buildSolarDayView(
  document: SolarDaysDocument,
  month: number,
  day: number,
  options?: { includeHours?: boolean },
): SolarDayView {
  const record = findDay(document, month, day);
  const view: SolarDayView = {
    view: "day",
    weatherYear: document.weatherYear,
    date: `${document.weatherYear}-${pad(month)}-${pad(day)}`,
    month,
    day,
    globalKwhM2: record.globalKwhM2,
    beamKwhM2: record.beamKwhM2,
    diffuseKwhM2: record.diffuseKwhM2,
    reflectedKwhM2: record.reflectedKwhM2,
    directFractionPercent: record.directFractionPercent,
    daylightMeanTemperatureC: record.daylightMeanTemperatureC,
    maxSunElevationDeg: record.maxSunElevationDeg,
    sunElevationHours: record.sunElevationHours,
    sunHourNote: SOLAR_DAYS_SUN_HOUR_NOTE,
    reconstructedHours: record.reconstructedHours,
    unobservedIrradianceHours: record.unobservedIrradianceHours,
  };
  if (!options?.includeHours) return view;

  const start = nonLeapCivilHourIndex(month, day, 0);
  const hours: SolarDayHour[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const index = start + hour;
    hours.push({
      hour,
      globalKwhM2: document.hourly.globalKwhM2[index] ?? null,
      beamKwhM2: document.hourly.beamKwhM2[index] ?? null,
      diffuseKwhM2: document.hourly.diffuseKwhM2[index] ?? null,
      reflectedKwhM2: document.hourly.reflectedKwhM2[index] ?? null,
      sunElevationDeg: document.hourly.sunElevationDeg[index] ?? null,
      temperatureC: document.hourly.temperatureC[index] ?? null,
    });
  }
  return { ...view, hours };
}
