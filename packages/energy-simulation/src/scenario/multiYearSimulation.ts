import {
  expandAlignedPvgisHourlyToQuarterHours,
  loadPVGISHourlyProfilesByYear,
} from "@pvgis-adapter/core";
import {
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
  runPhysicalKernel,
  type BatterySpec,
  type PhysicalKernelResult,
  type RunPhysicalKernelParams,
} from "@pv-core/calculations";
import { toPVGISAspect } from "./toPVGISAspect";

export {
  DEFAULT_MULTI_YEAR_START,
  DEFAULT_MULTI_YEAR_END,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_WEATHER_DATABASE,
} from "@pv-core/calculations";

/** One roof PV plane for multi-roof (UI rooftop azimuth; converted internally for PVGIS). */
export type SpeicherPvSurfaceUi = {
  systemSizeKwP: number;
  tiltDeg: number;
  azimuthDeg: number;
};

export type SimulateMultiYearSpeicherGrenzParams = {
  /**
   * Load series for each weather year. Length must match `timeStepHours`
   * (8760 at dt=1, 35040 at dt=0.25).
   */
  getLoadForYear: (year: number) => number[];
  /**
   * Optional PV injector. When set, skips PVGIS fetches (unit tests).
   * Hourly 8760 arrays are expanded when `timeStepHours` is 0.25.
   * Production callers omit this and use lat/lon + surfaces.
   */
  getPvForYear?: (year: number) => number[] | Promise<number[]>;
  latitude: number;
  longitude: number;
  /**
   * When non-empty: one PVGIS range request per roof surface covering all
   * simulated years, then hourly PV summed per year before battery simulation
   * (UI rooftop azimuth in `azimuthDeg`).
   * When omitted/empty (legacy single-roof): use `pvSystemKwP`, `tiltDeg`, `azimuthDeg`
   * where `azimuthDeg` must be the PVGIS `aspect`, not UI azimuth.
   */
  pvSurfaces?: readonly SpeicherPvSurfaceUi[];
  /** Legacy single-roof kWp — required when `pvSurfaces` is missing or empty */
  pvSystemKwP?: number;
  tiltDeg?: number;
  azimuthDeg?: number;
  years?: ReadonlyArray<number>;
  batterySizes?: ReadonlyArray<number>;
  batterySpec?: BatterySpec;
  backupReserveKwh?: number;
  /**
   * Default false. Production SpeicherGrenze must leave this false.
   * When true, the kernel retains per-step series (see `hourlyBatterySizes`).
   */
  includeHourly?: boolean;
  /** If `includeHourly`, collect battery hourly series only for these sizes. */
  hourlyBatterySizes?: ReadonlyArray<number>;
  /**
   * Production: {@link TIME_STEP_HOURS_15} (0.25). Tests that inject 8760
   * arrays omit this (kernel default 1 h) or pass 1 explicitly.
   */
  timeStepHours?: number;
  weatherDatabase?: string;
  createdAt?: string;
  /**
   * EV grid top-up contained in `getLoadForYear`. Not served by PV or the
   * stationary battery. Omit for unmanaged EV and for runs without an EV.
   */
  getEvGridOnlyForYear?: (year: number) => number[] | undefined;
  /**
   * EV-first only: load and grid top-up of the 0 kWh case, planned without
   * battery standby demand (kernel baseline v3).
   */
  getEvFirstWithoutStorageForYear?: RunPhysicalKernelParams["getEvFirstWithoutStorageForYear"];
  /**
   * PV-Überschussladen after each home-battery size, and once without a
   * battery. Do not combine with `getEvGridOnlyForYear`.
   */
  applyStorageFirstEv?: RunPhysicalKernelParams["applyStorageFirstEv"];
  /** Roof-fetch concurrency when PV is fetched here (caller resolves env). */
  pvgisRoofFetchConcurrency?: number;
};

/** Internal kernel result. Do not send this object to the browser. */
export type SimulateMultiYearSpeicherGrenzResult = PhysicalKernelResult;

/**
 * Hour-by-hour sum of several 8760h PVGIS profiles (must all be same length).
 */
export function sumHourlyProfiles(
  profiles: readonly (readonly number[])[]
): number[] {
  if (profiles.length === 0) {
    throw new Error("sumHourlyProfiles: at least one profile is required");
  }
  const n = profiles[0].length;
  for (let p = 1; p < profiles.length; p++) {
    if (profiles[p].length !== n) {
      throw new Error(
        `sumHourlyProfiles: hourly length mismatch (index 0 has ${n}h, index ${p} has ${profiles[p].length}h)`
      );
    }
  }
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let p = 0; p < profiles.length; p++) {
      sum += profiles[p][i];
    }
    out[i] = sum;
  }
  return out;
}

/**
 * Default concurrent PVGIS seriescalc requests for one Hauptberechnung.
 *
 * Commit 21edc7d serialised roofs because two in-flight 15-year JSON documents
 * exhausted the Vercel function memory limit. Local benches show concurrency 2
 * is faster, but Vercel peak RSS under Fluid Compute is not yet verified, so
 * production stays sequential unless `PVGIS_ROOF_FETCH_CONCURRENCY` raises it.
 * This cap is per request, not a global multi-tenant rate limit.
 */
