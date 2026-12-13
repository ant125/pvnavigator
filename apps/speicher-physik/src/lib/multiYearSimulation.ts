import "server-only";
/**
 * Moved to @energy-simulation/core (scenario/multiYearSimulation) in B4.
 *
 * App shim with the unchanged public surface. The PVGIS roof-fetch
 * concurrency env override stays here (read at call time, as before) and is
 * passed into the package, which itself never reads `process.env`.
 */
import {
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  PVGIS_ROOF_FETCH_CONCURRENCY_MAX,
  loadCombinedHourlyPvByYear as loadCombinedHourlyPvByYearCore,
  loadCombinedHourlyPvForYear as loadCombinedHourlyPvForYearCore,
  loadHourlyPvByYear as loadHourlyPvByYearCore,
  simulateMultiYearSpeicherGrenz as simulateMultiYearSpeicherGrenzCore,
  type SimulateMultiYearSpeicherGrenzParams,
  type SpeicherPvSurfaceUi,
} from "@energy-simulation/core/scenario/multiYearSimulation";
import type { PhysicalKernelResult } from "../../../../packages/pv-core";

export {
  DEFAULT_MULTI_YEAR_START,
  DEFAULT_MULTI_YEAR_END,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_WEATHER_DATABASE,
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  adaptPvToTimeStep,
  sumHourlyProfiles,
  type SimulateMultiYearSpeicherGrenzParams,
  type SimulateMultiYearSpeicherGrenzResult,
  type SpeicherPvSurfaceUi,
} from "@energy-simulation/core/scenario/multiYearSimulation";

/**
 * Effective roof-fetch concurrency.
 * Env `PVGIS_ROOF_FETCH_CONCURRENCY` (1–3) overrides the safe default of 1.
 */
export function resolvePvgisRoofFetchConcurrency(
  envValue: string | undefined = process.env.PVGIS_ROOF_FETCH_CONCURRENCY
): number {
  if (envValue == null || envValue.trim() === "") {
    return PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT;
  }
  const parsed = Number.parseInt(envValue, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT;
  }
  return Math.min(PVGIS_ROOF_FETCH_CONCURRENCY_MAX, parsed);
}

/** @deprecated Use {@link resolvePvgisRoofFetchConcurrency}; kept for call sites/tests. */
export const PVGIS_ROOF_FETCH_CONCURRENCY = resolvePvgisRoofFetchConcurrency();

export function loadCombinedHourlyPvByYear(
  latitude: number,
  longitude: number,
  years: readonly number[],
  surfaces: readonly SpeicherPvSurfaceUi[],
  options?: { concurrency?: number }
): Promise<Record<number, number[]>> {
  return loadCombinedHourlyPvByYearCore(latitude, longitude, years, surfaces, {
    concurrency: options?.concurrency ?? resolvePvgisRoofFetchConcurrency(),
  });
}

/** @deprecated Prefer {@link loadCombinedHourlyPvByYear}. */
export function loadCombinedHourlyPvForYear(
  latitude: number,
  longitude: number,
  year: number,
  surfaces: readonly SpeicherPvSurfaceUi[]
): Promise<number[]> {
  return loadCombinedHourlyPvForYearCore(latitude, longitude, year, surfaces, {
    concurrency: resolvePvgisRoofFetchConcurrency(),
  });
}

export function loadHourlyPvByYear(
  params: Parameters<typeof loadHourlyPvByYearCore>[0]
): Promise<Record<number, number[]>> {
  return loadHourlyPvByYearCore({
    ...params,
    concurrency: params.concurrency ?? resolvePvgisRoofFetchConcurrency(),
  });
}

export function simulateMultiYearSpeicherGrenz(
  params: SimulateMultiYearSpeicherGrenzParams
): Promise<PhysicalKernelResult> {
  return simulateMultiYearSpeicherGrenzCore({
    ...params,
    pvgisRoofFetchConcurrency:
      params.pvgisRoofFetchConcurrency ?? resolvePvgisRoofFetchConcurrency(),
  });
}
