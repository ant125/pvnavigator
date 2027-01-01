/**
 * Canonical Speicherwert job input (format speicherwert-job-input/v1).
 *
 * The scenario is the stored SPEICHERGRENZE input verbatim (`sourceInput`,
 * checked for jsonb equality by create_speicherwert_job) plus the stored
 * household-load pipeline token and the PV location (taken from the stored
 * source PV document; v1 has no other location source). Simulation parameters
 * and the full battery spec are recorded so a ledger can be reproduced and
 * model drift is detected before any chunk runs. `simulation.buildId` pins the
 * job to the build that computes it (B11); being part of the job input, it is
 * part of the job identity (job_input_sha256).
 */
import {
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "@pv-core/calculations";
import {
  DEFAULT_OPERATING_YEARS,
  isEvFirstPvSurplusInput,
  requireHouseholdLoadPipeline,
  SOURCE_REUSE_POLICY_V1,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  type EvCalculationInput,
  type PrepareScenarioInput,
  type ScenarioPvSurface,
  evFirstLoadDifferenceLimitKwh,
} from "@energy-simulation/core";
import { PV_WEATHER_FORMAT_VERSION } from "@energy-simulation/core/pvWeatherFormat";
import { sortedJson } from "./payloadCodec";
import { capacityCurveById, type LedgerExpectation } from "./ledger";
import { assertSimulationBuildId } from "./buildId";

export const JOB_INPUT_FORMAT = "speicherwert-job-input/v1" as const;
/** Locked recommendation (B7): three five-year chunks. */
export const DEFAULT_CHUNK_OPERATING_YEARS = 5;

export class SpeicherwertJobInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpeicherwertJobInputError";
  }
}

export type SourceCalculationRow = {
  id: string;
  product_key?: unknown;
  input: unknown;
  result_snapshot: unknown;
  result_schema_version: unknown;
  battery_model_version: unknown;
};

/** v1: only the PV profile stored with the source calculation. */
export type JobPvChoice = { source: "source-calculation"; sha256: string };

export type LocationProvenance = "source-pv-weather";

/**
 * Baseline version recorded in a job. EV-first jobs carry the current rule v3.
 * Every other charging mode has one unchanged baseline and no marker in its
 * ledger; those jobs keep the value v2 they have always recorded, so their
 * input digest, and with it the reuse of completed evaluations, is unaffected
 * by the EV-first correction.
 */
export function jobZeroStorageBaselineVersion(sourceInput: Record<string, unknown>): string {
  return isEvFirstPvSurplusInput(sourceInput.ev)
    ? ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY
    : ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY;
}

export type SpeicherwertJobInput = {
  formatVersion: typeof JOB_INPUT_FORMAT;
  sourceCalculationId: string;
  sourceReusePolicyId: typeof SOURCE_REUSE_POLICY_V1.id;
  scenario: {
    sourceInput: Record<string, unknown>;
    householdLoadPipeline: string;
    latitude: number;
    longitude: number;
    locationProvenance: LocationProvenance;
  };
  simulation: {
    /** Simulation build that computes the ledger (resolveSimulationBuildId). */
    buildId: string;
    batteryModelVersion: string;
    zeroStorageBaselineVersion: string;
    batterySpec: Record<string, unknown>;
    operatingYears: number[];
    weatherYears: number[];
    capacityCurveId: string;
    capacitySampling: string;
    backupReserveKwh: number;
    chunkOperatingYears: number;
    nominalCapacitiesKwh: number[];
  };
  pv: JobPvChoice & { formatVersion: typeof PV_WEATHER_FORMAT_VERSION; weatherDatabase: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SpeicherwertJobInputError(`${label} is not a finite number`);
  }
  return value;
}

export type BuildJobInputArgs = {
  source: SourceCalculationRow;
  latitude: number;
  longitude: number;
  locationProvenance: LocationProvenance;
  pv: JobPvChoice;
  simulationBuildId: string;
  nominalCapacitiesKwh?: readonly number[];
  capacityCurveId?: string;
  chunkOperatingYears?: number;
};

export function buildJobInput(args: BuildJobInputArgs): SpeicherwertJobInput {
  const { source } = args;
  if (!isRecord(source.input) || !isRecord(source.result_snapshot)) {
    throw new SpeicherwertJobInputError("Source calculation has no input or snapshot");
  }
  const latitude = finiteNumber(args.latitude, "latitude");
  const longitude = finiteNumber(args.longitude, "longitude");
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new SpeicherwertJobInputError("Coordinates out of range");
  }
  assertSimulationBuildId(args.simulationBuildId);
  const curve = capacityCurveById(args.capacityCurveId ?? USABLE_CAPACITY_LINEAR_100_80_70_V1.id);
  const reserve = source.input.backupReserveKwh ?? 0;
  const backupReserveKwh = finiteNumber(reserve, "backupReserveKwh");
  if (backupReserveKwh < 0) throw new SpeicherwertJobInputError("backupReserveKwh < 0");
  const capacities = (args.nominalCapacitiesKwh ?? DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH).slice();
  capacities.forEach((c, i) => {
    finiteNumber(c, "nominal capacity");
    if (c <= 0 || (i > 0 && c <= capacities[i - 1])) {
      throw new SpeicherwertJobInputError("Nominal capacities must be positive and ascending");
    }
  });
  const chunk = args.chunkOperatingYears ?? DEFAULT_CHUNK_OPERATING_YEARS;
  if (!Number.isInteger(chunk) || chunk < 1 || chunk > 15) {
    throw new SpeicherwertJobInputError("chunkOperatingYears must be an integer 1–15");
  }
  return {
    formatVersion: JOB_INPUT_FORMAT,
    sourceCalculationId: source.id,
    sourceReusePolicyId: SOURCE_REUSE_POLICY_V1.id,
    scenario: {
      sourceInput: source.input,
      householdLoadPipeline: requireHouseholdLoadPipeline(source.result_snapshot.householdLoadPipeline),
      latitude,
      longitude,
      locationProvenance: args.locationProvenance,
    },
    simulation: {
      buildId: args.simulationBuildId,
      batteryModelVersion: BATTERY_MODEL_VERSION,
      zeroStorageBaselineVersion: jobZeroStorageBaselineVersion(source.input),
      batterySpec: { ...DEFAULT_BATTERY_SPEC },
      operatingYears: DEFAULT_OPERATING_YEARS.slice(),
      weatherYears: DEFAULT_MULTI_YEAR_YEARS.slice(),
      capacityCurveId: curve.id,
      capacitySampling: curve.sampling,
      backupReserveKwh,
      chunkOperatingYears: chunk,
      nominalCapacitiesKwh: capacities,
    },
    pv: {
      ...args.pv,
      formatVersion: PV_WEATHER_FORMAT_VERSION,
      weatherDatabase: DEFAULT_WEATHER_DATABASE,
    },
  };
}

