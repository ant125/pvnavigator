import "server-only";

import type { PreparedScenario } from "@energy-simulation/core";
import {
  TIME_STEP_HOURS_15,
  type EvFirstWithoutStorageYear,
} from "../../../../packages/pv-core";
import {
  mergeHouseholdLoadComponents,
  type LoadComponent,
} from "@/load/merge";
import {
  adaptPvToTimeStep,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  simulateMultiYearSpeicherGrenz,
  type SimulateMultiYearSpeicherGrenzParams,
} from "@/lib/multiYearSimulation";
import {
  mapPool,
  simulateRobustnessProfile,
  type RobustnessKernelRun,
} from "@/lib/robustnessSimHelpers";
import type { ReserveSizingTreatment } from "@/lib/speicherRecommendation";
import {
  loadWpuqCohort,
  scaleProfileToAnnualKwh,
  WPUQ_COHORT_SIZE,
} from "@/lib/wpuqCohort";
import {
  buildWpuqRobustnessPayload,
  type WpuqHouseKpis,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";

export type { WpuqHouseKpis, WpuqRobustnessPayload };

const HOUSE_SIM_CONCURRENCY = 2;

function sum(arr: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s;
}

function extrasForYear(params: {
  heatPumpComponent: LoadComponent | null;
  evComponent: LoadComponent | null;
}): LoadComponent[] {
  const extras: LoadComponent[] = [];
  if (params.heatPumpComponent) extras.push(params.heatPumpComponent);
  if (params.evComponent) extras.push(params.evComponent);
  return extras;
}

export type RunWpuqHouseholdRobustnessParams = {
  householdAnnualKwh: number;
  /**
   * Customer-scenario heat-pump component, or null when HP is off.
   * Must be the same series used in the BDEW primary calculation.
   * Robustness only changes the household load shape.
   */
  heatPumpComponent?: LoadComponent | null;
  /**
   * Customer EV home-charging component for each target weather year.
   * Omit when EV is off. Do not return one calendar year for every year.
   */
  getEvForYear?: (year: number) => LoadComponent | null;
  /**
   * Replan PV-surplus charging on this household's inflexible load.
   * When set, `getEvForYear` is not used. The grid top-up stays on the grid.
   */
  dispatchEvSurplus?: PreparedScenario["dispatchEvSurplus"];
  /**
   * PV-Überschussladen inside the kernel, once per storage size.
   * Do not combine with `dispatchEvSurplus`.
   */
  applyStorageFirstEv?: SimulateMultiYearSpeicherGrenzParams["applyStorageFirstEv"];
  getPvForYear: (year: number) => number[] | Promise<number[]>;
  bdewTechnicalSizeKwh: number;
  /**
   * Recommended initial capacity of the main calculation.
   * Energy KPIs are read from this exact sweep point.
   * Omit to keep energy KPIs at each profile's technical limit.
   */
  energyCapacityKwh?: number | null;
  years?: readonly number[];
  batterySizes?: readonly number[];
  backupReserveKwh?: number;
  /**
   * Sizing rule of the main calculation. Default `reserve-additive` (C1):
   * technical limit without reserve, energies of the battery with reserve.
   * Continuations opened before C1 pass `reserve-in-sweep`.
   */
  reserveTreatment?: ReserveSizingTreatment;
  /** Called after each finished household kernel. Does not change results. */
  onHouseholdComplete?: (
    completed: number,
    total: number
  ) => void | Promise<void>;
  /**
   * Inclusive start in the fixed WPuQ order. Omit to run the whole cohort.
   * A window does not change the physics of the selected households.
   */
  profileOffset?: number;
  /** Number of households from `profileOffset`. Omit to run through the last one. */
  profileLimit?: number;
};

export function wpuqHouseholdIdsInWindow(
  offset?: number,
  limit?: number,
): string[] {
  return cohortWindow(loadWpuqCohort().profiles, offset, limit).map(
    (profile) => profile.houseId,
  );
}

function cohortWindow<T>(
  profiles: readonly T[],
  offset: number | undefined,
  limit: number | undefined,
): readonly T[] {
  const start = offset ?? 0;
  const end = limit == null ? profiles.length : start + limit;
  if (!Number.isInteger(start) || start < 0 || start > profiles.length) {
    throw new Error(
      `Robustness offset ${String(start)} is outside 0–${profiles.length}`,
    );
  }
  if (limit != null && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error("Robustness batch size must be a positive integer");
  }
  const selected = profiles.slice(start, Math.min(end, profiles.length));
  if (selected.length === 0) {
    throw new Error("Robustness batch is empty");
  }
  return selected;
}

/**
 * Repeat the production simulation for each of the 27 WPuQ household shapes.
 * Only the household load shape changes; PV, roof, weather years, battery
 * model, physics, the selected heat-pump component, and the per-year EV
 * home-charging profile are identical to the BDEW run.
 */
/**
 * Household kernels for the whole cohort or for one window of it.
 * The caller assembles percentiles. A window uses the same physics.
 */
export async function simulateWpuqHouseholdRobustness(
  params: RunWpuqHouseholdRobustnessParams,
): Promise<WpuqHouseKpis[]> {
  const cohort = loadWpuqCohort();
  if (cohort.profiles.length !== WPUQ_COHORT_SIZE) {
    throw new Error(
      `WPuQ robustness expects ${WPUQ_COHORT_SIZE} households, got ${cohort.profiles.length}`
    );
  }
  const selected = cohortWindow(
    cohort.profiles,
    params.profileOffset,
    params.profileLimit,
  );

  const target = params.householdAnnualKwh;
  let completed = 0;
  let progressQueue = Promise.resolve();
  const reportCompleted = (count: number) => {
    progressQueue = progressQueue.then(() =>
      Promise.resolve(
        params.onHouseholdComplete?.(count, selected.length)
      )
    );
    return progressQueue;
  };
  await reportCompleted(0);

  const houses = await mapPool(selected, HOUSE_SIM_CONCURRENCY, async (profile) => {
    const scaled = scaleProfileToAnnualKwh(
      profile.intervalEnergyKwh,
      target,
      profile.houseId
    );
    const scaledSum = sum(scaled);
    if (Math.abs(scaledSum - target) > 1e-6 * Math.max(1, target)) {
      throw new Error(
        `${profile.houseId}: scaled household annual ${scaledSum} ≠ ${target}`
      );
    }

    const heatPumpComponent = params.heatPumpComponent ?? null;
    const getEvForYear = params.getEvForYear;
    const mergedWithoutEv = mergeHouseholdLoadComponents({
      householdProfile: scaled,
      householdAnnualKwh: target,
      extras: extrasForYear({
        heatPumpComponent,
        evComponent: null,
      }),
    });

    const dispatchEvSurplus = params.dispatchEvSurplus;
    const surplusYears = (params.years ?? DEFAULT_MULTI_YEAR_YEARS).slice();
    const surplusPvByYear: Record<number, number[]> = {};
    const surplusLoadByYear: Record<number, number[]> = {};
    const surplusGridByYear: Record<number, number[]> = {};
    const withoutStorageByYear: Record<number, EvFirstWithoutStorageYear> = {};
    if (dispatchEvSurplus) {
      const inflexible = mergedWithoutEv;
      for (const year of surplusYears) {
        const pv = adaptPvToTimeStep(
          await params.getPvForYear(year),
          TIME_STEP_HOURS_15
        );
        const ev = dispatchEvSurplus({
          year,
          inflexibleLoadKwh: inflexible,
          pvKwh: pv,
        });
        surplusPvByYear[year] = pv;
        surplusGridByYear[year] = ev.gridOnlyKwh;
        const loadWith = (evComponent: LoadComponent) =>
          mergeHouseholdLoadComponents({
            householdProfile: scaled,
            householdAnnualKwh: target,
            extras: extrasForYear({ heatPumpComponent, evComponent }),
          });
        surplusLoadByYear[year] = loadWith(ev.component);
        withoutStorageByYear[year] = {
          loadKwh: loadWith(ev.withoutStorage.component),
          evGridOnlyKwh: ev.withoutStorage.gridOnlyKwh,
        };
      }
    }

    const run: RobustnessKernelRun = (options) => simulateMultiYearSpeicherGrenz({
      getLoadForYear: dispatchEvSurplus
        ? (year) => surplusLoadByYear[year]
        : getEvForYear
          ? (year) =>
              mergeHouseholdLoadComponents({
                householdProfile: scaled,
                householdAnnualKwh: target,
                extras: extrasForYear({
                  heatPumpComponent,
                  evComponent: getEvForYear(year),
                }),
              })
          : () => mergedWithoutEv,
      getPvForYear: dispatchEvSurplus
        ? (year) => surplusPvByYear[year]
        : params.getPvForYear,
      getEvGridOnlyForYear: dispatchEvSurplus
        ? (year) => surplusGridByYear[year]
        : undefined,
      getEvFirstWithoutStorageForYear: dispatchEvSurplus
        ? (year) => withoutStorageByYear[year]
        : undefined,
      applyStorageFirstEv: params.applyStorageFirstEv,
      latitude: 0,
      longitude: 0,
      years: params.years,
      batterySizes: options.batterySizes,
      backupReserveKwh: options.backupReserveKwh,
      includeHourly: false,
      timeStepHours: TIME_STEP_HOURS_15,
      weatherDatabase: DEFAULT_WEATHER_DATABASE,
    });

    const metrics = await simulateRobustnessProfile({
      run,
      batterySizes: params.batterySizes,
      backupReserveKwh: params.backupReserveKwh,
      reserveTreatment: params.reserveTreatment ?? "reserve-additive",
      energyCapacityKwh: params.energyCapacityKwh,
    });
    const kpis: WpuqHouseKpis = {
      houseId: profile.houseId,
      ...metrics,
    };
    completed += 1;
    await reportCompleted(completed);
    return kpis;
  });

  await progressQueue;
  return houses;
}

export async function runWpuqHouseholdRobustness(
  params: RunWpuqHouseholdRobustnessParams,
): Promise<WpuqRobustnessPayload> {
  const houses = await simulateWpuqHouseholdRobustness(params);
  return buildWpuqRobustnessPayload({
    houses,
    householdAnnualKwh: params.householdAnnualKwh,
    bdewTechnicalSizeKwh: params.bdewTechnicalSizeKwh,
    energyCapacityKwh: params.energyCapacityKwh ?? null,
  });
}
