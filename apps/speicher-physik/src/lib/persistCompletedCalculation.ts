import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import type { HouseholdCalculationPayload } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import {
  recordCompletedCalculation,
  type CalculationAddress,
  type RecordOutcome,
} from "@/lib/calculationAccess";
import { deriveSpeicherBusinessMetrics } from "@/lib/deriveSpeicherBusinessMetrics";
import type { FrozenReportAttribution } from "@/lib/reportAttribution";
import { requireHouseholdLoadPipeline } from "@/lib/householdLoadPipeline";
import { ZERO_STORAGE_BASELINE_SNAPSHOT_KEY } from "@/lib/zeroStorageBaseline";
import {
  PLANNING_REMAINING_CAPACITY_FRACTION,
  SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
  type SizingRuleId,
} from "@/lib/speicherRecommendation";
import {
  CAPACITY_SWEEP_ID,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
} from "../../../../packages/pv-core";

export const SPEICHER_GRENZE_PRODUCT_KEY = "speicher_grenze";
export const SPEICHER_GRENZE_INPUT_SCHEMA_VERSION = "speicher-grenze-input/v1";
export const SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V1 =
  "speicher-grenze-result/v1";
export const SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V2 =
  "speicher-grenze-result/v2";
export const SPEICHER_GRENZE_RESULT_SCHEMA_VERSION = "speicher-grenze-result/v3";

export type FrozenSpeicherPresentation = {
  recommendedTechnicalSize: number;
  recommendedPlanningSize: number;
  /** Usable capacity whose stored energy figures were read. Absent on v2. */
  energyKpiCapacityKwh?: number;
  /**
   * v3: `dc-full-cycles-v1` (reserve inside the sizing sweep) on reports
   * before C1, `dc-full-cycles-reserve-additive-v1` afterwards.
   */
  sizingRule?: SizingRuleId;
  planningRemainingFraction?: number;
  /**
   * Investigated usable-capacity sweep of a new calculation.
   * Absent on stored reports calculated before usable-kwh-3-30-v1.
   */
  capacitySweepId?: string;
};

export type CompletedCalculationInsert = {
  user_id: string;
  product_key: string;
  name: string;
  input: Record<string, unknown>;
  result_snapshot: Record<string, unknown>;
  input_schema_version: string;
  result_schema_version: string;
  battery_model_version: string;
  summary_address: string | null;
  summary_pv_kwp: number;
  summary_consumption_kwh: number;
};

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function calculationName(displayAddress: string): string {
  const trimmed = displayAddress.trim();
  return trimmed.length > 0 ? trimmed : "SPEICHERGRENZE";
}

function evEnabledFromInput(input: HouseholdCalculationInput): boolean {
  return input.ev?.enabled === true;
}

export function freezeSpeicherPresentation(args: {
  input: HouseholdCalculationInput;
  payload: HouseholdCalculationPayload;
}): FrozenSpeicherPresentation {
  const metrics = deriveSpeicherBusinessMetrics({
    verifiedResult: args.payload.verifiedResult,
    speicherGrenz: args.payload.speicherGrenz,
    annualConsumptionKwh: args.input.annualConsumptionKWh,
    heatPumpEnabled: args.input.heatPumpEnabled,
    heatPumpConsumptionKwh: args.input.heatPumpConsumptionKWh,
    evEnabled: evEnabledFromInput(args.input),
    evAverageHomeChargedKwh:
      args.payload.ev?.referenceStorageSimulated === false
        ? undefined
        : args.payload.ev?.averageHomeChargedKwh,
    backupReserveKwh: args.input.backupReserveKwh,
    totalKwPConfigured: args.input.pvSystemKwP,
  });
  const capacitySweepId = sameCapacitySweep(
    args.payload.speicherGrenz?.batterySizes,
  )
    ? CAPACITY_SWEEP_ID
    : undefined;
  return {
    recommendedTechnicalSize: metrics.recommendedTechnicalSize,
    recommendedPlanningSize: metrics.recommendedPlanningSize,
    energyKpiCapacityKwh: metrics.energyKpiCapacityKwh,
    sizingRule: SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
    planningRemainingFraction: PLANNING_REMAINING_CAPACITY_FRACTION,
    ...(capacitySweepId ? { capacitySweepId } : {}),
  };
}

function sameCapacitySweep(sizes: readonly number[] | undefined): boolean {
  if (!sizes || sizes.length !== DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH.length) {
    return false;
  }
  return DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH.every(
    (size, index) => sizes[index] === size,
  );
}

