import { isAbortError, isCalculationId, observeFetch } from "@/lib/yearEnergyAnalysis";
import { isStoredDay } from "@/lib/yearDayCalendar";

export type StoredSolarDay = {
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
  sunElevationHours: number;
  sunHourNote: string;
  reconstructedHours: number | null;
};

export type SolarRadiationShares = {
  directPercent: number;
  diffusePercent: number;
  reflectedPercent: number;
};

export type StoredSolarSession = {
  /** The calculation has no usable solar artifact. Further days are not requested. */
  absent: boolean;
  cache: Map<string, StoredSolarDay>;
};

export function createStoredSolarSession(): StoredSolarSession {
  return { absent: false, cache: new Map() };
}

export function storedSolarDayUrl(
  calculationId: string,
  month: number,
  day: number,
): string {
  return `/api/calculations/${calculationId}/solar-days?month=${month}&day=${day}`;
}

export function storedSolarCacheKey(month: number, day: number): string {
  return `${month}-${day}`;
}

export type StoredSolarLookup =
  | { action: "absent" }
  | { action: "cached"; day: StoredSolarDay }
  | { action: "fetch" };

export function lookupStoredSolarDay(
  session: StoredSolarSession,
  month: number,
  day: number,
): StoredSolarLookup {
  if (session.absent) return { action: "absent" };
  const cached = session.cache.get(storedSolarCacheKey(month, day));
  if (cached) return { action: "cached", day: cached };
  return { action: "fetch" };
}

function finiteOrNull(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

export function parseStoredSolarDay(
  value: unknown,
  expected: { weatherYear: number; month: number; day: number },
): StoredSolarDay | null {
  if (!isStoredDay(expected.month, expected.day)) return null;
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (body.status !== "ready" || body.view !== "day") return null;
  if (body.weatherYear !== expected.weatherYear) return null;
  if (body.month !== expected.month || body.day !== expected.day) return null;
  const date = `${expected.weatherYear}-${String(expected.month).padStart(2, "0")}-${String(expected.day).padStart(2, "0")}`;
  if (body.date !== date) return null;
  const globalKwhM2 = finiteOrNull(body.globalKwhM2);
  const beamKwhM2 = finiteOrNull(body.beamKwhM2);
  const diffuseKwhM2 = finiteOrNull(body.diffuseKwhM2);
  const reflectedKwhM2 = finiteOrNull(body.reflectedKwhM2);
  const directFractionPercent = finiteOrNull(body.directFractionPercent);
  const daylightMeanTemperatureC = finiteOrNull(body.daylightMeanTemperatureC);
  const maxSunElevationDeg = finiteOrNull(body.maxSunElevationDeg);
  if (
    globalKwhM2 === undefined ||
    beamKwhM2 === undefined ||
    diffuseKwhM2 === undefined ||
    reflectedKwhM2 === undefined ||
    directFractionPercent === undefined ||
    daylightMeanTemperatureC === undefined ||
    maxSunElevationDeg === undefined
  ) {
    return null;
  }
  if (
    typeof body.sunElevationHours !== "number" ||
    !Number.isInteger(body.sunElevationHours) ||
    body.sunElevationHours < 0
  ) {
    return null;
  }
  if (
    body.reconstructedHours !== null &&
    (typeof body.reconstructedHours !== "number" ||
      !Number.isInteger(body.reconstructedHours) ||
      body.reconstructedHours < 0)
  ) {
    return null;
  }
  if (typeof body.sunHourNote !== "string" || body.sunHourNote.length === 0) {
    return null;
  }
  return {
    weatherYear: expected.weatherYear,
    date,
    month: expected.month,
    day: expected.day,
    globalKwhM2,
    beamKwhM2,
    diffuseKwhM2,
    reflectedKwhM2,
    directFractionPercent,
    daylightMeanTemperatureC,
    maxSunElevationDeg,
    sunElevationHours: body.sunElevationHours,
    sunHourNote: body.sunHourNote,
    reconstructedHours: body.reconstructedHours,
  };
}

/**
 * Shares of the stored horizontal components. Reflected stays in the split
 * whenever that stored component is above zero.
 */
export function solarRadiationShares(
  day: StoredSolarDay,
): SolarRadiationShares | null {
  const { globalKwhM2, beamKwhM2, diffuseKwhM2, reflectedKwhM2 } = day;
  if (
    globalKwhM2 === null ||
    globalKwhM2 <= 0 ||
    beamKwhM2 === null ||
    diffuseKwhM2 === null ||
    reflectedKwhM2 === null
  ) {
    return null;
  }
  return {
    directPercent: (beamKwhM2 / globalKwhM2) * 100,
    diffusePercent: (diffuseKwhM2 / globalKwhM2) * 100,
    reflectedPercent: (reflectedKwhM2 / globalKwhM2) * 100,
  };
}

export type StoredSolarDayResult =
  | { status: "missing" }
  | { status: "error" }
  | { status: "aborted" }
  | { status: "ready"; day: StoredSolarDay };

export async function requestStoredSolarDay(
  calculationId: string,
  expected: { weatherYear: number; month: number; day: number },
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredSolarDayResult> {
  if (!isCalculationId(calculationId) || !isStoredDay(expected.month, expected.day)) {
    return { status: "error" };
  }
  try {
    const response = await observeFetch(
      fetchImpl(storedSolarDayUrl(calculationId, expected.month, expected.day), {
        signal,
        headers: { Accept: "application/json" },
      }),
    );
    if (signal?.aborted) return { status: "aborted" };
    if (response.status === 404 || response.status === 422) return { status: "missing" };
    if (response.status !== 200) return { status: "error" };
    const body: unknown = await observeFetch(response.json());
    if (signal?.aborted) return { status: "aborted" };
    const day = parseStoredSolarDay(body, expected);
    return day ? { status: "ready", day } : { status: "error" };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) return { status: "aborted" };
    return { status: "error" };
  }
}
