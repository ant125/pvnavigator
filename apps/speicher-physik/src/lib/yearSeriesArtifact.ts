/**
 * Lossless gzip document for one representative weather year.
 *
 * The numbers are the `includeHourly` series already used to slice the
 * 20 June and 20 December profiles. This module does not simulate, does
 * not call PVGIS, and does not write a snapshot or a database row.
 *
 * Planned database path, not implemented here:
 * `private` is absent from the Data API schema list, so PostgREST cannot
 * read the table. The Next.js Node route keeps the user session and calls
 * one public function. That function is the only entry, runs with an empty
 * search_path, ignores any client-supplied user id, and continues only when
 * `public.calculations.user_id` equals `auth.uid()` for the requested
 * calculation. `anon` and `service_role` get no execute right. The table
 * itself is not granted to those roles.
 */

import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

import { STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";

export const YEAR_SERIES_FORMAT_VERSION =
  "speicher-grenze-year-series/v1" as const;

export const YEAR_SERIES_ENERGY_UNIT = "kWh" as const;

/** Usable-capacity fraction after the step, same convention as `socHourly`. */
export const YEAR_SERIES_SOC_UNIT = "fraction" as const;

/** Gunzip stops at this JSON size. 20 MiB. */
export const YEAR_SERIES_MAX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;

const STEPS = STEPS_PER_NON_LEAP_YEAR_15;
const DAYS = 365;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const SERIES_KEYS = [
  "householdKwh",
  "heatPumpKwh",
  "evKwh",
  "loadKwh",
  "pvKwh",
  "batteryChargeKwh",
  "batteryDischargeKwh",
  "soc",
  "gridImportKwh",
  "gridExportKwh",
] as const;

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
] as const;

type EnergyKey = (typeof ENERGY_KEYS)[number];

const TOP_LEVEL_KEYS = new Set<string>([
  "formatVersion",
  "energyUnit",
  "socUnit",
  "weatherYear",
  "weatherDatabase",
  "householdLoadPipeline",
  "batteryModelVersion",
  "technicalCapacityKwh",
  "timeStepHours",
  "steps",
  "heatPumpEnabled",
  "evEnabled",
  "socStartFraction",
  ...SERIES_KEYS,
  "pvBySurfaceKwh",
  "days",
  "months",
]);

export type YearSeriesEnergyTotals = Record<EnergyKey, number>;

export type YearSeriesDay = YearSeriesEnergyTotals & {
  month: number;
  day: number;
  socStartFraction: number;
  socEndFraction: number;
};

export type YearSeriesMonth = YearSeriesEnergyTotals & {
  month: number;
  socStartFraction: number;
  socEndFraction: number;
};

export type YearSeriesDocument = {
  formatVersion: typeof YEAR_SERIES_FORMAT_VERSION;
  energyUnit: typeof YEAR_SERIES_ENERGY_UNIT;
  socUnit: typeof YEAR_SERIES_SOC_UNIT;
  weatherYear: number;
  weatherDatabase: string;
  householdLoadPipeline: string;
  batteryModelVersion: string;
  technicalCapacityKwh: number;
  timeStepHours: 0.25;
  steps: typeof STEPS;
  heatPumpEnabled: boolean;
  evEnabled: boolean;
  /** Fraction before the first quarter-hour of the year. */
  socStartFraction: number;
  householdKwh: number[];
  heatPumpKwh: number[];
  evKwh: number[];
  loadKwh: number[];
  pvKwh: number[];
  /**
   * Present only when each roof's quarter-hour series was already in memory.
   * The hourly battery pass stores the summed roof.
   */
  pvBySurfaceKwh?: number[][];
  batteryChargeKwh: number[];
  batteryDischargeKwh: number[];
  soc: number[];
  gridImportKwh: number[];
  gridExportKwh: number[];
  days: YearSeriesDay[];
  months: YearSeriesMonth[];
};

export type YearSeriesSource = {
  weatherYear: number;
  weatherDatabase: string;
  householdLoadPipeline: string;
  batteryModelVersion: string;
  technicalCapacityKwh: number;
  timeStepHours: number;
  socStartFraction: number;
  householdKwh: readonly number[];
  /** `null` means the component was inactive, not an unknown series. */
  heatPumpKwh: readonly number[] | null;
  evKwh: readonly number[] | null;
  loadKwh: readonly number[];
  pvKwh: readonly number[];
  pvBySurfaceKwh?: readonly (readonly number[])[] | null;
  batteryChargeKwh: readonly number[];
  batteryDischargeKwh: readonly number[];
  soc: readonly number[];
  gridImportKwh: readonly number[];
  gridExportKwh: readonly number[];
};

