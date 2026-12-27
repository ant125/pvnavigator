import "server-only";

import type { AccessRpcClient } from "@/lib/calculationAccess";
import type { TrustedCalculationWriter } from "@/lib/calculationProvenance";
import type {
  RobustnessContinuation,
  WpuqHouseKpis,
  WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import type {
  WwRobustnessPayload,
  WwRobustnessProfileKpis,
} from "@/lib/wpuqWwRobustnessStats";

export type RobustnessBatchKind = "household" | "wasserwasser";

export type RobustnessMergeStatus = "merged" | "already_complete";

export type RobustnessMergeResult = {
  status: RobustnessMergeStatus;
  kind: RobustnessBatchKind;
  houses: WpuqHouseKpis[];
  wwProfiles: WwRobustnessProfileKpis[];
  householdCount: number;
  wasserWasserCount: number;
  householdReady: boolean;
  wwReady: boolean;
  hasRobustness: boolean;
  hasWwRobustness: boolean;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
  continuation: RobustnessContinuation | null;
  completed: number;
  total: number;
};

export type RobustnessFinalizeStatus = "partial" | "complete" | "already_complete";

export type RobustnessFinalizeResult = {
  status: RobustnessFinalizeStatus;
  kind: RobustnessBatchKind;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
  continuation: RobustnessContinuation | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asHouseList(value: unknown): WpuqHouseKpis[] {
  return Array.isArray(value) ? (value as WpuqHouseKpis[]) : [];
}

function asWwList(value: unknown): WwRobustnessProfileKpis[] {
  return Array.isArray(value) ? (value as WwRobustnessProfileKpis[]) : [];
}

function continuationJson(continuation: RobustnessContinuation): Record<string, unknown> {
  return {
    batchSize: continuation.batchSize,
    householdCount: continuation.householdCount,
    wasserWasserCount: continuation.wasserWasserCount,
    bdewTechnicalSizeKwh: continuation.bdewTechnicalSizeKwh,
    energyCapacityKwh: continuation.energyCapacityKwh,
    productionTechnicalSizeKwh: continuation.productionTechnicalSizeKwh,
    ...(continuation.householdLoadPipeline
      ? { householdLoadPipeline: continuation.householdLoadPipeline }
      : {}),
    ...(continuation.pvWeatherFormat
      ? { pvWeatherFormat: continuation.pvWeatherFormat }
      : {}),
    ...(continuation.pvWeatherSha256
      ? { pvWeatherSha256: continuation.pvWeatherSha256 }
      : {}),
    ...(continuation.sizingRule ? { sizingRule: continuation.sizingRule } : {}),
  };
}

function parseMergeResult(data: unknown): RobustnessMergeResult {
  if (!isRecord(data)) {
    throw new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
  }
  const status = data.status;
  if (status !== "merged" && status !== "already_complete") {
    throw new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
  }
  const kind = data.kind;
  if (kind !== "household" && kind !== "wasserwasser") {
    throw new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
  }
  return {
    status,
    kind,
    houses: asHouseList(data.houses),
    wwProfiles: asWwList(data.ww_profiles),
    householdCount: Number(data.household_count) || 0,
    wasserWasserCount: Number(data.wasser_wasser_count) || 0,
    householdReady: data.household_ready === true,
    wwReady: data.ww_ready === true,
    hasRobustness: data.has_robustness === true,
    hasWwRobustness: data.has_ww_robustness === true,
    robustness: isRecord(data.robustness)
      ? (data.robustness as WpuqRobustnessPayload)
      : null,
    wasserWasserRobustness: isRecord(data.wasserWasserRobustness)
      ? (data.wasserWasserRobustness as WwRobustnessPayload)
      : null,
    continuation: isRecord(data.continuation)
      ? (data.continuation as RobustnessContinuation)
      : null,
    completed: Number(data.completed) || 0,
    total: Number(data.total) || 0,
  };
}

function parseFinalizeResult(data: unknown): RobustnessFinalizeResult {
  if (!isRecord(data)) {
    throw new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
  }
  const status = data.status;
  if (status !== "partial" && status !== "complete" && status !== "already_complete") {
    throw new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
  }
  const kind = data.kind;
  if (kind !== "household" && kind !== "wasserwasser") {
    throw new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
  }
  return {
    status,
    kind,
    robustness: isRecord(data.robustness)
      ? (data.robustness as WpuqRobustnessPayload)
      : null,
    wasserWasserRobustness: isRecord(data.wasserWasserRobustness)
      ? (data.wasserWasserRobustness as WwRobustnessPayload)
      : null,
    continuation: isRecord(data.continuation)
      ? (data.continuation as RobustnessContinuation)
      : null,
  };
}

function mapRpcError(message: string): Error {
  if (message.includes("PVN_ROBUSTNESS_UNAUTHENTICATED")) {
    return new Error("Bitte melden Sie sich an, um die Berechnung fortzusetzen.");
  }
  if (
    message.includes("PVN_ROBUSTNESS_NOT_FOUND") ||
    message.includes("PVN_ROBUSTNESS_NOT_OPEN")
  ) {
    return new Error("Für diese Berechnung liegt keine offene Robustheitsanalyse vor.");
  }
  if (message.includes("PVN_ROBUSTNESS_CONTINUATION_MISMATCH")) {
    return new Error("Die Robustheitsanalyse gehört nicht zu dieser Berechnung.");
  }
  if (
    message.includes("PVN_ROBUSTNESS_WINDOW_KEYS") ||
    message.includes("PVN_ROBUSTNESS_OFFSET") ||
    message.includes("PVN_ROBUSTNESS_DUPLICATE_KEY") ||
    message.includes("PVN_ROBUSTNESS_OVERFLOW") ||
    message.includes("PVN_ROBUSTNESS_INCOMPLETE") ||
    message.includes("PVN_ROBUSTNESS_PAYLOAD") ||
    message.includes("PVN_ROBUSTNESS_KIND") ||
    message.includes("PVN_ROBUSTNESS_INCOMING") ||
    message.includes("PVN_ROBUSTNESS_EXPECTED_KEYS") ||
    message.includes("PVN_ROBUSTNESS_KEY_ORDER") ||
    message.includes("PVN_ROBUSTNESS_CONTINUATION") ||
    message.includes("PVN_ROBUSTNESS_NO_WW") ||
    message.includes("PVN_ROBUSTNESS_ROW_KEY")
  ) {
    return new Error("Der Abschnitt der Robustheitsanalyse ist ungültig.");
  }
  return new Error("Die Robustheitsanalyse konnte nicht gespeichert werden.");
}

/**
 * Trusted path (service-role client + session-verified owner): the database
 * verifies the calculation's provenance record, updates the snapshot and
 * renews a valid record in one transaction. Without it, the owner-scoped
 * function updates the snapshot only, and the record (if any) no longer
 * matches, so Speicherwert asks for a new calculation.
 */
function robustnessRpc(
  supabase: AccessRpcClient,
  trusted: TrustedCalculationWriter | null | undefined,
  fn: "merge_calculation_robustness_batch" | "finalize_calculation_robustness_cohort",
  args: Record<string, unknown>,
) {
  return trusted
    ? trusted.client.rpc(`${fn}_trusted`, { p_user_id: trusted.userId, ...args })
    : supabase.rpc(fn, args);
}

/**
 * Atomically merges one simulated window into the live result_snapshot.
 * Call only after the physics for that window finished.
 */
export async function mergeRobustnessBatch(
  supabase: AccessRpcClient,
  args: {
    calculationId: string;
    kind: RobustnessBatchKind;
    offset: number;
    incoming: readonly WpuqHouseKpis[] | readonly WwRobustnessProfileKpis[];
    expectedKeys: readonly string[];
    cohortKeyOrder: readonly string[];
    continuation: RobustnessContinuation;
  },
  trusted?: TrustedCalculationWriter | null,
): Promise<RobustnessMergeResult> {
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await robustnessRpc(supabase, trusted, "merge_calculation_robustness_batch", {
      p_calculation_id: args.calculationId,
      p_kind: args.kind,
      p_offset: args.offset,
      p_incoming: args.incoming,
      p_expected_keys: args.expectedKeys,
      p_cohort_key_order: args.cohortKeyOrder,
      p_expected_continuation: continuationJson(args.continuation),
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    throw mapRpcError(message);
  }
  if (error) throw mapRpcError(error.message);
  return parseMergeResult(data);
}

/**
 * Stores the Node-built cohort payload once merged rows cover the cohort.
 */
export async function finalizeRobustnessCohort(
  supabase: AccessRpcClient,
  args: {
    calculationId: string;
    kind: RobustnessBatchKind;
    payload: WpuqRobustnessPayload | WwRobustnessPayload;
    continuation: RobustnessContinuation;
  },
  trusted?: TrustedCalculationWriter | null,
): Promise<RobustnessFinalizeResult> {
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await robustnessRpc(supabase, trusted, "finalize_calculation_robustness_cohort", {
      p_calculation_id: args.calculationId,
      p_kind: args.kind,
      p_payload: args.payload,
      p_expected_continuation: continuationJson(args.continuation),
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    throw mapRpcError(message);
  }
  if (error) throw mapRpcError(error.message);
  return parseFinalizeResult(data);
}
