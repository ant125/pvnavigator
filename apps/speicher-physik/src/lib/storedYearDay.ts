import type { TechnicalDaySlice } from "@/lib/technicalDayProfiles";
import {
  isAbortError,
  isCalculationId,
  observeFetch,
  yearSeriesSummaryUrl,
} from "@/lib/yearEnergyAnalysis";

import {
  formatStoredDayLabel,
  isStoredDay,
} from "./yearDayCalendar";

export type StoredYearContext = {
  weatherYear: number;
  weatherDatabase: string;
  technicalCapacityKwh: number;
  heatPumpEnabled: boolean;
  evEnabled: boolean;
};

export type StoredYearInterval = {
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

export type StoredYearDay = {
  weatherYear: number;
  weatherDatabase: string;
  technicalCapacityKwh: number;
  month: number;
  day: number;
  date: string;
  yearIndexStart: number;
  socStartFraction: number;
  socEndFraction: number;
  intervals: StoredYearInterval[];
};

export type StoredYearDayTotals = {
  pvKwh: number;
  loadKwh: number;
  householdKwh: number;
  heatPumpKwh: number;
  evKwh: number;
  batteryChargeKwh: number;
  batteryDischargeKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
};

const INTERVAL_COUNT = 96;

export function storedYearDayUrl(
  calculationId: string,
  month: number,
  day: number,
): string {
  return `/api/calculations/${calculationId}/year-series?view=day&month=${month}&day=${day}`;
}

export function storedDayCacheKey(month: number, day: number): string {
  return `${month}-${day}`;
}

export function parseStoredYearContext(value: unknown): StoredYearContext | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (body.status !== "ready" || body.view !== "summary") return null;
  if (body.energyUnit !== "kWh") return null;
  if (!Number.isInteger(body.weatherYear)) return null;
  if (typeof body.weatherDatabase !== "string" || body.weatherDatabase.length === 0) {
    return null;
  }
  if (
    typeof body.technicalCapacityKwh !== "number" ||
    !Number.isFinite(body.technicalCapacityKwh) ||
    body.technicalCapacityKwh <= 0
  ) {
    return null;
  }
  if (typeof body.heatPumpEnabled !== "boolean") return null;
  if (typeof body.evEnabled !== "boolean") return null;
  return {
    weatherYear: body.weatherYear as number,
    weatherDatabase: body.weatherDatabase,
    technicalCapacityKwh: body.technicalCapacityKwh,
    heatPumpEnabled: body.heatPumpEnabled,
    evEnabled: body.evEnabled,
  };
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function readInterval(value: unknown, index: number, yearIndexStart: number): StoredYearInterval | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (row.index !== index) return null;
  if (row.yearIndex !== yearIndexStart + index) return null;
  if (typeof row.start !== "string" || row.start.length === 0) return null;
  const fields = [
    "pvKwh",
    "loadKwh",
    "householdLoadKwh",
    "heatPumpLoadKwh",
    "evLoadKwh",
    "batteryChargeKwh",
    "batteryDischargeKwh",
    "soc",
    "gridImportKwh",
    "gridExportKwh",
  ] as const;
  for (const field of fields) {
    if (!finiteNumber(row[field])) return null;
  }
  return {
    index,
    yearIndex: row.yearIndex as number,
    start: row.start,
    pvKwh: row.pvKwh as number,
    loadKwh: row.loadKwh as number,
    householdLoadKwh: row.householdLoadKwh as number,
    heatPumpLoadKwh: row.heatPumpLoadKwh as number,
    evLoadKwh: row.evLoadKwh as number,
    batteryChargeKwh: row.batteryChargeKwh as number,
    batteryDischargeKwh: row.batteryDischargeKwh as number,
    soc: row.soc as number,
    gridImportKwh: row.gridImportKwh as number,
    gridExportKwh: row.gridExportKwh as number,
  };
}

export function parseStoredYearDay(
  value: unknown,
  expected: { weatherYear: number; month: number; day: number },
): StoredYearDay | null {
  if (!isStoredDay(expected.month, expected.day)) return null;
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (body.status !== "ready" || body.view !== "day") return null;
  if (body.energyUnit !== "kWh" || body.socUnit !== "fraction") return null;
  if (body.weatherYear !== expected.weatherYear) return null;
  if (body.month !== expected.month || body.day !== expected.day) return null;
  if (typeof body.weatherDatabase !== "string" || body.weatherDatabase.length === 0) {
    return null;
  }
  if (
    typeof body.technicalCapacityKwh !== "number" ||
    !Number.isFinite(body.technicalCapacityKwh) ||
    body.technicalCapacityKwh <= 0
  ) {
    return null;
  }
  if (!Number.isInteger(body.yearIndexStart)) return null;
  if (!finiteNumber(body.socStartFraction) || !finiteNumber(body.socEndFraction)) {
    return null;
  }
  const date = `${expected.weatherYear}-${String(expected.month).padStart(2, "0")}-${String(expected.day).padStart(2, "0")}`;
  if (body.date !== date) return null;
  if (!Array.isArray(body.intervals) || body.intervals.length !== INTERVAL_COUNT) {
    return null;
  }
  const intervals: StoredYearInterval[] = [];
  for (let index = 0; index < INTERVAL_COUNT; index++) {
    const interval = readInterval(
      body.intervals[index],
      index,
      body.yearIndexStart as number,
    );
    if (!interval) return null;
    intervals.push(interval);
  }
  return {
    weatherYear: expected.weatherYear,
    weatherDatabase: body.weatherDatabase,
    technicalCapacityKwh: body.technicalCapacityKwh,
    month: expected.month,
    day: expected.day,
    date,
    yearIndexStart: body.yearIndexStart as number,
    socStartFraction: body.socStartFraction as number,
    socEndFraction: body.socEndFraction as number,
    intervals,
  };
}