export type EncodedYearSeries = {
  formatVersion: typeof YEAR_SERIES_FORMAT_VERSION;
  bytes: Buffer;
  sha256: string;
  jsonBytes: number;
  gzipBytes: number;
  stringifyMs: number;
  gzipMs: number;
};

export type DecodedYearSeries = {
  document: YearSeriesDocument;
  sha256: string;
  gunzipMs: number;
  parseMs: number;
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function requireToken(value: string, name: string): string {
  const token = value.trim();
  if (token.length === 0 || token.length > 80 || token.includes("@")) {
    throw new Error(`${name} is not a usable calculation token`);
  }
  return token;
}

function copySeries(values: readonly number[], name: string): number[] {
  if (values.length !== STEPS) {
    throw new Error(`${name} must contain ${STEPS} values`);
  }
  const out = new Array<number>(STEPS);
  for (let i = 0; i < STEPS; i++) {
    const value = values[i];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${name}[${i}] is not a finite number`);
    }
    out[i] = value;
  }
  return out;
}

function inactiveSeries(): number[] {
  return new Array<number>(STEPS).fill(0);
}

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

function addStep(
  totals: YearSeriesEnergyTotals,
  doc: Pick<YearSeriesDocument, EnergyKey>,
  index: number
) {
  totals.householdKwh += doc.householdKwh[index];
  totals.heatPumpKwh += doc.heatPumpKwh[index];
  totals.evKwh += doc.evKwh[index];
  totals.loadKwh += doc.loadKwh[index];
  totals.pvKwh += doc.pvKwh[index];
  totals.batteryChargeKwh += doc.batteryChargeKwh[index];
  totals.batteryDischargeKwh += doc.batteryDischargeKwh[index];
  totals.gridImportKwh += doc.gridImportKwh[index];
  totals.gridExportKwh += doc.gridExportKwh[index];
}

function buildAggregates(
  doc: Pick<
    YearSeriesDocument,
    | "householdKwh"
    | "heatPumpKwh"
    | "evKwh"
    | "loadKwh"
    | "pvKwh"
    | "batteryChargeKwh"
    | "batteryDischargeKwh"
    | "soc"
    | "gridImportKwh"
    | "gridExportKwh"
    | "socStartFraction"
  >
): { days: YearSeriesDay[]; months: YearSeriesMonth[] } {
  const days: YearSeriesDay[] = [];
  const months: YearSeriesMonth[] = [];
  let cursor = 0;
  let socStart = doc.socStartFraction;
  for (let month = 1; month <= 12; month++) {
    const length = MONTH_LENGTHS[month - 1];
    const monthStartSoc = socStart;
    const monthTotals = emptyTotals();
    for (let day = 1; day <= length; day++) {
      const end = cursor + 96;
      const totals = emptyTotals();
      for (let index = cursor; index < end; index++) {
        addStep(totals, doc, index);
        addStep(monthTotals, doc, index);
      }
      const socEnd = doc.soc[end - 1];
      days.push({
        month,
        day,
        ...totals,
        socStartFraction: socStart,
        socEndFraction: socEnd,
      });
      socStart = socEnd;
      cursor = end;
    }
    months.push({
      month,
      ...monthTotals,
      socStartFraction: monthStartSoc,
      socEndFraction: socStart,
    });
  }
  if (cursor !== STEPS || days.length !== DAYS || months.length !== 12) {
    throw new Error("Year aggregate grid did not cover 365 days");
  }
  return { days, months };
}

function totalsEqual(left: YearSeriesEnergyTotals, right: YearSeriesEnergyTotals): boolean {
  for (const key of ENERGY_KEYS) {
    if (left[key] !== right[key]) return false;
  }
  return true;
}

function assertAggregates(doc: YearSeriesDocument): void {
  const rebuilt = buildAggregates(doc);
  if (
    rebuilt.days.length !== doc.days.length ||
    rebuilt.months.length !== doc.months.length
  ) {
    throw new Error("Year aggregate length does not match the intervals");
  }
  for (let i = 0; i < rebuilt.days.length; i++) {
    const stored = doc.days[i];
    const fresh = rebuilt.days[i];
    if (
      stored.month !== fresh.month ||
      stored.day !== fresh.day ||
      stored.socStartFraction !== fresh.socStartFraction ||
      stored.socEndFraction !== fresh.socEndFraction ||
      !totalsEqual(stored, fresh)
    ) {
      throw new Error(`Day ${i + 1} does not match its quarter-hours`);
    }
  }
  for (let i = 0; i < rebuilt.months.length; i++) {
    const stored = doc.months[i];
    const fresh = rebuilt.months[i];
    if (
      stored.month !== fresh.month ||
      stored.socStartFraction !== fresh.socStartFraction ||
      stored.socEndFraction !== fresh.socEndFraction ||
      !totalsEqual(stored, fresh)
    ) {
      throw new Error(`Month ${i + 1} does not match its days`);
    }
  }
}

function assertInactive(values: readonly number[], name: string): void {
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== 0) {
      throw new Error(`${name}[${i}] must be 0 while the component is inactive`);
    }
  }
}

export function encodeYearSeries(source: YearSeriesSource): EncodedYearSeries {
  if (source.timeStepHours !== 0.25) {
    throw new Error("Year series only accepts the 15-minute simulation grid");
  }
  if (
    !Number.isInteger(source.weatherYear) ||
    source.weatherYear < 1900 ||
    source.weatherYear > 2100
  ) {
    throw new Error("weatherYear is not a calendar year");
  }
  if (
    !Number.isFinite(source.technicalCapacityKwh) ||
    source.technicalCapacityKwh <= 0
  ) {
    throw new Error("technicalCapacityKwh must be a positive finite number");
  }
  if (!Number.isFinite(source.socStartFraction)) {
    throw new Error("socStartFraction is not a finite number");
  }
  if (!source.householdKwh) {
    throw new Error("household series is missing");
  }

  const heatPumpEnabled = source.heatPumpKwh !== null;
  const evEnabled = source.evKwh !== null;
  const document: YearSeriesDocument = {
    formatVersion: YEAR_SERIES_FORMAT_VERSION,
    energyUnit: YEAR_SERIES_ENERGY_UNIT,
    socUnit: YEAR_SERIES_SOC_UNIT,
    weatherYear: source.weatherYear,
    weatherDatabase: requireToken(source.weatherDatabase, "weatherDatabase"),
    householdLoadPipeline: requireToken(
      source.householdLoadPipeline,
      "householdLoadPipeline"
    ),
    batteryModelVersion: requireToken(
      source.batteryModelVersion,
      "batteryModelVersion"
    ),
    technicalCapacityKwh: source.technicalCapacityKwh,
    timeStepHours: 0.25,
    steps: STEPS,
    heatPumpEnabled,
    evEnabled,
    socStartFraction: source.socStartFraction,
    householdKwh: copySeries(source.householdKwh, "householdKwh"),
    heatPumpKwh: heatPumpEnabled
      ? copySeries(source.heatPumpKwh!, "heatPumpKwh")
      : inactiveSeries(),
    evKwh: evEnabled ? copySeries(source.evKwh!, "evKwh") : inactiveSeries(),
    loadKwh: copySeries(source.loadKwh, "loadKwh"),
    pvKwh: copySeries(source.pvKwh, "pvKwh"),
    batteryChargeKwh: copySeries(source.batteryChargeKwh, "batteryChargeKwh"),
    batteryDischargeKwh: copySeries(
      source.batteryDischargeKwh,
      "batteryDischargeKwh"
    ),
    soc: copySeries(source.soc, "soc"),
    gridImportKwh: copySeries(source.gridImportKwh, "gridImportKwh"),
    gridExportKwh: copySeries(source.gridExportKwh, "gridExportKwh"),
    days: [],
    months: [],
  };

  if (source.pvBySurfaceKwh != null) {
    if (source.pvBySurfaceKwh.length === 0) {
      throw new Error("pvBySurfaceKwh must contain at least one roof");
    }
    document.pvBySurfaceKwh = source.pvBySurfaceKwh.map((surface, index) =>
      copySeries(surface, `pvBySurfaceKwh[${index}]`)
    );
  }

  if (!heatPumpEnabled) assertInactive(document.heatPumpKwh, "heatPumpKwh");
  if (!evEnabled) assertInactive(document.evKwh, "evKwh");

  const aggregates = buildAggregates(document);
  document.days = aggregates.days;
  document.months = aggregates.months;

  const stringifyStarted = performance.now();
  const json = JSON.stringify(document);
  const stringifyMs = performance.now() - stringifyStarted;
  const jsonBytes = Buffer.byteLength(json);
  const gzipStarted = performance.now();
  const bytes = gzipSync(json);
  const gzipMs = performance.now() - gzipStarted;

  return {
    formatVersion: YEAR_SERIES_FORMAT_VERSION,
    bytes,
    sha256: sha256(bytes),
    jsonBytes,
    gzipBytes: bytes.length,
    stringifyMs,
    gzipMs,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSeries(value: unknown, name: string): number[] {
  if (!Array.isArray(value)) {
    throw new Error(`${name} is missing`);
  }
  return copySeries(value, name);
}

function readTotals(value: unknown, name: string): YearSeriesEnergyTotals {
  if (!isRecord(value)) throw new Error(`${name} is missing`);
  const totals = emptyTotals();
  for (const key of ENERGY_KEYS) {
    const entry = value[key];
    if (typeof entry !== "number" || !Number.isFinite(entry)) {
      throw new Error(`${name}.${key} is not a finite number`);
    }
    totals[key] = entry;
  }
  return totals;
}

export type DecodeYearSeriesOptions = {
  /** Lower-case hex SHA-256 of the compressed bytes. Checked before gunzip. */
  expectedSha256?: string;
};

function uncompressedLimitReached(error: unknown): boolean {
  return (
    error instanceof RangeError &&
    (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE"
  );
}

export function decodeYearSeries(
  bytes: Uint8Array,
  options?: DecodeYearSeriesOptions,
): DecodedYearSeries {
  const compressed = Buffer.from(bytes);
  if (
    options?.expectedSha256 !== undefined &&
    sha256(compressed) !== options.expectedSha256.toLowerCase()
  ) {
    throw new Error("Year series checksum does not match");
  }
  const gunzipStarted = performance.now();
  let json: string;
  try {
    json = gunzipSync(compressed, {
      maxOutputLength: YEAR_SERIES_MAX_UNCOMPRESSED_BYTES,
    }).toString("utf8");
  } catch (error) {
    if (uncompressedLimitReached(error)) {
      throw new Error("Year series uncompressed payload exceeds 20 MB");
    }
    throw new Error("Year series gzip payload is not readable");
  }
  const gunzipMs = performance.now() - gunzipStarted;
  const parseStarted = performance.now();
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Year series JSON is not readable");
  }
  const parseMs = performance.now() - parseStarted;
  if (!isRecord(parsed)) throw new Error("Year series document is missing");
  for (const key of Object.keys(parsed)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new Error(`Year series contains an unexpected field (${key})`);
    }
  }
  if (parsed.formatVersion !== YEAR_SERIES_FORMAT_VERSION) {
    throw new Error("Year series format is not supported");
  }
  if (parsed.energyUnit !== YEAR_SERIES_ENERGY_UNIT) {
    throw new Error("Year series energy unit is not kWh");
  }
  if (parsed.socUnit !== YEAR_SERIES_SOC_UNIT) {
    throw new Error("Year series SOC unit is not a usable-capacity fraction");
  }
  if (parsed.steps !== STEPS || parsed.timeStepHours !== 0.25) {
    throw new Error("Year series grid is not 35040 quarter-hours");
  }
  if (typeof parsed.heatPumpEnabled !== "boolean" || typeof parsed.evEnabled !== "boolean") {
    throw new Error("Year series component flags are missing");
  }
  if (
    !Number.isInteger(parsed.weatherYear) ||
    !Number.isFinite(parsed.technicalCapacityKwh) ||
    (parsed.technicalCapacityKwh as number) <= 0 ||
    typeof parsed.socStartFraction !== "number" ||
    !Number.isFinite(parsed.socStartFraction)
  ) {
    throw new Error("Year series header is incomplete");
  }

  const document: YearSeriesDocument = {
    formatVersion: YEAR_SERIES_FORMAT_VERSION,
    energyUnit: YEAR_SERIES_ENERGY_UNIT,
    socUnit: YEAR_SERIES_SOC_UNIT,
    weatherYear: parsed.weatherYear as number,
    weatherDatabase: requireToken(
      typeof parsed.weatherDatabase === "string" ? parsed.weatherDatabase : "",
      "weatherDatabase"
    ),
    householdLoadPipeline: requireToken(
      typeof parsed.householdLoadPipeline === "string"
        ? parsed.householdLoadPipeline
        : "",
      "householdLoadPipeline"
    ),
    batteryModelVersion: requireToken(
      typeof parsed.batteryModelVersion === "string"
        ? parsed.batteryModelVersion
        : "",
      "batteryModelVersion"
    ),
    technicalCapacityKwh: parsed.technicalCapacityKwh as number,
    timeStepHours: 0.25,
    steps: STEPS,
    heatPumpEnabled: parsed.heatPumpEnabled,
    evEnabled: parsed.evEnabled,
    socStartFraction: parsed.socStartFraction,
    householdKwh: readSeries(parsed.householdKwh, "householdKwh"),
    heatPumpKwh: readSeries(parsed.heatPumpKwh, "heatPumpKwh"),
    evKwh: readSeries(parsed.evKwh, "evKwh"),
    loadKwh: readSeries(parsed.loadKwh, "loadKwh"),
    pvKwh: readSeries(parsed.pvKwh, "pvKwh"),
    batteryChargeKwh: readSeries(parsed.batteryChargeKwh, "batteryChargeKwh"),
    batteryDischargeKwh: readSeries(
      parsed.batteryDischargeKwh,
      "batteryDischargeKwh"
    ),
    soc: readSeries(parsed.soc, "soc"),
    gridImportKwh: readSeries(parsed.gridImportKwh, "gridImportKwh"),
    gridExportKwh: readSeries(parsed.gridExportKwh, "gridExportKwh"),
    days: [],
    months: [],
  };

  if (!document.heatPumpEnabled) {
    assertInactive(document.heatPumpKwh, "heatPumpKwh");
  }
  if (!document.evEnabled) assertInactive(document.evKwh, "evKwh");

  if (parsed.pvBySurfaceKwh !== undefined) {
    if (!Array.isArray(parsed.pvBySurfaceKwh) || parsed.pvBySurfaceKwh.length === 0) {
      throw new Error("pvBySurfaceKwh must contain at least one roof");
    }
    document.pvBySurfaceKwh = parsed.pvBySurfaceKwh.map((surface, index) =>
      readSeries(surface, `pvBySurfaceKwh[${index}]`)
    );
  }

  if (!Array.isArray(parsed.days) || !Array.isArray(parsed.months)) {
    throw new Error("Year series aggregates are missing");
  }
  document.days = parsed.days.map((day, index) => {
    const totals = readTotals(day, `days[${index}]`);
    if (!isRecord(day)) throw new Error(`days[${index}] is missing`);
    const month = day.month;
    const dayOfMonth = day.day;
    const socStartFraction = day.socStartFraction;
    const socEndFraction = day.socEndFraction;
    if (
      typeof month !== "number" ||
      typeof dayOfMonth !== "number" ||
      typeof socStartFraction !== "number" ||
      typeof socEndFraction !== "number" ||
      !Number.isFinite(socStartFraction) ||
      !Number.isFinite(socEndFraction)
    ) {
      throw new Error(`days[${index}] is incomplete`);
    }
    return { month, day: dayOfMonth, ...totals, socStartFraction, socEndFraction };
  });
  document.months = parsed.months.map((monthRow, index) => {
    const totals = readTotals(monthRow, `months[${index}]`);
    if (!isRecord(monthRow)) throw new Error(`months[${index}] is missing`);
    const month = monthRow.month;
    const socStartFraction = monthRow.socStartFraction;
    const socEndFraction = monthRow.socEndFraction;
    if (
      typeof month !== "number" ||
      typeof socStartFraction !== "number" ||
      typeof socEndFraction !== "number" ||
      !Number.isFinite(socStartFraction) ||
      !Number.isFinite(socEndFraction)
    ) {
      throw new Error(`months[${index}] is incomplete`);
    }
    return { month, ...totals, socStartFraction, socEndFraction };
  });

  assertAggregates(document);
  return {
    document,
    sha256: sha256(compressed),
    gunzipMs,
    parseMs,
  };
}
