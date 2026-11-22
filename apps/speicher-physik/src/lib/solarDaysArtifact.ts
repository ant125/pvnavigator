/**
 * Lossless gzip document for horizontal solar conditions of one weather year.
 *
 * Format `speicher-grenze-solar-days/v1`. Independent of
 * `speicher-grenze-year-series/v1`. No address, no coordinates, no PV power.
 * Nothing in this module writes a database row.
 */

import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

import { nonLeapCivilHourIndex } from "../../../../packages/pvgis-adapter";

export const SOLAR_DAYS_FORMAT_VERSION = "speicher-grenze-solar-days/v1" as const;

export const SOLAR_DAYS_TIME_BASIS = "Europe/Berlin" as const;

export const SOLAR_DAYS_SUN_HOUR_DEFINITION = "H_sun-above-zero-local-hour" as const;

/** Local hours with sun elevation above 0°. This is not measured sunshine duration. */
export const SOLAR_DAYS_SUN_HOUR_NOTE =
  "Anzahl lokaler Stunden mit Sonnenhöhe über 0°. Keine gemessene Sonnenscheindauer." as const;

export const SOLAR_DAYS_MAX_UNCOMPRESSED_BYTES = 2 * 1024 * 1024;

export const SOLAR_DAYS_MAX_GZIP_BYTES = 1024 * 1024;

const HOURS = 8760;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const TOP_LEVEL_KEYS = new Set([
  "formatVersion",
  "weatherYear",
  "radiationDatabase",
  "temperatureDatabase",
  "timeBasis",
  "timeStepHours",
  "hours",
  "radiationPlane",
  "pvCalculation",
  "sunHourDefinition",
  "sunHourNote",
  "optionalFields",
  "hourly",
  "days",
  "months",
]);

const HOURLY_KEYS = [
  "globalKwhM2",
  "beamKwhM2",
  "diffuseKwhM2",
  "reflectedKwhM2",
  "sunElevationDeg",
  "temperatureC",
] as const;

const DAY_KEYS = [
  "month",
  "day",
  "globalKwhM2",
  "beamKwhM2",
  "diffuseKwhM2",
  "reflectedKwhM2",
  "directFractionPercent",
  "daylightMeanTemperatureC",
  "maxSunElevationDeg",
  "sunElevationHours",
  "reconstructedHours",
  "unobservedIrradianceHours",
] as const;

const FORBIDDEN_KEYS = new Set([
  "address",
  "street",
  "city",
  "postalCode",
  "email",
  "name",
  "latitude",
  "longitude",
  "lat",
  "lon",
  "pvKwh",
  "P",
]);

export type SolarHourInput = {
  globalKwhM2: number | null;
  beamKwhM2: number | null;
  diffuseKwhM2: number | null;
  reflectedKwhM2: number | null;
  sunElevationDeg: number | null;
  temperatureC: number | null;
  windSpeedMs: number | null;
  reconstructed: boolean | null;
};

export type SolarDayRecord = {
  month: number;
  day: number;
  globalKwhM2: number | null;
  beamKwhM2: number | null;
  diffuseKwhM2: number | null;
  reflectedKwhM2: number | null;
  /** Beam divided by global, in percent. Null when global is missing or zero. */
  directFractionPercent: number | null;
  daylightMeanTemperatureC: number | null;
  maxSunElevationDeg: number | null;
  /** Local hours with H_sun > 0. Not measured sunshine duration. */
  sunElevationHours: number;
  reconstructedHours: number | null;
  unobservedIrradianceHours: number;
};

export type SolarMonthRecord = SolarDayRecord;

export type SolarDaysDocument = {
  formatVersion: typeof SOLAR_DAYS_FORMAT_VERSION;
  weatherYear: number;
  radiationDatabase: string;
  temperatureDatabase: string;
  timeBasis: typeof SOLAR_DAYS_TIME_BASIS;
  timeStepHours: 1;
  hours: typeof HOURS;
  radiationPlane: "horizontal";
  pvCalculation: false;
  sunHourDefinition: typeof SOLAR_DAYS_SUN_HOUR_DEFINITION;
  sunHourNote: typeof SOLAR_DAYS_SUN_HOUR_NOTE;
  optionalFields: {
    windSpeed: boolean;
    reconstructedFlag: boolean;
  };
  hourly: {
    globalKwhM2: (number | null)[];
    beamKwhM2: (number | null)[];
    diffuseKwhM2: (number | null)[];
    reflectedKwhM2: (number | null)[];
    sunElevationDeg: (number | null)[];
    temperatureC: (number | null)[];
    windSpeedMs?: (number | null)[];
    reconstructed?: (boolean | null)[];
  };
  days: SolarDayRecord[];
  months: SolarMonthRecord[];
};