/**
 * Canonical input + compact result for public.calculations.
 * Does not include 15-minute or hourly kernel series.
 */
export function mapCompletedCalculation(args: {
  userId: string;
  input: HouseholdCalculationInput;
  payload: HouseholdCalculationPayload;
  reportAttribution?: FrozenReportAttribution | null;
}): CompletedCalculationInsert {
  const { userId, input, payload, reportAttribution = null } = args;
  const summaryAddress = payload.displayAddress.trim() || null;
  const presentation = freezeSpeicherPresentation({ input, payload });

  return {
    user_id: userId,
    product_key: SPEICHER_GRENZE_PRODUCT_KEY,
    name: calculationName(payload.displayAddress),
    input: jsonClone({
      annualConsumptionKWh: input.annualConsumptionKWh,
      pvSystemKwP: input.pvSystemKwP,
      street: input.street,
      houseNumber: input.houseNumber,
      postalCode: input.postalCode,
      city: input.city,
      tiltDeg: input.tiltDeg,
      azimuthDeg: input.azimuthDeg,
      pvSurfaces: input.pvSurfaces,
      heatPumpEnabled: input.heatPumpEnabled,
      heatPumpConsumptionKWh: input.heatPumpConsumptionKWh,
      heatPumpTechnology: input.heatPumpTechnology,
      heatPumpDhwService: input.heatPumpDhwService,
      ev: input.ev,
      backupReserveKwh: input.backupReserveKwh,
      displayAddress: payload.displayAddress,
      ...(reportAttribution ? { reportAttribution } : {}),
    }),
    result_snapshot: jsonClone({
      verifiedResult: payload.verifiedResult,
      speicherGrenz: payload.speicherGrenz,
      robustness: payload.robustness,
      ...(payload.robustnessContinuation
        ? { robustnessContinuation: payload.robustnessContinuation }
        : {}),
      wasserWasserRobustness: payload.wasserWasserRobustness,
      heatPump: payload.heatPump,
      ev: payload.ev,
      displayAddress: payload.displayAddress,
      presentation,
      householdLoadPipeline: requireHouseholdLoadPipeline(
        payload.householdLoadPipeline
      ),
      ...(payload.dayProfiles ? { dayProfiles: payload.dayProfiles } : {}),
      ...(payload.zeroStorageBaselineVersion
        ? {
            [ZERO_STORAGE_BASELINE_SNAPSHOT_KEY]:
              payload.zeroStorageBaselineVersion,
          }
        : {}),
    }),
    input_schema_version: SPEICHER_GRENZE_INPUT_SCHEMA_VERSION,
    result_schema_version: SPEICHER_GRENZE_RESULT_SCHEMA_VERSION,
    battery_model_version: payload.verifiedResult.batteryModelVersion,
    summary_address: summaryAddress,
    summary_pv_kwp: input.pvSystemKwP,
    summary_consumption_kwh: input.annualConsumptionKWh,
  };
}

/**
 * Persists a successful calculation through `record_completed_calculation`.
 * The database decides the access tier (free / paid) under a per-user lock
 * and pins the free address or counts the subscription address in the same
 * transaction. `user_id` is taken from the session inside the function; the
 * mapped `user_id` here is informational only.
 */
/**
 * On success the outcome carries the exact row the server passed to the
 * database, so the provenance record can be bound to what was written.
 */
export type PersistOutcome =
  | Exclude<RecordOutcome, { status: "recorded" }>
  | (Extract<RecordOutcome, { status: "recorded" }> & { row: Record<string, unknown> });

export async function persistCompletedCalculation(args: {
  userId: string;
  input: HouseholdCalculationInput;
  payload: HouseholdCalculationPayload;
  address: CalculationAddress;
  reportAttribution?: FrozenReportAttribution | null;
}): Promise<PersistOutcome> {
  try {
    const { createServerSupabaseClient } = await import("@/lib/supabase/server");
    const supabase = await createServerSupabaseClient();
    const row: Record<string, unknown> = { ...mapCompletedCalculation(args) };
    delete row.user_id;
    const outcome = await recordCompletedCalculation(supabase, {
      address: args.address,
      row,
    });
    return outcome.status === "recorded" ? { ...outcome, row } : outcome;
  } catch (error) {
    console.error("Failed to persist completed calculation", error);
    return { status: "failed" };
  }
}
