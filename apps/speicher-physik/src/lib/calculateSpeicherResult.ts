import "server-only";

import {
  requireZeroStorageBaselineLoadKwh,
  type ZeroStorageBaselineVersion,
} from "./zeroStorageBaseline";
import { STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";
import {
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  resolvePvgisRoofFetchConcurrency,
} from "@/lib/multiYearSimulation";
import {
  prepareScenario,
  runScenarioKernel,
  type ScenarioStage,
} from "@energy-simulation/core";
import type { PvWeatherCapture } from "@/lib/pvWeatherArtifact";
import type {
  HeatPumpCalculationMeta,
  HeatPumpDhwService,
  HeatPumpTechnologyProduction,
} from "@/load/resolveHeatPumpLoadComponent";
import {
  buildEvCalculationMeta,
  type EvCalculationInput,
  type EvCalculationMeta,
  type EvProfileMeta,
} from "@/load/resolveEvLoadComponent";
import type { PvSurfaceInput } from "@/app/(speicher)/types/speicher";
import {
  deriveDcFullCycleTechnicalSize,
  deriveRecommendedInitialCapacityKwh,
  requireBackupReserveKwh,
  resolveReportedEnergyCapacity,
  SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
} from "@/lib/speicherRecommendation";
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
  type PhysicalKernelResult,
  type StoredBatteryModelVersion,
} from "../../../../packages/pv-core";
import {
  captureTechnicalYearDetail,
  type TechnicalDayProfiles,
  type TechnicalYearSeriesCapture,
} from "@/lib/technicalDayProfiles";
import {
  householdLoadPipelineFromOption,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";

/** App progress events for the shared scenario stages (order unchanged). */
const SCENARIO_STAGE_TO_PROGRESS = {
  pv: "pvgis",
  load: "consumption",
  ev: "ev",
} as const satisfies Record<ScenarioStage, string>;

export type {
  EvCalculationInput,
  EvCalculationMeta,
} from "@/load/resolveEvLoadComponent";

/**
 * C1 sizing basis: the same capacity sweep without backup reserve, reduced
 * to the two maps the C250 rule reads. Not a physical result of the battery
 * with reserve; energy figures always come from the main sweep.
 */
export type TechnicalSizingSweep = {
  backupReserveKwh: 0;
  batterySizes: number[];
  averageBatteryDischargedKwh: Record<number, number>;
  averageDischargeLossBatteryToAcKwh: Record<number, number>;
};

export type SpeicherGrenzPayload = {
  /** Capacities of the main sweep, simulated with the selected reserve. */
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
  /**
   * Reserve maintenance (battery model ≥ 1.3.0; absent on earlier reports,
   * which then did not maintain the reserve). Purchased electricity for the
   * reserve is NOT part of `averageGridToHouseholdKwh` and not household
   * consumption; it is a separate meter import.
   */
  averageGridToReserveKwh?: Record<number, number>;
  averagePvToReserveKwh?: Record<number, number>;
  averageReserveRestoredStoredKwh?: Record<number, number>;
  averageReserveChargeLossKwh?: Record<number, number>;
  averageReserveDeficitEndKwh?: Record<number, number>;
  averageSelfConsumptionWithoutStorageKwh: number;
  averagePvYieldKwhAnnual: number;
  averageLoadKwhAnnual: number;
  /**
   * Load of the case without storage. Present only for EV-first
   * PV-Überschussladen (baseline v3), where the car is planned without a
   * battery system. Pair `averageSelfConsumptionWithoutStorageKwh` with this
   * load when present, otherwise with `averageLoadKwhAnnual`.
   */
  averageLoadWithoutStorageKwhAnnual?: number;
  /**
   * PV-Überschussladen. `averageLoadKwhAnnual` is the inflexible load.
   * Home charging is stored per capacity, including the case without storage.
   */
  storageFirstEv?: {
    averageHomeWithoutStorageKwh: number;
    averageHomeKwh: Record<number, number>;
  };
  batteryModelVersion: StoredBatteryModelVersion;
  /**
   * Present only when a backup reserve > 0 was selected and the run used
   * sizing rule `dc-full-cycles-reserve-additive-v1`. Without a reserve the
   * main sweep is the sizing basis. Absent on reports before that rule.
   */
  technicalSizingSweep?: TechnicalSizingSweep;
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
   * Controls which H25 household series this run uses.
   * Product default (omit / true): `h25-dynamized-v1` via
   * {@link householdLoadPipelineFromOption}.
   * Explicit `false`: historical undynamized series.
   * Snapshot reads stay separate: a missing stored token remains undynamized.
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
    batteryModelVersion: StoredBatteryModelVersion;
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
  /**
   * 0 kWh baseline rule. Present only for EV-first PV-Überschussladen
   * computed with the grid-only rule (from the main kernel run).
   */
  zeroStorageBaselineVersion?: ZeroStorageBaselineVersion;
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
    averageGridToReserveKwh: kernel.averageGridToReserveKwh,
    averagePvToReserveKwh: kernel.averagePvToReserveKwh,
    averageReserveRestoredStoredKwh: kernel.averageReserveRestoredStoredKwh,
    averageReserveChargeLossKwh: kernel.averageReserveChargeLossKwh,
    averageReserveDeficitEndKwh: kernel.averageReserveDeficitEndKwh,
    averageSelfConsumptionWithoutStorageKwh:
      kernel.averageSelfConsumptionWithoutStorageKwh,
    averagePvYieldKwhAnnual: kernel.averagePvYieldKwhAnnual,
    averageLoadKwhAnnual: kernel.averageLoadKwhAnnual,
    ...(kernel.averageLoadWithoutStorageKwhAnnual !== undefined
      ? {
          averageLoadWithoutStorageKwhAnnual: requireZeroStorageBaselineLoadKwh(
            kernel.averageLoadWithoutStorageKwhAnnual,
          ),
        }
      : {}),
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

export function toTechnicalSizingSweep(
  kernel: PhysicalKernelResult
): TechnicalSizingSweep {
  return {
    backupReserveKwh: 0,
    batterySizes: kernel.batterySizes,
    averageBatteryDischargedKwh: kernel.averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh:
      kernel.averageDischargeLossBatteryToAcKwh,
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
  const reserveKwh = requireBackupReserveKwh(input.backupReserveKwh);
  const report = input.onProgress;

  // Shared scenario preparation (B4: @energy-simulation/core). Stage names
  // and their order are unchanged; mapping to app progress events stays here.
  const scenario = await prepareScenario({
    annualConsumptionKWh: input.annualConsumptionKWh,
    pvSystemKwP: input.pvSystemKwP,
    latitude: input.latitude,
    longitude: input.longitude,
    tiltDeg: input.tiltDeg,
    azimuthDeg: input.azimuthDeg,
    pvSurfaces: input.pvSurfaces,
    heatPumpEnabled: input.heatPumpEnabled,
    heatPumpConsumptionKWh: input.heatPumpConsumptionKWh,
    heatPumpTechnology: input.heatPumpTechnology,
    heatPumpDhwService: input.heatPumpDhwService,
    ev: input.ev,
    years: input.years,
    getPvForYear: input.getPvForYear,
    householdLoadPipeline: householdLoadPipelineFromOption(
      input.dynamisierungApplied
    ),
    pvgisRoofFetchConcurrency: input.getPvForYear
      ? undefined
      : resolvePvgisRoofFetchConcurrency(),
    onStage: report
      ? async (stage) => {
          await report({ stage: SCENARIO_STAGE_TO_PROGRESS[stage] });
        }
      : undefined,
  });
  const {
    years,
    pvSurfaces,
    evConfig,
    heatPump,
    householdLoadPipeline,
    householdByYear,
    loadByYear,
    evComponentByYear,
    evMetaByYear,
    evGridOnlyByYear,
    capturedPvByYear,
    getPvForYear,
    surplusStrategy,
    storageFirst,
    dispatchEvSurplus,
    getEvForYear,
  } = scenario;
  const heatPumpComponent = heatPump?.component ?? null;
  const storageFirstMeta =
    scenario.storageFirstEv?.meta ?? new Map<string, EvProfileMeta>();
  const storageFirstProfile =
    scenario.storageFirstEv?.profiles ?? new Map<string, number[]>();
  const applyStorageFirstEv = scenario.storageFirstEv?.apply;

  const kernel = await runScenarioKernel(scenario, {
    batterySizes: input.batterySizes,
    backupReserveKwh: reserveKwh,
    retainStorageFirst: true,
  });
  // C1: the technical Speichergrenze is determined without backup reserve.
  // With a reserve, the same prepared scenario (PV and load reused, no
  // further PVGIS request) is simulated once more at R = 0. That run keeps
  // no storage-first state, so EV metadata and day profiles stay those of
  // the battery with reserve. Without a reserve the main sweep is the basis.
  const sizingKernel =
    reserveKwh > 0
      ? await runScenarioKernel(scenario, {
          batterySizes: input.batterySizes,
          backupReserveKwh: 0,
          retainStorageFirst: false,
        })
      : kernel;
  await report?.({ stage: "physics" });

  const dcSizing = deriveDcFullCycleTechnicalSize({
    batterySizes: sizingKernel.batterySizes,
    averageBatteryDischargedKwh: sizingKernel.averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh:
      sizingKernel.averageDischargeLossBatteryToAcKwh,
  });
  const bdewTechnicalSizeKwh = dcSizing.technicalSizeKwh;
  const planningSizeKwh = deriveRecommendedInitialCapacityKwh({
    technicalSizeKwh: bdewTechnicalSizeKwh,
    backupReserveKwh: reserveKwh,
  });
  const energyCapacity = resolveReportedEnergyCapacity({
    sizingMethodology: "dc-full-cycles",
    recommendedTechnicalSize: bdewTechnicalSizeKwh,
    recommendedPlanningSize: planningSizeKwh,
    batterySizes: kernel.batterySizes,
  });

  scenario.storageFirstEv?.retainProfiles();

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
    getEvFirstWithoutStorageForYear: scenario.getEvFirstWithoutStorageForYear,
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
        reserveTreatment: "reserve-additive",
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
        reserveTreatment: "reserve-additive",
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
        householdLoadPipeline,
        sizingRule: SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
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
    speicherGrenz: {
      ...toSpeicherGrenzPayload(kernel),
      ...(reserveKwh > 0
        ? { technicalSizingSweep: toTechnicalSizingSweep(sizingKernel) }
        : {}),
    },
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
    ...(kernel.zeroStorageBaselineVersion
      ? { zeroStorageBaselineVersion: kernel.zeroStorageBaselineVersion }
      : {}),
  };
}