export type EncodedSolarDays = {
  formatVersion: typeof SOLAR_DAYS_FORMAT_VERSION;
  bytes: Buffer;
  sha256: string;
  jsonBytes: number;
  gzipBytes: number;
};

export type SolarDaysSource = {
  weatherYear: number;
  radiationDatabase: string;
  temperatureDatabase: string;
  windPresent: boolean;
  reconstructedPresent: boolean;
  hours: readonly SolarHourInput[];
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertNoForbiddenKey(value: Record<string, unknown>, where: string): void {
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`${where} contains ${key}`);
    }
  }
}

function requireToken(value: string, name: string): string {
  const token = value.trim();
  if (token.length === 0 || token.length > 80) {
    throw new Error(`${name} is missing`);
  }
  return token;
}

function close(actual: number, expected: number): boolean {
  return (
    Math.abs(actual - expected) <=
    1e-6 + 1e-9 * Math.max(Math.abs(actual), Math.abs(expected))
  );
}

function directFraction(beam: number | null, global: number | null): number | null {
  if (beam === null || global === null || global === 0) return null;
  return (beam / global) * 100;
}

function assertHour(hour: SolarHourInput, index: number): void {
  const parts = [
    hour.globalKwhM2,
    hour.beamKwhM2,
    hour.diffuseKwhM2,
    hour.reflectedKwhM2,
  ];
  const missing = parts.filter((part) => part === null).length;
  if (missing !== 0 && missing !== 4) {
    throw new Error(`Hour ${index} mixes measured irradiance with a missing component`);
  }
  if (missing === 4) return;
  const [global, beam, diffuse, reflected] = parts as number[];
  for (const value of [global, beam, diffuse, reflected]) {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`Hour ${index} has an invalid irradiance`);
    }
  }
  if (!close(global, beam + diffuse + reflected)) {
    throw new Error(`Hour ${index} does not conserve global = beam + diffuse + reflected`);
  }
  if (
    hour.sunElevationDeg !== null &&
    (!Number.isFinite(hour.sunElevationDeg) ||
      hour.sunElevationDeg < -1 ||
      hour.sunElevationDeg > 90)
  ) {
    throw new Error(`Hour ${index} has an invalid sun elevation`);
  }
  if (
    hour.temperatureC !== null &&
    (!Number.isFinite(hour.temperatureC) ||
      hour.temperatureC < -80 ||
      hour.temperatureC > 60)
  ) {
    throw new Error(`Hour ${index} has an invalid temperature`);
  }
}

function aggregateHours(
  hours: readonly SolarHourInput[],
  month: number,
  day: number | null,
  reconstructedPresent: boolean,
): SolarDayRecord {
  const start = day === null ? null : nonLeapCivilHourIndex(month, day, 0);
  const count = day === null ? MONTH_LENGTHS[month - 1] * 24 : 24;
  const offset = start ?? monthStart(month);
  let beam = 0;
  let diffuse = 0;
  let reflected = 0;
  let observed = 0;
  let unobserved = 0;
  let sunHours = 0;
  let tempSum = 0;
  let tempN = 0;
  let maxElevation: number | null = null;
  let reconstructed = 0;
  for (let hour = 0; hour < count; hour++) {
    const sample = hours[offset + hour];
    if (!sample || sample.globalKwhM2 === null) {
      unobserved += 1;
    } else {
      observed += 1;
      beam += sample.beamKwhM2 ?? 0;
      diffuse += sample.diffuseKwhM2 ?? 0;
      reflected += sample.reflectedKwhM2 ?? 0;
    }
    if (sample?.sunElevationDeg !== null && sample?.sunElevationDeg !== undefined) {
      if (maxElevation === null || sample.sunElevationDeg > maxElevation) {
        maxElevation = sample.sunElevationDeg;
      }
      if (sample.sunElevationDeg > 0) {
        sunHours += 1;
        if (sample.temperatureC !== null) {
          tempSum += sample.temperatureC;
          tempN += 1;
        }
      }
    }
    if (sample?.reconstructed === true) reconstructed += 1;
  }
  const global = observed === 0 ? null : beam + diffuse + reflected;
  return {
    month,
    day: day ?? 0,
    globalKwhM2: global,
    beamKwhM2: observed === 0 ? null : beam,
    diffuseKwhM2: observed === 0 ? null : diffuse,
    reflectedKwhM2: observed === 0 ? null : reflected,
    directFractionPercent: directFraction(observed === 0 ? null : beam, global),
    daylightMeanTemperatureC: tempN === 0 ? null : tempSum / tempN,
    maxSunElevationDeg: maxElevation,
    sunElevationHours: sunHours,
    reconstructedHours: reconstructedPresent ? reconstructed : null,
    unobservedIrradianceHours: unobserved,
  };
}

