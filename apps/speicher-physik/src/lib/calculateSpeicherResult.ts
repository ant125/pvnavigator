import "server-only";

import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import {
  adaptPvToTimeStep,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  loadHourlyPvByYear,
  simulateMultiYearSpeicherGrenz,
} from "@/lib/multiYearSimulation";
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
  type EvCalculationInput,
  type EvCalculationMeta,
  type EvProfileMeta,
} from "@/load/resolveEvLoadComponent";
import {
  mergeHouseholdLoadComponents,
  type LoadComponent,
} from "@/load/merge";
import type { PvSurfaceInput } from "@/app/(speicher)/types/speicher";
import { deriveDcFullCycleTechnicalSize, deriveRecommendedPlanningSize, resolveReportedEnergyCapacity } from "@/lib/speicherRecommendation";
import { runWpuqHouseholdRobustness } from "@/lib/wpuqRobustness";
import type { WpuqRobustnessPayload } from "@/lib/wpuqRobustnessStats";
import { runWpuqWasserWasserRobustness } from "@/lib/wpuqWwRobustness";
import type { WwRobustnessPayload } from "@/lib/wpuqWwRobustnessStats";
import type { CalculationProgressHandler } from "@/lib/calculationProgress";
import {
  prepareHorizontalSolarDays,
  type SolarDaysPreparation,
} from "@/lib/prepareHorizontalSolarDays";
import {
  BATTERY_MODEL_VERSION,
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
  robustness: WpuqRobustnessPayload;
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
    batteryModelVersion: kernel.batteryModelVersion,
  };
}

export async function calculateSpeicherResult(
  input: CalculateSpeicherResultInput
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

  if (evConfig) {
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
    getLoadComponentsForYear: (year) => {
      const household = householdByYear[year];
      if (!household) {
        throw new Error(`Missing household profile for year ${year}`);
      }
      let evKwh: number[] | null = null;
      if (evConfig) {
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

  const robustness = await runWpuqHouseholdRobustness({
    householdAnnualKwh: input.annualConsumptionKWh,
    heatPumpComponent,
    getEvForYear,
    getPvForYear,
    bdewTechnicalSizeKwh,
    energyCapacityKwh: energyCapacity.availableInSweep
      ? energyCapacity.capacityKwh
      : null,
    years,
    batterySizes: input.batterySizes,
    backupReserveKwh: reserveKwh,
    onHouseholdComplete: async (completed, total) => {
      await report?.({ stage: "smartmeter", completed, total });
    },
  });

  const runWwRobustness =
    heatPump?.meta.resolvedTechnology === "wasserwasser" &&
    typeof input.heatPumpConsumptionKWh === "number" &&
    input.heatPumpConsumptionKWh > 0;

  const wasserWasserRobustness = runWwRobustness
    ? await runWpuqWasserWasserRobustness({
        householdAnnualKwh: input.annualConsumptionKWh,
        heatPumpAnnualKwh: input.heatPumpConsumptionKWh!,
        getHouseholdForYear: (year) => {
          const household = householdByYear[year];
          if (!household) {
            throw new Error(`Missing household profile for year ${year}`);
          }
          return household;
        },
        getEvForYear,
        getPvForYear,
        productionTechnicalSizeKwh: bdewTechnicalSizeKwh,
        energyCapacityKwh: energyCapacity.availableInSweep
          ? energyCapacity.capacityKwh
          : null,
        years,
        batterySizes: input.batterySizes,
        backupReserveKwh: reserveKwh,
        onProfileComplete: async (completed, total) => {
          await report?.({ stage: "wwprofiles", completed, total });
        },
      })
    : null;

  const solarDays = await solarDaysPromise;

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

  return {
    verifiedResult,
    speicherGrenz: toSpeicherGrenzPayload(kernel),
    robustness,
    wasserWasserRobustness,
    heatPump: heatPump?.meta ?? null,
    ev: evConfig ? buildEvCalculationMeta(evMetaByYear, years, evConfig) : null,
    dayProfiles: yearDetail.profiles,
    yearSeries: yearDetail.series,
    householdLoadPipeline,
    solarDays,
  };
}