export const PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT = 1;

/**
 * Upper bound for the roof-fetch concurrency. The environment override
 * (`PVGIS_ROOF_FETCH_CONCURRENCY`) is read by the app, not by this package,
 * and passed in as `concurrency`.
 */
export const PVGIS_ROOF_FETCH_CONCURRENCY_MAX = 3;

async function mapPoolIndexed<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!, i);
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

/**
 * One PVGIS range request per roof surface covering `years`, then combine
 * hourly PV (8760 h) year-by-year (UI azimuth each).
 *
 * Request count = number of surfaces (not surfaces × years).
 * Roofs are fetched with a small concurrency cap. Results are stored by the
 * original surface index so summation order matches the sequential path even
 * when HTTP responses finish out of order.
 * Production then expands the combined hourly arrays to 35040
 * (sum surfaces hourly first, then split — lower memory than expand-then-sum).
 */
export async function loadCombinedHourlyPvByYear(
  latitude: number,
  longitude: number,
  years: readonly number[],
  surfaces: readonly SpeicherPvSurfaceUi[],
  options?: { concurrency?: number }
): Promise<Record<number, number[]>> {
  if (years.length === 0) {
    throw new Error("loadCombinedHourlyPvByYear: years must be non-empty");
  }
  if (surfaces.length === 0) {
    throw new Error("loadCombinedHourlyPvByYear: surfaces must be non-empty");
  }

  const startYear = Math.min(...years);
  const endYear = Math.max(...years);
  const concurrency = Math.max(
    1,
    options?.concurrency ?? PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT
  );

  // Index-stable: slot i always belongs to surfaces[i], regardless of finish order.
  const perSurface = await mapPoolIndexed(
    surfaces,
    concurrency,
    async (surface) =>
      loadPVGISHourlyProfilesByYear({
        latitude,
        longitude,
        systemSizeKwP: surface.systemSizeKwP,
        tiltDeg: surface.tiltDeg,
        azimuthDeg: toPVGISAspect(surface.azimuthDeg),
        startYear,
        endYear,
      })
  );

  const out: Record<number, number[]> = {};
  for (const year of years) {
    const profiles: number[][] = [];
    for (let s = 0; s < perSurface.length; s++) {
      const profile = perSurface[s]![year];
      if (!profile) {
        throw new Error(
          `PVGIS multi-year response missing year ${year} for surface ${s}`
        );
      }
      profiles.push(profile);
    }
    out[year] = sumHourlyProfiles(profiles);
  }
  return out;
}

/**
 * @deprecated Prefer {@link loadCombinedHourlyPvByYear} (one range request per surface).
 * Kept for callers that need a single year; still issues one range-capable fetch
 * scoped to that year only.
 */
export async function loadCombinedHourlyPvForYear(
  latitude: number,
  longitude: number,
  year: number,
  surfaces: readonly SpeicherPvSurfaceUi[],
  options?: { concurrency?: number }
): Promise<number[]> {
  const byYear = await loadCombinedHourlyPvByYear(
    latitude,
    longitude,
    [year],
    surfaces,
    options
  );
  return byYear[year];
}

function legacySinglePvParams(params: {
  pvSystemKwP?: number;
  tiltDeg?: number;
  azimuthDeg?: number;
}): {
  pvSystemKwP: number;
  tiltDeg: number;
  azimuthPvAspectDeg: number;
} {
  const kw = params.pvSystemKwP;
  const tilt = params.tiltDeg;
  const aspect = params.azimuthDeg;
  if (typeof kw !== "number" || !Number.isFinite(kw)) {
    throw new Error(
      "simulateMultiYearSpeicherGrenz: pvSystemKwP is required when pvSurfaces is empty"
    );
  }
  if (typeof tilt !== "number" || !Number.isFinite(tilt)) {
    throw new Error(
      "simulateMultiYearSpeicherGrenz: tiltDeg is required when pvSurfaces is empty"
    );
  }
  if (typeof aspect !== "number" || !Number.isFinite(aspect)) {
    throw new Error(
      "simulateMultiYearSpeicherGrenz: azimuthDeg (PVGIS aspect) is required when pvSurfaces is empty"
    );
  }
  return {
    pvSystemKwP: kw,
    tiltDeg: tilt,
    azimuthPvAspectDeg: aspect,
  };
}

export function adaptPvToTimeStep(
  profile: number[],
  timeStepHours: number
): number[] {
  if (timeStepHours !== TIME_STEP_HOURS_15) return profile;
  if (profile.length === STEPS_PER_NON_LEAP_YEAR_15) return profile;
  return expandAlignedPvgisHourlyToQuarterHours(profile);
}

/**
 * One PVGIS fetch covering `years` (one range request per roof surface).
 * Returns aligned hourly (8760) arrays. Callers that run several load
 * shapes against the same roof should prefetch once and inject via
 * `getPvForYear` — do not fetch PVGIS per household.
 */
