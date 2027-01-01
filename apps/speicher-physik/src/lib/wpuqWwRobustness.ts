import "server-only";

import { scaleUniformEnergy } from "@heatpump-profile/loader";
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
  loadWpuqWwRobustnessCohort,
  WPUQ_WW_ROBUSTNESS_SIZE,
} from "@/lib/wpuqWwRobustnessCohort";
import {
  buildWwRobustnessPayload,
  type WwRobustnessPayload,
  type WwRobustnessProfileKpis,
} from "@/lib/wpuqWwRobustnessStats";

export type { WwRobustnessPayload, WwRobustnessProfileKpis };

const PROFILE_SIM_CONCURRENCY = 2;

function sum(arr: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s;
}

function heatPumpComponentFromWeights(params: {
  profileId: string;
  weights: ArrayLike<number>;
  annualElectricalKwh: number;
}): LoadComponent {
  const weightArr =
    params.weights instanceof Float64Array
      ? Array.from(params.weights)
      : Array.from(params.weights as ArrayLike<number>);
  const { profile } = scaleUniformEnergy(
    weightArr,
    params.annualElectricalKwh
  );
  const annual = sum(profile);
  if (
    Math.abs(annual - params.annualElectricalKwh) >
    1e-6 * Math.max(1, params.annualElectricalKwh)
  ) {
    throw new Error(
      `${params.profileId}: scaled HP annual ${annual} ≠ ${params.annualElectricalKwh}`
    );
  }
  return {
    name: "heatPump",
    yearlyConsumption: params.annualElectricalKwh,
    profile,
  };
}

export type RunWpuqWasserWasserRobustnessParams = {
  householdAnnualKwh: number;
  heatPumpAnnualKwh: number;
  /**
   * BDEW (or other) household series for each weather year — identical to the
   * primary calculation. Robustness only replaces the heat-pump component.
   * Must be synchronous (physical kernel does not await load getters).
   */
  getHouseholdForYear: (year: number) => number[];
  /**
   * Customer EV home-charging component for each target weather year.
   * Same customer EV input as the primary run. Omit when EV is off.
   */
  getEvForYear?: (year: number) => LoadComponent | null;
  /**
   * Replan PV-surplus charging on this profile's inflexible load
   * (BDEW household plus the measured heat-pump shape). When set,
   * `getEvForYear` is not used.
   */
  dispatchEvSurplus?: PreparedScenario["dispatchEvSurplus"];
  applyStorageFirstEv?: SimulateMultiYearSpeicherGrenzParams["applyStorageFirstEv"];
  getPvForYear: (year: number) => number[] | Promise<number[]>;
  productionTechnicalSizeKwh: number;
  /** Recommended initial capacity. Energy KPIs use this exact sweep point. */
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
  /** Called after each finished WW profile kernel. Does not change results. */
  onProfileComplete?: (
    completed: number,
    total: number
  ) => void | Promise<void>;
  /** Inclusive start in the fixed WW order. Omit to run the whole cohort. */
  profileOffset?: number;
  /** Number of profiles from `profileOffset`. Omit to run through the last one. */
  profileLimit?: number;
};

export function wpuqWwProfileIdsInWindow(
  offset?: number,
  limit?: number,
): string[] {
  return cohortWindow(loadWpuqWwRobustnessCohort().profiles, offset, limit).map(
    (profile) => profile.profileId,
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
 * Repeat the production simulation for each of the 24 measured WW HP shapes.
 * Only the heat-pump load shape changes; household (BDEW), per-year EV,
 * PV, roof, weather years, battery model, and physics are identical to the
 * primary run. The production SFH38 profile is never replaced in the
 * primary result.
 */
export async function simulateWpuqWasserWasserRobustness(
  params: RunWpuqWasserWasserRobustnessParams,
): Promise<WwRobustnessProfileKpis[]> {
  const cohort = loadWpuqWwRobustnessCohort();
  if (cohort.profiles.length !== WPUQ_WW_ROBUSTNESS_SIZE) {
    throw new Error(
      `WW robustness expects ${WPUQ_WW_ROBUSTNESS_SIZE} profiles, got ${cohort.profiles.length}`
    );
  }
  const selected = cohortWindow(
    cohort.profiles,
    params.profileOffset,
    params.profileLimit,
  );

  const hpTarget = params.heatPumpAnnualKwh;
  let completed = 0;
  let progressQueue = Promise.resolve();
  const reportCompleted = (count: number) => {
    progressQueue = progressQueue.then(() =>
      Promise.resolve(params.onProfileComplete?.(count, selected.length))
    );
    return progressQueue;
  };
  await reportCompleted(0);

  const years = params.years;
  const profiles = await mapPool(
    selected,
    PROFILE_SIM_CONCURRENCY,
    async (entry) => {
      const heatPump = heatPumpComponentFromWeights({
        profileId: entry.profileId,
        weights: entry.weights,
        annualElectricalKwh: hpTarget,
      });

      const dispatchEvSurplus = params.dispatchEvSurplus;
      const planYears = (years ?? DEFAULT_MULTI_YEAR_YEARS).slice();
      const surplusPvByYear: Record<number, number[]> = {};
      const surplusLoadByYear: Record<number, number[]> = {};
      const surplusGridByYear: Record<number, number[]> = {};
      const withoutStorageByYear: Record<number, EvFirstWithoutStorageYear> = {};
      if (dispatchEvSurplus) {
        for (const year of planYears) {
          const household = params.getHouseholdForYear(year);
          const inflexible = mergeHouseholdLoadComponents({
            householdProfile: household,
            householdAnnualKwh: params.householdAnnualKwh,
            extras: [heatPump],
          });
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
              householdProfile: household,
              householdAnnualKwh: params.householdAnnualKwh,
              extras: [heatPump, evComponent],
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
          : (year) => {
              const extras: LoadComponent[] = [heatPump];
              const ev = params.getEvForYear?.(year) ?? null;
              if (ev) extras.push(ev);
              return mergeHouseholdLoadComponents({
                householdProfile: params.getHouseholdForYear(year),
                householdAnnualKwh: params.householdAnnualKwh,
                extras,
              });
            },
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
        years,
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
      const kpis: WwRobustnessProfileKpis = {
        profileId: entry.profileId,
        houseId: entry.houseId,
        ...metrics,
      };
      completed += 1;
      await reportCompleted(completed);
      return kpis;
    }
  );

  await progressQueue;
  return profiles;
}

export async function runWpuqWasserWasserRobustness(
  params: RunWpuqWasserWasserRobustnessParams,
): Promise<WwRobustnessPayload> {
  const profiles = await simulateWpuqWasserWasserRobustness(params);
  return buildWwRobustnessPayload({
    profiles,
    heatPumpAnnualKwh: params.heatPumpAnnualKwh,
    productionTechnicalSizeKwh: params.productionTechnicalSizeKwh,
    energyCapacityKwh: params.energyCapacityKwh ?? null,
  });
}