function monthStart(month: number): number {
  return nonLeapCivilHourIndex(month, 1, 0);
}

export function buildSolarDaysDocument(source: SolarDaysSource): SolarDaysDocument {
  if (!Number.isInteger(source.weatherYear) || source.weatherYear < 1900) {
    throw new Error("weatherYear is not a calendar year");
  }
  if (source.hours.length !== HOURS) {
    throw new Error(`Horizontal solar series must contain ${HOURS} local hours`);
  }
  source.hours.forEach(assertHour);

  const days: SolarDayRecord[] = [];
  for (let month = 1; month <= 12; month++) {
    for (let day = 1; day <= MONTH_LENGTHS[month - 1]; day++) {
      const record = aggregateHours(
        source.hours,
        month,
        day,
        source.reconstructedPresent,
      );
      days.push(record);
    }
  }
  if (days.length !== 365) {
    throw new Error("Horizontal solar series must contain 365 days");
  }

  const months: SolarMonthRecord[] = [];
  for (let month = 1; month <= 12; month++) {
    const record = aggregateHours(
      source.hours,
      month,
      null,
      source.reconstructedPresent,
    );
    const monthDays = days.filter((day) => day.month === month);
    const dayGlobal = monthDays.reduce((sum, day) => sum + (day.globalKwhM2 ?? 0), 0);
    if (record.globalKwhM2 !== null && !close(record.globalKwhM2, dayGlobal)) {
      throw new Error(`Month ${month} does not match its days`);
    }
    months.push(record);
  }

  const hourly: SolarDaysDocument["hourly"] = {
    globalKwhM2: source.hours.map((hour) => hour.globalKwhM2),
    beamKwhM2: source.hours.map((hour) => hour.beamKwhM2),
    diffuseKwhM2: source.hours.map((hour) => hour.diffuseKwhM2),
    reflectedKwhM2: source.hours.map((hour) => hour.reflectedKwhM2),
    sunElevationDeg: source.hours.map((hour) => hour.sunElevationDeg),
    temperatureC: source.hours.map((hour) => hour.temperatureC),
  };
  if (source.windPresent) {
    hourly.windSpeedMs = source.hours.map((hour) => hour.windSpeedMs);
  }
  if (source.reconstructedPresent) {
    hourly.reconstructed = source.hours.map((hour) => hour.reconstructed);
  }

  return {
    formatVersion: SOLAR_DAYS_FORMAT_VERSION,
    weatherYear: source.weatherYear,
    radiationDatabase: requireToken(source.radiationDatabase, "radiationDatabase"),
    temperatureDatabase: requireToken(
      source.temperatureDatabase,
      "temperatureDatabase",
    ),
    timeBasis: SOLAR_DAYS_TIME_BASIS,
    timeStepHours: 1,
    hours: HOURS,
    radiationPlane: "horizontal",
    pvCalculation: false,
    sunHourDefinition: SOLAR_DAYS_SUN_HOUR_DEFINITION,
    sunHourNote: SOLAR_DAYS_SUN_HOUR_NOTE,
    optionalFields: {
      windSpeed: source.windPresent,
      reconstructedFlag: source.reconstructedPresent,
    },
    hourly,
    days,
    months,
  };
}