export function storedDayTotals(day: StoredYearDay): StoredYearDayTotals {
  const totals: StoredYearDayTotals = {
    pvKwh: 0,
    loadKwh: 0,
    householdKwh: 0,
    heatPumpKwh: 0,
    evKwh: 0,
    batteryChargeKwh: 0,
    batteryDischargeKwh: 0,
    gridImportKwh: 0,
    gridExportKwh: 0,
  };
  for (const interval of day.intervals) {
    totals.pvKwh += interval.pvKwh;
    totals.loadKwh += interval.loadKwh;
    totals.householdKwh += interval.householdLoadKwh;
    totals.heatPumpKwh += interval.heatPumpLoadKwh;
    totals.evKwh += interval.evLoadKwh;
    totals.batteryChargeKwh += interval.batteryChargeKwh;
    totals.batteryDischargeKwh += interval.batteryDischargeKwh;
    totals.gridImportKwh += interval.gridImportKwh;
    totals.gridExportKwh += interval.gridExportKwh;
  }
  return totals;
}

export function storedDaySlice(day: StoredYearDay): TechnicalDaySlice {
  return {
    label: formatStoredDayLabel(day.month, day.day),
    month: day.month,
    day: day.day,
    date: day.date,
    yearIndexStart: day.yearIndexStart,
    socStartKwh: day.socStartFraction * day.technicalCapacityKwh,
    intervals: day.intervals.map((interval) => ({
      index: interval.index,
      yearIndex: interval.yearIndex,
      start: interval.start,
      pvKwh: interval.pvKwh,
      loadKwh: interval.loadKwh,
      householdLoadKwh: interval.householdLoadKwh,
      heatPumpLoadKwh: interval.heatPumpLoadKwh,
      evLoadKwh: interval.evLoadKwh,
      batteryChargeKwh: interval.batteryChargeKwh,
      batteryDischargeKwh: interval.batteryDischargeKwh,
      soc: interval.soc,
      gridImportKwh: interval.gridImportKwh,
      gridExportKwh: interval.gridExportKwh,
    })),
  };
}

export type StoredYearContextResult =
  | { status: "legacy" }
  | { status: "error" }
  | { status: "aborted" }
  | { status: "ready"; context: StoredYearContext };

export type StoredYearDayResult =
  | { status: "error" }
  | { status: "aborted" }
  | { status: "ready"; day: StoredYearDay };

async function readJson(response: Response, signal?: AbortSignal): Promise<unknown> {
  if (signal?.aborted) return null;
  return observeFetch(response.json());
}

export async function requestStoredYearContext(
  calculationId: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredYearContextResult> {
  if (!isCalculationId(calculationId)) return { status: "legacy" };
  try {
    const response = await observeFetch(
      fetchImpl(yearSeriesSummaryUrl(calculationId), {
        signal,
        headers: { Accept: "application/json" },
      }),
    );
    if (signal?.aborted) return { status: "aborted" };
    if (response.status === 404) return { status: "legacy" };
    if (response.status !== 200) return { status: "error" };
    const body = await readJson(response, signal);
    if (signal?.aborted) return { status: "aborted" };
    const context = parseStoredYearContext(body);
    return context ? { status: "ready", context } : { status: "error" };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) return { status: "aborted" };
    return { status: "error" };
  }
}

export async function requestStoredYearDay(
  calculationId: string,
  expected: { weatherYear: number; month: number; day: number },
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredYearDayResult> {
  if (!isCalculationId(calculationId) || !isStoredDay(expected.month, expected.day)) {
    return { status: "error" };
  }
  try {
    const response = await observeFetch(
      fetchImpl(storedYearDayUrl(calculationId, expected.month, expected.day), {
        signal,
        headers: { Accept: "application/json" },
      }),
    );
    if (signal?.aborted) return { status: "aborted" };
    if (response.status !== 200) return { status: "error" };
    const body = await readJson(response, signal);
    if (signal?.aborted) return { status: "aborted" };
    const day = parseStoredYearDay(body, expected);
    return day ? { status: "ready", day } : { status: "error" };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) return { status: "aborted" };
    return { status: "error" };
  }
}