export async function loadHourlyPvByYear(params: {
  latitude: number;
  longitude: number;
  years: readonly number[];
  pvSurfaces?: readonly SpeicherPvSurfaceUi[] | null;
  pvSystemKwP?: number;
  tiltDeg?: number;
  azimuthDeg?: number;
  /** Roof-fetch concurrency for multi-roof requests (caller resolves env). */
  concurrency?: number;
}): Promise<Record<number, number[]>> {
  const years = params.years.slice();
  const multiSurfaces =
    params.pvSurfaces && params.pvSurfaces.length > 0
      ? params.pvSurfaces.slice()
      : null;

  if (multiSurfaces !== null && multiSurfaces.length > 0) {
    return loadCombinedHourlyPvByYear(
      params.latitude,
      params.longitude,
      years,
      multiSurfaces,
      { concurrency: params.concurrency }
    );
  }

  const { pvSystemKwP, tiltDeg, azimuthPvAspectDeg } = legacySinglePvParams({
    pvSystemKwP: params.pvSystemKwP,
    tiltDeg: params.tiltDeg,
    azimuthDeg: params.azimuthDeg,
  });
  const startYear = Math.min(...years);
  const endYear = Math.max(...years);
  const byYear = await loadPVGISHourlyProfilesByYear({
    latitude: params.latitude,
    longitude: params.longitude,
    systemSizeKwP: pvSystemKwP,
    tiltDeg: tiltDeg,
    azimuthDeg: azimuthPvAspectDeg,
    startYear,
    endYear,
  });
  const pvByYear: Record<number, number[]> = {};
  for (const year of years) {
    const profile = byYear[year];
    if (!profile) {
      throw new Error(`PVGIS multi-year response missing year ${year}`);
    }
    pvByYear[year] = profile;
  }
  return pvByYear;
}

/**
 * I/O orchestrator: loads PVGIS profiles (unless injected), then runs the
 * physical kernel. Returns {@link PhysicalKernelResult} — keep it server-side.
 *
 * PVGIS: one range request per roof surface for the full year span (split +
 * align locally), unless `getPvForYear` is provided. When `timeStepHours` is
 * 0.25, aligned hourly PV is expanded with energy-conserving E/4 splits.
 */
export async function simulateMultiYearSpeicherGrenz(
  params: SimulateMultiYearSpeicherGrenzParams
): Promise<PhysicalKernelResult> {
  const years = (params.years ?? DEFAULT_MULTI_YEAR_YEARS).slice();
  const batterySizes = (
    params.batterySizes ?? DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH
  ).slice();
  const spec = params.batterySpec ?? DEFAULT_BATTERY_SPEC;
  const timeStepHours = params.timeStepHours;
  const useInjectedPv = typeof params.getPvForYear === "function";

  if (years.length === 0) {
    throw new Error("years must contain at least one year");
  }
  if (batterySizes.length === 0) {
    throw new Error("batterySizes must contain at least one size");
  }
  if (batterySizes.some((s) => !Number.isFinite(s) || s <= 0)) {
    throw new Error("batterySizes must contain only positive finite numbers");
  }

  /** Prefetched combined PV profiles (one range request per surface). */
  let pvByYear: Record<number, number[]> | null = null;
  if (!useInjectedPv) {
    pvByYear = await loadHourlyPvByYear({
      latitude: params.latitude,
      longitude: params.longitude,
      years,
      pvSurfaces: params.pvSurfaces,
      pvSystemKwP: params.pvSystemKwP,
      tiltDeg: params.tiltDeg,
      azimuthDeg: params.azimuthDeg,
      concurrency: params.pvgisRoofFetchConcurrency,
    });
  }

  const pvMap: Record<number, number[]> = {};
  const loadMap: Record<number, number[]> = {};
  for (const year of years) {
    let pvProfile: number[];
    if (useInjectedPv) {
      pvProfile = await params.getPvForYear!(year);
    } else {
      pvProfile = pvByYear![year];
      if (!pvProfile) {
        throw new Error(`Missing prefetched PV profile for year ${year}`);
      }
    }
    pvMap[year] = adaptPvToTimeStep(pvProfile, timeStepHours ?? 1);
    loadMap[year] = params.getLoadForYear(year);
  }

  return runPhysicalKernel({
    years,
    batterySizes,
    getLoadForYear: (year) => loadMap[year],
    getPvForYear: (year) => pvMap[year],
    batterySpec: spec,
    backupReserveKwh: params.backupReserveKwh,
    timeStepHours,
    includeHourly: params.includeHourly === true,
    hourlyBatterySizes: params.hourlyBatterySizes,
    getEvGridOnlyForYear: params.getEvGridOnlyForYear,
    getEvFirstWithoutStorageForYear: params.getEvFirstWithoutStorageForYear,
    applyStorageFirstEv: params.applyStorageFirstEv,
    weatherDatabase:
      params.weatherDatabase ??
      (useInjectedPv ? "injected" : DEFAULT_WEATHER_DATABASE),
    createdAt: params.createdAt,
  });
}