export function encodeSolarDays(source: SolarDaysSource): EncodedSolarDays {
  const document = buildSolarDaysDocument(source);
  const json = JSON.stringify(document);
  const jsonBytes = Buffer.byteLength(json);
  if (jsonBytes > SOLAR_DAYS_MAX_UNCOMPRESSED_BYTES) {
    throw new Error("Horizontal solar document exceeds 2 MB");
  }
  const bytes = gzipSync(json);
  if (bytes.length > SOLAR_DAYS_MAX_GZIP_BYTES) {
    throw new Error("Horizontal solar gzip exceeds 1 MB");
  }
  return {
    formatVersion: SOLAR_DAYS_FORMAT_VERSION,
    bytes,
    sha256: sha256(bytes),
    jsonBytes,
    gzipBytes: bytes.length,
  };
}

function readNullableNumbers(value: unknown, name: string): (number | null)[] {
  if (!Array.isArray(value) || value.length !== HOURS) {
    throw new Error(`${name} must contain ${HOURS} values`);
  }
  return value.map((entry, index) => {
    if (entry === null) return null;
    if (typeof entry !== "number" || !Number.isFinite(entry)) {
      throw new Error(`${name}[${index}] is not a measured number`);
    }
    return entry;
  });
}

function readNullableBooleans(value: unknown, name: string): (boolean | null)[] {
  if (!Array.isArray(value) || value.length !== HOURS) {
    throw new Error(`${name} must contain ${HOURS} values`);
  }
  return value.map((entry, index) => {
    if (entry === null) return null;
    if (typeof entry !== "boolean") {
      throw new Error(`${name}[${index}] is not a flag`);
    }
    return entry;
  });
}

function readAggregate(value: unknown, name: string): SolarDayRecord {
  if (!isRecord(value)) throw new Error(`${name} is missing`);
  assertNoForbiddenKey(value, name);
  for (const key of Object.keys(value)) {
    if (!DAY_KEYS.includes(key as (typeof DAY_KEYS)[number])) {
      throw new Error(`${name} contains ${key}`);
    }
  }
  const month = value.month;
  const day = value.day;
  if (typeof month !== "number" || typeof day !== "number") {
    throw new Error(`${name} has no calendar date`);
  }
  const numeric = (key: string): number | null => {
    const entry = value[key];
    if (entry === null) return null;
    if (typeof entry !== "number" || !Number.isFinite(entry)) {
      throw new Error(`${name}.${key} is not a measured number`);
    }
    return entry;
  };
  const sunElevationHours = value.sunElevationHours;
  const unobserved = value.unobservedIrradianceHours;
  if (
    typeof sunElevationHours !== "number" ||
    !Number.isInteger(sunElevationHours) ||
    sunElevationHours < 0
  ) {
    throw new Error(`${name}.sunElevationHours is invalid`);
  }
  if (
    typeof unobserved !== "number" ||
    !Number.isInteger(unobserved) ||
    unobserved < 0
  ) {
    throw new Error(`${name}.unobservedIrradianceHours is invalid`);
  }
  const reconstructed = value.reconstructedHours;
  if (
    reconstructed !== null &&
    (typeof reconstructed !== "number" ||
      !Number.isInteger(reconstructed) ||
      reconstructed < 0)
  ) {
    throw new Error(`${name}.reconstructedHours is invalid`);
  }
  const record: SolarDayRecord = {
    month,
    day,
    globalKwhM2: numeric("globalKwhM2"),
    beamKwhM2: numeric("beamKwhM2"),
    diffuseKwhM2: numeric("diffuseKwhM2"),
    reflectedKwhM2: numeric("reflectedKwhM2"),
    directFractionPercent: numeric("directFractionPercent"),
    daylightMeanTemperatureC: numeric("daylightMeanTemperatureC"),
    maxSunElevationDeg: numeric("maxSunElevationDeg"),
    sunElevationHours,
    reconstructedHours: reconstructed,
    unobservedIrradianceHours: unobserved,
  };
  const fraction = directFraction(record.beamKwhM2, record.globalKwhM2);
  if (fraction === null) {
    if (record.directFractionPercent !== null) {
      throw new Error(`${name} states a direct fraction without a positive global value`);
    }
  } else if (
    record.directFractionPercent === null ||
    !close(record.directFractionPercent, fraction)
  ) {
    throw new Error(`${name} direct fraction does not match beam / global`);
  }
  if (
    record.globalKwhM2 !== null &&
    !close(
      record.globalKwhM2,
      (record.beamKwhM2 ?? 0) +
        (record.diffuseKwhM2 ?? 0) +
        (record.reflectedKwhM2 ?? 0),
    )
  ) {
    throw new Error(`${name} does not conserve global irradiance`);
  }
  return record;
}

