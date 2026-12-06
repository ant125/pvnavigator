import "server-only";

import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import { STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";
import {
  adaptPvToTimeStep,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  loadHourlyPvByYear,
  simulateMultiYearSpeicherGrenz,
} from "@/lib/multiYearSimulation";
import type { PvWeatherCapture } from "@/lib/pvWeatherArtifact";
import {
  buildHeatPumpLoadComponent,
  type HeatPumpCalculationMeta,
  type HeatPumpDhwService,
  type HeatPumpTechnologyProduction,
} from "@/load/resolveHeatPumpLoadComponent";
import {
  buildEvCalculationMeta,
  preflightEvLoadForYears,
  resolveEnabledEvConfig,
  resolveEvLoadComponentForYear,
  resolveEvSurplusLoadForYear,
  resolveStorageFirstEvAllocation,
  type EvCalculationInput,
  type EvCalculationMeta,
  type EvProfileMeta,
} from "@/load/resolveEvLoadComponent";
import {
  prepareEvSurplusYear,
  type EvSurplusYearContext,
} from "@ev-profile/loader";
import {
  mergeHouseholdLoadComponents,
  type LoadComponent,
} from "@/load/merge";
import type { PvSurfaceInput } from "@/app/(speicher)/types/speicher";
import { deriveDcFullCycleTechnicalSize, deriveRecommendedPlanningSize, resolveReportedEnergyCapacity } from "@/lib/speicherRecommendation";
import { runWpuqHouseholdRobustness } from "@/lib/wpuqRobustness";
import { WPUQ_COHORT_SIZE } from "@/lib/wpuqCohort";
import {
  ROBUSTNESS_BATCH_HOUSES,
  type RobustnessContinuation,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import { WPUQ_WW_ROBUSTNESS_SIZE } from "@/lib/wpuqWwRobustnessCohort";
import { runWpuqWasserWasserRobustness } from "@/lib/wpuqWwRobustness";
import type { WwRobustnessPayload } from "@/lib/wpuqWwRobustnessStats";
import type { CalculationProgressHandler } from "@/lib/calculationProgress";
import {
  prepareHorizontalSolarDays,
  type SolarDaysPreparation,
} from "@/lib/prepareHorizontalSolarDays";
import {
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  TIME_STEP_HOURS_15,
  type PhysicalKernelResult,
} from "../../../../packages/pv-core";
import {
  captureTechnicalYearDetail,
  type TechnicalDayProfiles,
  type TechnicalYearSeriesCapture,
} from "@/lib/technicalDayProfiles";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  householdLoadPipelineFromOption,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";

export type {
  EvCalculationInput,
  EvCalculationMeta,
} from "@/load/resolveEvLoadComponent";

/** BDEW H25 15-min household series for one weather year (no heat pump). */
function buildHouseholdLoadForYear(
  year: number,
  annualConsumptionKWh: number,
  dynamisierungApplied: boolean | undefined
): number[] {
  if (dynamisierungApplied === true) {
    return createUserLoadProfile15MinForYear(annualConsumptionKWh, year, {
      dynamisierungApplied: true,
    });
  }
  return createUserLoadProfile15MinForYear(annualConsumptionKWh, year);
}

/**
 * Select the heat-pump component once per scenario. The same series is
 * reused for every weather year and for all 27 WPuQ robustness households.
 */
function resolveProductionHeatPump(params: {
  heatPumpEnabled: boolean | undefined;
  heatPumpConsumptionKWh: number | undefined;
  heatPumpTechnology: HeatPumpTechnologyProduction | undefined;
  heatPumpDhwService: HeatPumpDhwService | undefined;
  year: number;
}): { component: LoadComponent; meta: HeatPumpCalculationMeta } | null {
  if (
    params.heatPumpEnabled !== true ||
    typeof params.heatPumpConsumptionKWh !== "number" ||
    params.heatPumpConsumptionKWh <= 0
  ) {
    return null;
  }

  const result = buildHeatPumpLoadComponent({
    annualElectricalKwh: params.heatPumpConsumptionKWh,
    year: params.year,
    technology: params.heatPumpTechnology,
    dhwService: params.heatPumpDhwService,
  });
  return { component: result.component, meta: result.meta };
}

function normalizePvSurfacesForSpeicherAction(params: {
  pvSurfaces?: readonly PvSurfaceInput[] | undefined;
  pvSystemKwP: number;
  tiltDeg: number;
  /** UI rooftop azimuth 0–359 */
  azimuthDeg: number;
}): PvSurfaceInput[] {
  if (
    params.pvSurfaces &&
    Array.isArray(params.pvSurfaces) &&
    params.pvSurfaces.length > 0
  ) {
    return params.pvSurfaces.map((s) => ({
      systemSizeKwP: s.systemSizeKwP,
      tiltDeg: s.tiltDeg,
      azimuthDeg: s.azimuthDeg,
    }));
  }
  return [
    {
      systemSizeKwP: params.pvSystemKwP,
      tiltDeg: params.tiltDeg,
      azimuthDeg: params.azimuthDeg,
    },
  ];
}

export type SpeicherGrenzPayload = {
  batterySizes: number[];
  average: Record<number, number>;
  averageBatteryChargedKwh: Record<number, number>;
  averageBatteryDischargedKwh: Record<number, number>;
  averageDirectPvToHouseholdKwh: Record<number, number>;
  averageDirectPvToAuxiliaryKwh: Record<number, number>;
  averageBatteryToHouseholdKwh: Record<number, number>;
  averageBatteryToAuxiliaryKwh: Record<number, number>;
  averageGridToHouseholdKwh: Record<number, number>;
  averageGridToAuxiliaryKwh: Record<number, number>;
  averageGridExportKwh: Record<number, number>;
  averageAuxiliaryConsumptionKwh: Record<number, number>;
  averageChargeLossKwh: Record<number, number>;
  averageDischargeLossKwh: Record<number, number>;
  averageChargeLossPvToBatteryKwh: Record<number, number>;
  averageChargeLossChemicalKwh: Record<number, number>;
  averageDischargeLossChemicalKwh: Record<number, number>;
  averageDischargeLossBatteryToAcKwh: Record<number, number>;
  averageSocStartKwh: Record<number, number>;
  averageSocEndKwh: Record<number, number>;
  averageSocEndPct: Record<number, number>;
  averageEnergyBalanceErrorKwh: Record<number, number>;
  averageSelfDischargeLossKwh: Record<number, number>;
  averageSelfConsumptionWithoutStorageKwh: number;
  averagePvYieldKwhAnnual: number;
  averageLoadKwhAnnual: number;
  /**
   * PV-Überschussladen. `averageLoadKwhAnnual` is the inflexible load.
   * Home charging is stored per capacity, including the case without storage.
   */
  storageFirstEv?: {
    averageHomeWithoutStorageKwh: number;
    averageHomeKwh: Record<number, number>;
  };
  batteryModelVersion: typeof BATTERY_MODEL_VERSION;
};

export type CalculateSpeicherResultInput = {
  annualConsumptionKWh: number;
  pvSystemKwP: number;
  latitude: number;
  longitude: number;
  tiltDeg: number;
  /** UI rooftop azimuth 0–359 (used when pvSurfaces absent/empty). */
  azimuthDeg: number;
  /** When non-empty: source of truth for PV; ignores scalars apart from totals kept in payload. */
  pvSurfaces?: readonly PvSurfaceInput[] | undefined;
  heatPumpEnabled?: boolean;
  heatPumpConsumptionKWh?: number;
  /**
   * Production technology class. Absent on legacy inputs → `"unknown"`
   * (resolves to Luft/Wasser in `@heatpump-profile/loader`).
   */
  heatPumpTechnology?: HeatPumpTechnologyProduction;
  /**
   * Whether the heat pump supplies DHW. Absent on legacy inputs →
   * `"space_heat_and_dhw"` (safer residential default).
   */
  heatPumpDhwService?: HeatPumpDhwService;
  /**
   * Optional EV configuration matching `@ev-profile/loader`.
   * Absent or `enabled: false` leaves the load identical to current
   * production. No hidden EV defaults.
   */
  ev?: EvCalculationInput;
  backupReserveKwh?: number;
  /**
   * Test-only: skip PVGIS. Production omits this so PV is fetched once
   * and reused for BDEW plus the 27 WPuQ robustness runs.
   */
  getPvForYear?: (year: number) => number[] | Promise<number[]>;
  years?: readonly number[];
  batterySizes?: readonly number[];
  /** Optional progress reporting. Does not change results. */
  onProgress?: CalculationProgressHandler;
  /**
   * Opt-in BDEW H25 Dynamisierung for this run only.
   * Omitted or false keeps the production undynamized household series,
   * including the technical day profiles built from the same series.
   */
  dynamisierungApplied?: boolean;
  /**
   * Extra horizontal SARAH2 year for the selected weather year.
   * Omitted or false leaves the PV and battery result unchanged and skips
   * the additional request. A failed request does not fail this function.
   */
  includeHorizontalSolar?: boolean;
  /**
   * `separate` returns the main result and a continuation for the
   * robustness cohorts. Omit to run them in this call.
   */
  householdRobustness?: "included" | "separate";
};

export type CalculateSpeicherResultOutput = {
  verifiedResult: {
    energy: {
      year: {
        selfConsumptionWithoutStorage: number;
        pvYieldKwhAnnual: number;
      };
    };
    backupReserveKwh?: number;
    batteryModelVersion: typeof BATTERY_MODEL_VERSION;
  };
  speicherGrenz: SpeicherGrenzPayload;
  robustness: WpuqRobustnessPayload | null;
  /** Set when `householdRobustness` is `separate`. Otherwise null. */
  robustnessContinuation: RobustnessContinuation | null;
  /**
   * Wasser/Wasser HP shape sensitivity (24 measured houses). Null when the
   * production run is not Wasser/Wasser. Independent of household robustness.
   */
  wasserWasserRobustness: WwRobustnessPayload | null;
  /**
   * Internal heat-pump selection metadata for later Methodik / report work.
   * Null when no heat-pump component was added. Not customer-facing copy.
   */
  heatPump: HeatPumpCalculationMeta | null;
  /**
   * Per-weather-year EV package metadata. Null when EV is absent/disabled.
   * Does not include 35 040-step profiles.
   */
  ev: EvCalculationMeta | null;
  /**
   * Two civil days at the technical Speichergrenze. Absent from older
   * snapshots. Not an input to annual KPIs or the planning size.
   */
  dayProfiles: TechnicalDayProfiles;
  /**
   * Quarter-hour year from the same includeHourly pass as `dayProfiles`.
   * Server-side only. It is not part of the snapshot and not sent to the browser.
   */
  yearSeries: TechnicalYearSeriesCapture | null;
  /**
   * Combined 15-minute PV series this run actually used, one array per
   * weather year. Server-side only. Not part of the snapshot.
   * Null when the run did not cover the production weather years.
   */
  pvWeather: PvWeatherCapture | null;
  /**
   * Which H25 series this run used. Not written into snapshots yet.
   * The public calculation path does not copy this field.
   */
  householdLoadPipeline: HouseholdLoadPipeline;
  /**
   * Horizontal solar days for the representative weather year.
   * Server-side only. Not part of the snapshot and not sent to the browser.
   * `not-requested` when the caller did not ask for the extra query.
   */
  solarDays: SolarDaysPreparation;
};

/**
 * Compact UI payload from the internal kernel. Omits yearly ledgers,
 * hourly series, and kernel metadata so the free SpeicherGrenze response
 * stays small. The kernel itself is not returned to the browser.
 */
export function toSpeicherGrenzPayload(
  kernel: PhysicalKernelResult
): SpeicherGrenzPayload {
  return {
    batterySizes: kernel.batterySizes,
    average: kernel.average,
    averageBatteryChargedKwh: kernel.averageBatteryChargedKwh,
    averageBatteryDischargedKwh: kernel.averageBatteryDischargedKwh,
    averageDirectPvToHouseholdKwh: kernel.averageDirectPvToHouseholdKwh,
    averageDirectPvToAuxiliaryKwh: kernel.averageDirectPvToAuxiliaryKwh,
    averageBatteryToHouseholdKwh: kernel.averageBatteryToHouseholdKwh,
    averageBatteryToAuxiliaryKwh: kernel.averageBatteryToAuxiliaryKwh,
    averageGridToHouseholdKwh: kernel.averageGridToHouseholdKwh,
    averageGridToAuxiliaryKwh: kernel.averageGridToAuxiliaryKwh,
    averageGridExportKwh: kernel.averageGridExportKwh,
    averageAuxiliaryConsumptionKwh: kernel.averageAuxiliaryConsumptionKwh,
    averageChargeLossKwh: kernel.averageChargeLossKwh,
    averageDischargeLossKwh: kernel.averageDischargeLossKwh,
    averageChargeLossPvToBatteryKwh: kernel.averageChargeLossPvToBatteryKwh,
    averageChargeLossChemicalKwh: kernel.averageChargeLossChemicalKwh,
    averageDischargeLossChemicalKwh: kernel.averageDischargeLossChemicalKwh,
    averageDischargeLossBatteryToAcKwh:
      kernel.averageDischargeLossBatteryToAcKwh,
    averageSocStartKwh: kernel.averageSocStartKwh,
    averageSocEndKwh: kernel.averageSocEndKwh,
    averageSocEndPct: kernel.averageSocEndPct,
    averageEnergyBalanceErrorKwh: kernel.averageEnergyBalanceErrorKwh,
    averageSelfDischargeLossKwh: kernel.averageSelfDischargeLossKwh,
    averageSelfConsumptionWithoutStorageKwh:
      kernel.averageSelfConsumptionWithoutStorageKwh,
    averagePvYieldKwhAnnual: kernel.averagePvYieldKwhAnnual,
    averageLoadKwhAnnual: kernel.averageLoadKwhAnnual,
    ...(kernel.storageFirstEv
      ? {
          storageFirstEv: {
            averageHomeWithoutStorageKwh:
              kernel.storageFirstEv.averageHomeWithoutStorageKwh,
            averageHomeKwh: kernel.storageFirstEv.averageHomeKwh,
          },
        }
      : {}),
    batteryModelVersion: kernel.batteryModelVersion,
  };
}

type IncludedSpeicherResult = CalculateSpeicherResultOutput & {
  robustness: WpuqRobustnessPayload;
  robustnessContinuation: null;
};

type SeparateSpeicherResult = CalculateSpeicherResultOutput & {
  robustness: null;
  robustnessContinuation: RobustnessContinuation;
};

export async function calculateSpeicherResult(
  input: CalculateSpeicherResultInput & { householdRobustness: "separate" },
): Promise<SeparateSpeicherResult>;
export async function calculateSpeicherResult(
  input: CalculateSpeicherResultInput & { householdRobustness?: "included" },
): Promise<IncludedSpeicherResult>;
export async function calculateSpeicherResult(
  input: CalculateSpeicherResultInput,
): Promise<CalculateSpeicherResultOutput> {
  const pvSurfaces = normalizePvSurfacesForSpeicherAction({
    pvSurfaces: input.pvSurfaces,
    pvSystemKwP: input.pvSystemKwP,
    tiltDeg: input.tiltDeg,
    azimuthDeg: input.azimuthDeg,
  });

  const reserveKwh = input.backupReserveKwh ?? 0;
  const years = (input.years ?? DEFAULT_MULTI_YEAR_YEARS).slice();
  const report = input.onProgress;

  const evConfig = resolveEnabledEvConfig(input.ev);
  if (evConfig) {
    preflightEvLoadForYears({ evInput: evConfig, years });
  }

  let getPvForYear = input.getPvForYear;
  if (!getPvForYear) {
    const hourlyByYear = await loadHourlyPvByYear({
      latitude: input.latitude,
      longitude: input.longitude,
      years,
      pvSurfaces,
    });
    const pv15ByYear: Record<number, number[]> = {};
    for (const year of years) {
      const hourly = hourlyByYear[year];
      if (!hourly) {
        throw new Error(`Missing prefetched PV profile for year ${year}`);
      }
      pv15ByYear[year] = adaptPvToTimeStep(hourly, TIME_STEP_HOURS_15);
    }
    getPvForYear = (year: number) => {
      const profile = pv15ByYear[year];
      if (!profile) {
        throw new Error(`Missing expanded PV profile for year ${year}`);
      }
      return profile;
    };
  }
  const capturedPvByYear: Record<number, number[]> = {};
  const readPvForYear = getPvForYear;
  getPvForYear = async (year: number) => {
    const profile = await readPvForYear(year);
    if (!capturedPvByYear[year]) {
      capturedPvByYear[year] = profile;
    }
    return profile;
  };
  await report?.({ stage: "pvgis" });

  const heatPump = resolveProductionHeatPump({
    heatPumpEnabled: input.heatPumpEnabled,
    heatPumpConsumptionKWh: input.heatPumpConsumptionKWh,
    heatPumpTechnology: input.heatPumpTechnology,
    heatPumpDhwService: input.heatPumpDhwService,
    year: years[0] ?? 2019,
  });
  const heatPumpComponent = heatPump?.component ?? null;

  const householdLoadPipeline = householdLoadPipelineFromOption(
    input.dynamisierungApplied
  );
  const dynamisierungApplied =
    householdLoadPipeline === HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1;
  const householdByYear: Record<number, number[]> = {};
  const loadByYear: Record<number, number[]> = {};
  const evComponentByYear: Record<number, LoadComponent> = {};
  const evMetaByYear: Record<number, EvProfileMeta> = {};
  for (const year of years) {
    const household = buildHouseholdLoadForYear(
      year,
      input.annualConsumptionKWh,
      dynamisierungApplied
    );
    householdByYear[year] = household;
    const extras: LoadComponent[] = [];
    if (heatPumpComponent) {
      extras.push(heatPumpComponent);
    }
    loadByYear[year] = mergeHouseholdLoadComponents({
      householdProfile: household,
      householdAnnualKwh: input.annualConsumptionKWh,
      extras,
    });
  }
  await report?.({ stage: "consumption" });

  const evGridOnlyByYear: Record<number, number[]> = {};
  const surplusStrategy = evConfig?.chargingStrategy === "pv-surplus";
  const storageFirst = surplusStrategy && evConfig?.phaseMode != null;
  const storageFirstMeta = new Map<string, EvProfileMeta>();
  const storageFirstProfile = new Map<string, number[]>();
  const surplusYearContext = new Map<number, EvSurplusYearContext>();
  let retainStorageFirstProfiles = false;
  const applyStorageFirstEv = storageFirst
    ? (
        request: {
          year: number;
          usableCapacityKwh: number | null;
          residualKwh: readonly number[];
        },
        retain: boolean
      ) => {
        let preparation = surplusYearContext.get(request.year);
        if (!preparation) {
          preparation = prepareEvSurplusYear({ ...evConfig!, year: request.year });
          surplusYearContext.set(request.year, preparation);
        }
        const resolved = resolveStorageFirstEvAllocation({
          evInput: evConfig!,
          year: request.year,
          residualKwh: request.residualKwh,
          preparation,
        });
        if (retain) {
          const key = `${request.year}:${request.usableCapacityKwh ?? "none"}`;
          storageFirstMeta.set(key, resolved.meta);
          if (retainStorageFirstProfiles) {
            storageFirstProfile.set(key, resolved.profile);
          }
        }
        return {
          surplusKwh: resolved.surplusKwh,
          gridKwh: resolved.gridKwh,
        };
      }
    : undefined;
  const auxiliaryKwhPerStep =
    ((DEFAULT_BATTERY_SPEC.auxiliaryPowerW ?? 0) / 1000) * TIME_STEP_HOURS_15;
  if (evConfig && surplusStrategy && !storageFirst) {
    for (const year of years) {
      const household = householdByYear[year];
      const inflexible = loadByYear[year];
      if (!household || !inflexible) {
        throw new Error(`Missing household profile for year ${year}`);
      }
      const pv = await getPvForYear(year);
      const evForYear = resolveEvSurplusLoadForYear({
        evInput: evConfig,
        year,
        pvKwh: pv,
        inflexibleLoadKwh: inflexible,
        auxiliaryKwhPerStep,
      });
      evComponentByYear[year] = evForYear.component;
      evMetaByYear[year] = evForYear.meta;
      evGridOnlyByYear[year] = evForYear.gridOnlyKwh;
      const extras: LoadComponent[] = [];
      if (heatPumpComponent) {
        extras.push(heatPumpComponent);
      }
      extras.push(evForYear.component);
      loadByYear[year] = mergeHouseholdLoadComponents({
        householdProfile: household,
        householdAnnualKwh: input.annualConsumptionKWh,
        extras,
      });
    }
    await report?.({ stage: "ev" });
  } else if (evConfig) {
    for (const year of years) {
      const household = householdByYear[year];
      if (!household) {
        throw new Error(`Missing household profile for year ${year}`);
      }
      const evForYear = resolveEvLoadComponentForYear({
        evInput: evConfig,
        year,
      });
      evComponentByYear[year] = evForYear.component;
      evMetaByYear[year] = evForYear.meta;
      const extras: LoadComponent[] = [];
      if (heatPumpComponent) {
        extras.push(heatPumpComponent);
      }
      extras.push(evForYear.component);
      loadByYear[year] = mergeHouseholdLoadComponents({
        householdProfile: household,
        householdAnnualKwh: input.annualConsumptionKWh,
        extras,
      });
    }
    await report?.({ stage: "ev" });
  }

  const dispatchEvSurplus = surplusStrategy && !storageFirst
    ? (args: {
        year: number;
        inflexibleLoadKwh: readonly number[];
        pvKwh: readonly number[];
      }) => {
        const resolved = resolveEvSurplusLoadForYear({
          evInput: evConfig!,
          year: args.year,
          pvKwh: args.pvKwh,
          inflexibleLoadKwh: args.inflexibleLoadKwh,
          auxiliaryKwhPerStep,
        });
        return {
          component: resolved.component,
          gridOnlyKwh: resolved.gridOnlyKwh,
        };
      }
    : undefined;

  const getEvForYear = evConfig
    ? (year: number): LoadComponent => {
        const component = evComponentByYear[year];
        if (!component) {
          throw new Error(`Missing EV profile for year ${year}`);
        }
        return component;
      }
    : undefined;

  const kernel = await simulateMultiYearSpeicherGrenz({
    getLoadForYear: (year) => loadByYear[year],
    getPvForYear,
    latitude: input.latitude,
    longitude: input.longitude,
    pvSurfaces: pvSurfaces,
    years,
    batterySizes: input.batterySizes,
    backupReserveKwh: reserveKwh,
    includeHourly: false,
    timeStepHours: TIME_STEP_HOURS_15,
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
    getEvGridOnlyForYear: surplusStrategy && !storageFirst
      ? (year) => {
          const grid = evGridOnlyByYear[year];
          if (!grid) {
            throw new Error(`Missing EV grid top-up for year ${year}`);
          }
          return grid;
        }
      : undefined,
    applyStorageFirstEv: applyStorageFirstEv
      ? (request) => applyStorageFirstEv(request, true)
      : undefined,
  });
  await report?.({ stage: "physics" });

  const dcSizing = deriveDcFullCycleTechnicalSize({
    batterySizes: kernel.batterySizes,
    averageBatteryDischargedKwh: kernel.averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh:
      kernel.averageDischargeLossBatteryToAcKwh,
  });
  const bdewTechnicalSizeKwh = dcSizing.technicalSizeKwh;
  const planningSizeKwh = deriveRecommendedPlanningSize(bdewTechnicalSizeKwh);
  const energyCapacity = resolveReportedEnergyCapacity({
    sizingMethodology: "dc-full-cycles",
    recommendedTechnicalSize: bdewTechnicalSizeKwh,
    recommendedPlanningSize: planningSizeKwh,
    batterySizes: kernel.batterySizes,
  });

  retainStorageFirstProfiles = true;

  const yearDetail = await captureTechnicalYearDetail({
    kernel,
    technicalCapacityKwh: energyCapacity.capacityKwh,
    backupReserveKwh: reserveKwh,
    latitude: input.latitude,
    longitude: input.longitude,
    getLoadForYear: (year) => {
      const load = loadByYear[year];
      if (!load) {
        throw new Error(`Missing merged load profile for year ${year}`);
      }
      return load;
    },
    getPvForYear: (year) => {
      const profile = capturedPvByYear[year];
      if (!profile) {
        throw new Error(`Missing captured PV profile for year ${year}`);
      }
      return profile;
    },
    getEvGridOnlyForYear:
      surplusStrategy && !storageFirst
        ? (year) => evGridOnlyByYear[year]
        : undefined,
    applyStorageFirstEv: applyStorageFirstEv
      ? (request) => applyStorageFirstEv(request, true)
      : undefined,
    addEvToDisplayedLoad: storageFirst,
    getLoadComponentsForYear: (year) => {
      const household = householdByYear[year];
      if (!household) {
        throw new Error(`Missing household profile for year ${year}`);
      }
      let evKwh: number[] | null = null;
      if (storageFirst) {
        const stored = storageFirstProfile.get(
          `${year}:${energyCapacity.capacityKwh}`
        );
        if (!stored) {
          throw new Error(`Missing EV surplus profile for year ${year}`);
        }
        evKwh = stored;
      } else if (evConfig) {
        const evComponent = evComponentByYear[year];
        if (!evComponent) {
          throw new Error(`Missing EV profile for year ${year}`);
        }
        evKwh = evComponent.profile;
      }
      return {
        householdKwh: household,
        heatPumpKwh: heatPumpComponent?.profile ?? null,
        evKwh,
      };
    },
  });

  const solarDaysPromise: Promise<SolarDaysPreparation> =
    input.includeHorizontalSolar === true
      ? prepareHorizontalSolarDays({
          latitude: input.latitude,
          longitude: input.longitude,
          weatherYear:
            yearDetail.profiles.status === "ready"
              ? yearDetail.profiles.weatherYear
              : null,
        })
      : Promise.resolve({ status: "not-requested" });

  const runWwRobustness =
    heatPump?.meta.resolvedTechnology === "wasserwasser" &&
    typeof input.heatPumpConsumptionKWh === "number" &&
    input.heatPumpConsumptionKWh > 0;
  const separateRobustness = input.householdRobustness === "separate";
  const reportedEnergyCapacityKwh = energyCapacity.availableInSweep
    ? energyCapacity.capacityKwh
    : null;

  const robustness = separateRobustness
    ? null
    : await runWpuqHouseholdRobustness({
        householdAnnualKwh: input.annualConsumptionKWh,
        heatPumpComponent,
        getEvForYear: surplusStrategy ? undefined : getEvForYear,
        dispatchEvSurplus,
        applyStorageFirstEv: applyStorageFirstEv
          ? (request) => applyStorageFirstEv(request, false)
          : undefined,
        getPvForYear,
        bdewTechnicalSizeKwh,
        energyCapacityKwh: reportedEnergyCapacityKwh,
        years,
        batterySizes: input.batterySizes,
        backupReserveKwh: reserveKwh,
        onHouseholdComplete: async (completed, total) => {
          await report?.({ stage: "smartmeter", completed, total });
        },
      });

  const wasserWasserRobustness =
    separateRobustness || !runWwRobustness
      ? null
      : await runWpuqWasserWasserRobustness({
        householdAnnualKwh: input.annualConsumptionKWh,
        heatPumpAnnualKwh: input.heatPumpConsumptionKWh!,
        getHouseholdForYear: (year) => {
          const household = householdByYear[year];
          if (!household) {
            throw new Error(`Missing household profile for year ${year}`);
          }
          return household;
        },
        getEvForYear: surplusStrategy ? undefined : getEvForYear,
        dispatchEvSurplus,
        applyStorageFirstEv: applyStorageFirstEv
          ? (request) => applyStorageFirstEv(request, false)
          : undefined,
        getPvForYear,
        productionTechnicalSizeKwh: bdewTechnicalSizeKwh,
        energyCapacityKwh: reportedEnergyCapacityKwh,
        years,
        batterySizes: input.batterySizes,
        backupReserveKwh: reserveKwh,
        onProfileComplete: async (completed, total) => {
          await report?.({ stage: "wwprofiles", completed, total });
        },
      });

  const robustnessContinuation: RobustnessContinuation | null = separateRobustness
    ? {
        batchSize: ROBUSTNESS_BATCH_HOUSES,
        householdCount: WPUQ_COHORT_SIZE,
        wasserWasserCount: runWwRobustness ? WPUQ_WW_ROBUSTNESS_SIZE : 0,
        bdewTechnicalSizeKwh,
        energyCapacityKwh: reportedEnergyCapacityKwh,
        productionTechnicalSizeKwh: runWwRobustness ? bdewTechnicalSizeKwh : null,
      }
    : null;

  const solarDays = await solarDaysPromise;
  const productionYears = DEFAULT_MULTI_YEAR_YEARS;
  const capturedAllProductionYears =
    years.length === productionYears.length &&
    years.every((year, index) => year === productionYears[index]);
  let pvWeather: PvWeatherCapture | null = null;
  if (
    capturedAllProductionYears &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude)
  ) {
    const seriesByYear: Record<number, number[]> = {};
    let complete = true;
    for (const year of years) {
      const series = capturedPvByYear[year];
      if (!series || series.length !== STEPS_PER_NON_LEAP_YEAR_15) {
        complete = false;
        break;
      }
      seriesByYear[year] = series;
    }
    if (complete) {
      pvWeather = {
        weatherDatabase: DEFAULT_WEATHER_DATABASE,
        latitude: input.latitude,
        longitude: input.longitude,
        surfaceCount: pvSurfaces.length,
        seriesByYear,
      };
    }
  }

  const verifiedResult: CalculateSpeicherResultOutput["verifiedResult"] = {
    energy: {
      year: {
        selfConsumptionWithoutStorage:
          kernel.averageSelfConsumptionWithoutStorageKwh,
        pvYieldKwhAnnual: kernel.averagePvYieldKwhAnnual,
      },
    },
    batteryModelVersion: kernel.batteryModelVersion,
    ...(reserveKwh > 0 ? { backupReserveKwh: reserveKwh } : {}),
  };

  function buildStorageFirstEvMeta(): EvCalculationMeta {
    const outsideSweep =
      energyCapacity.capacityKwh > 0 && !energyCapacity.availableInSweep;
    const reference =
      !outsideSweep && energyCapacity.capacityKwh > 0
        ? energyCapacity.capacityKwh
        : outsideSweep
          ? energyCapacity.capacityKwh
          : null;
    const byYear: Record<number, EvProfileMeta> = {};
    let homeWithout = 0;
    for (const year of years) {
      const meta = storageFirstMeta.get(
        `${year}:${outsideSweep ? "none" : reference ?? "none"}`,
      );
      const without = storageFirstMeta.get(`${year}:none`);
      if (!meta || !without || !evConfig) {
        throw new Error(`Missing EV surplus metadata for year ${year}`);
      }
      byYear[year] = meta;
      homeWithout += without.homeChargedKwh;
    }
    return buildEvCalculationMeta(byYear, years, evConfig!, {
      averageHomeWithoutStorageKwh: homeWithout / years.length,
      referenceStorageKwh: reference,
      referenceStorageSimulated: !outsideSweep,
    });
  }

  return {
    verifiedResult,
    speicherGrenz: toSpeicherGrenzPayload(kernel),
    robustness,
    robustnessContinuation,
    wasserWasserRobustness,
    heatPump: heatPump?.meta ?? null,
    ev: storageFirst
      ? buildStorageFirstEvMeta()
      : evConfig
        ? buildEvCalculationMeta(evMetaByYear, years, evConfig)
        : null,
    dayProfiles: yearDetail.profiles,
    yearSeries: yearDetail.series,
    pvWeather,
    householdLoadPipeline,
    solarDays,
  };
}