/**
 * Refuses to compute with a job whose recorded model differs from the code
 * that would run it (battery model, spec, baseline rule, weather years).
 */
export function assertJobInputRunnable(jobInput: SpeicherwertJobInput): void {
  if (jobInput.formatVersion !== JOB_INPUT_FORMAT) {
    throw new SpeicherwertJobInputError(`Unknown job input format ${String(jobInput.formatVersion)}`);
  }
  const sim = jobInput.simulation;
  if (sim.batteryModelVersion !== BATTERY_MODEL_VERSION) {
    throw new SpeicherwertJobInputError(
      `Job battery model ${sim.batteryModelVersion} ≠ code ${BATTERY_MODEL_VERSION}`,
    );
  }
  if (sortedJson(sim.batterySpec) !== sortedJson({ ...DEFAULT_BATTERY_SPEC })) {
    throw new SpeicherwertJobInputError("Job battery spec differs from the code");
  }
  if (sim.zeroStorageBaselineVersion !== jobZeroStorageBaselineVersion(jobInput.scenario.sourceInput)) {
    throw new SpeicherwertJobInputError("Job zero-storage baseline version differs from the code");
  }
  if (sortedJson(sim.weatherYears) !== sortedJson(DEFAULT_MULTI_YEAR_YEARS.slice())) {
    throw new SpeicherwertJobInputError("Job weather years differ from the production years");
  }
  capacityCurveById(sim.capacityCurveId);
  const reserve = jobInput.scenario.sourceInput.backupReserveKwh ?? 0;
  if (!Object.is(reserve, sim.backupReserveKwh)) {
    throw new SpeicherwertJobInputError("Job reserve differs from the frozen source input");
  }
}

/** Stored SPEICHERGRENZE input → shared scenario input (same mapping as calculateSpeicherResult). */
export function scenarioInputFromJob(
  jobInput: SpeicherwertJobInput,
  getPvForYear: PrepareScenarioInput["getPvForYear"],
): PrepareScenarioInput {
  const s = jobInput.scenario.sourceInput;
  return {
    annualConsumptionKWh: finiteNumber(s.annualConsumptionKWh, "annualConsumptionKWh"),
    pvSystemKwP: finiteNumber(s.pvSystemKwP, "pvSystemKwP"),
    latitude: jobInput.scenario.latitude,
    longitude: jobInput.scenario.longitude,
    tiltDeg: finiteNumber(s.tiltDeg, "tiltDeg"),
    azimuthDeg: finiteNumber(s.azimuthDeg, "azimuthDeg"),
    pvSurfaces: s.pvSurfaces as readonly ScenarioPvSurface[] | undefined,
    heatPumpEnabled: s.heatPumpEnabled as boolean | undefined,
    heatPumpConsumptionKWh: s.heatPumpConsumptionKWh as number | undefined,
    heatPumpTechnology: s.heatPumpTechnology as PrepareScenarioInput["heatPumpTechnology"],
    heatPumpDhwService: s.heatPumpDhwService as PrepareScenarioInput["heatPumpDhwService"],
    ev: s.ev as EvCalculationInput | undefined,
    years: jobInput.simulation.weatherYears.slice(),
    getPvForYear,
    householdLoadPipeline: requireHouseholdLoadPipeline(jobInput.scenario.householdLoadPipeline),
  };
}

export function ledgerExpectationFromJob(
  jobInput: SpeicherwertJobInput,
  evFirst: boolean,
  operatingYears: readonly number[] = jobInput.simulation.operatingYears,
): LedgerExpectation {
  const sim = jobInput.simulation;
  return {
    operatingYears,
    weatherYears: sim.weatherYears,
    nominalCapacitiesKwh: sim.nominalCapacitiesKwh,
    capacityCurveId: sim.capacityCurveId,
    capacitySampling: sim.capacitySampling,
    batteryModelVersion: sim.batteryModelVersion,
    backupReserveKwh: sim.backupReserveKwh,
    evFirst,
    zeroStorageBaselineVersion: sim.zeroStorageBaselineVersion,
    evFirstLoadDifferenceLimitKwh:
      evFirst && sim.zeroStorageBaselineVersion === ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY
        ? evFirstLoadDifferenceLimitKwh(jobInput.scenario.sourceInput.ev)
        : null,
  };
}