export function decodeSolarDays(
  bytes: Uint8Array,
  options?: { expectedSha256?: string },
): SolarDaysDocument {
  const compressed = Buffer.from(bytes);
  if (compressed.length > SOLAR_DAYS_MAX_GZIP_BYTES) {
    throw new Error("Horizontal solar gzip exceeds 1 MB");
  }
  if (
    options?.expectedSha256 !== undefined &&
    sha256(compressed) !== options.expectedSha256.toLowerCase()
  ) {
    throw new Error("Horizontal solar checksum does not match");
  }
  let json: string;
  try {
    json = gunzipSync(compressed, {
      maxOutputLength: SOLAR_DAYS_MAX_UNCOMPRESSED_BYTES,
    }).toString("utf8");
  } catch (error) {
    if (
      error instanceof RangeError &&
      (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE"
    ) {
      throw new Error("Horizontal solar document exceeds 2 MB");
    }
    throw new Error("Horizontal solar gzip payload is not readable");
  }
  const parsed: unknown = JSON.parse(json);
  if (!isRecord(parsed)) throw new Error("Horizontal solar document is not an object");
  assertNoForbiddenKey(parsed, "Horizontal solar document");
  for (const key of Object.keys(parsed)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new Error(`Horizontal solar document contains ${key}`);
    }
  }
  if (parsed.formatVersion !== SOLAR_DAYS_FORMAT_VERSION) {
    throw new Error("Horizontal solar format is not supported");
  }
  if (parsed.timeBasis !== SOLAR_DAYS_TIME_BASIS || parsed.timeStepHours !== 1) {
    throw new Error("Horizontal solar time base is not Europe/Berlin hourly");
  }
  if (parsed.hours !== HOURS || parsed.radiationPlane !== "horizontal") {
    throw new Error("Horizontal solar document is not a horizontal hourly year");
  }
  if (parsed.pvCalculation !== false) {
    throw new Error("Horizontal solar document must not carry a PV calculation");
  }
  if (
    parsed.sunHourDefinition !== SOLAR_DAYS_SUN_HOUR_DEFINITION ||
    parsed.sunHourNote !== SOLAR_DAYS_SUN_HOUR_NOTE
  ) {
    throw new Error("Horizontal solar sun-hour definition is missing");
  }
  if (
    typeof parsed.weatherYear !== "number" ||
    !Number.isInteger(parsed.weatherYear)
  ) {
    throw new Error("weatherYear is not a calendar year");
  }
  if (
    typeof parsed.radiationDatabase !== "string" ||
    typeof parsed.temperatureDatabase !== "string"
  ) {
    throw new Error("Horizontal solar sources are missing");
  }
  if (!isRecord(parsed.optionalFields) || !isRecord(parsed.hourly)) {
    throw new Error("Horizontal solar hourly series is missing");
  }
  const wind = parsed.optionalFields.windSpeed === true;
  const reconstructed = parsed.optionalFields.reconstructedFlag === true;
  const hourly = parsed.hourly;
  assertNoForbiddenKey(hourly, "hourly");
  const expectedHourly = new Set<string>(HOURLY_KEYS);
  if (wind) expectedHourly.add("windSpeedMs");
  if (reconstructed) expectedHourly.add("reconstructed");
  for (const key of Object.keys(hourly)) {
    if (!expectedHourly.has(key)) throw new Error(`hourly contains ${key}`);
  }
  for (const key of expectedHourly) {
    if (!Object.prototype.hasOwnProperty.call(hourly, key)) {
      throw new Error(`hourly is missing ${key}`);
    }
  }

  const series = HOURLY_KEYS.map((key) => readNullableNumbers(hourly[key], key));
  const windSeries = wind
    ? readNullableNumbers(hourly.windSpeedMs, "windSpeedMs")
    : null;
  const reconstructedSeries = reconstructed
    ? readNullableBooleans(hourly.reconstructed, "reconstructed")
    : null;
  const hours: SolarHourInput[] = series[0].map((_, index) => ({
    globalKwhM2: series[0][index],
    beamKwhM2: series[1][index],
    diffuseKwhM2: series[2][index],
    reflectedKwhM2: series[3][index],
    sunElevationDeg: series[4][index],
    temperatureC: series[5][index],
    windSpeedMs: windSeries ? windSeries[index] : null,
    reconstructed: reconstructedSeries ? reconstructedSeries[index] : null,
  }));
  hours.forEach(assertHour);

  if (!Array.isArray(parsed.days) || parsed.days.length !== 365) {
    throw new Error("Horizontal solar document must contain 365 days");
  }
  if (!Array.isArray(parsed.months) || parsed.months.length !== 12) {
    throw new Error("Horizontal solar document must contain 12 months");
  }
  const days = parsed.days.map((day, index) => readAggregate(day, `days[${index}]`));
  const months = parsed.months.map((month, index) =>
    readAggregate(month, `months[${index}]`),
  );

  let cursor = 0;
  for (let month = 1; month <= 12; month++) {
    for (let day = 1; day <= MONTH_LENGTHS[month - 1]; day++) {
      const record = days[cursor];
      if (record.month !== month || record.day !== day) {
        throw new Error("Horizontal solar days are not the non-leap calendar");
      }
      const rebuilt = aggregateHours(hours, month, day, reconstructed);
      assertSameAggregate(record, rebuilt, `days[${cursor}]`);
      cursor += 1;
    }
    const rebuiltMonth = aggregateHours(hours, month, null, reconstructed);
    const storedMonth = months[month - 1];
    if (storedMonth.month !== month || storedMonth.day !== 0) {
      throw new Error(`months[${month}] is not a month aggregate`);
    }
    assertSameAggregate(storedMonth, rebuiltMonth, `months[${month}]`);
  }

  return {
    formatVersion: SOLAR_DAYS_FORMAT_VERSION,
    weatherYear: parsed.weatherYear,
    radiationDatabase: parsed.radiationDatabase,
    temperatureDatabase: parsed.temperatureDatabase,
    timeBasis: SOLAR_DAYS_TIME_BASIS,
    timeStepHours: 1,
    hours: HOURS,
    radiationPlane: "horizontal",
    pvCalculation: false,
    sunHourDefinition: SOLAR_DAYS_SUN_HOUR_DEFINITION,
    sunHourNote: SOLAR_DAYS_SUN_HOUR_NOTE,
    optionalFields: { windSpeed: wind, reconstructedFlag: reconstructed },
    hourly: {
      globalKwhM2: series[0],
      beamKwhM2: series[1],
      diffuseKwhM2: series[2],
      reflectedKwhM2: series[3],
      sunElevationDeg: series[4],
      temperatureC: series[5],
      ...(windSeries ? { windSpeedMs: windSeries } : {}),
      ...(reconstructedSeries ? { reconstructed: reconstructedSeries } : {}),
    },
    days,
    months,
  };
}

function assertSameAggregate(
  stored: SolarDayRecord,
  rebuilt: SolarDayRecord,
  name: string,
): void {
  const numeric: (keyof SolarDayRecord)[] = [
    "globalKwhM2",
    "beamKwhM2",
    "diffuseKwhM2",
    "reflectedKwhM2",
    "directFractionPercent",
    "daylightMeanTemperatureC",
    "maxSunElevationDeg",
  ];
  for (const key of numeric) {
    const left = stored[key];
    const right = rebuilt[key];
    if (left === null || right === null) {
      if (left !== right) throw new Error(`${name}.${key} does not match the hourly series`);
      continue;
    }
    if (typeof left !== "number" || typeof right !== "number" || !close(left, right)) {
      throw new Error(`${name}.${key} does not match the hourly series`);
    }
  }
  if (
    stored.sunElevationHours !== rebuilt.sunElevationHours ||
    stored.reconstructedHours !== rebuilt.reconstructedHours ||
    stored.unobservedIrradianceHours !== rebuilt.unobservedIrradianceHours
  ) {
    throw new Error(`${name} counts do not match the hourly series`);
  }
}
