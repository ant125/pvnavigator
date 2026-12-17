import "server-only";

import {
  chunk,
  idsNeedingEligibility,
  parseEligibility,
  parseEvaluationRows,
  SPEICHERWERT_OFF,
  type AccountSpeicherwert,
  type SpeicherwertEligibility,
  type SpeicherwertEvaluationSummary,
} from "@/lib/accountReports";
import type { CalculationListRow } from "@/lib/calculationsList";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/serviceRole";

/** Same limit as the database function. */
export const ELIGIBILITY_BATCH_SIZE = 50;
/** Batches in flight at once: bounded load for accounts with many calculations. */
export const ELIGIBILITY_PARALLEL_BATCHES = 2;

/**
 * SPEICHERWERT in the account is off unless ACCOUNT_SPEICHERWERT_ENABLED is
 * exactly "1" (server-only). Off: no SPEICHERWERT request, SPEICHERGRENZE
 * reports only. Switched on only after SPEICHERWERT serves saved evaluations.
 */
export function isAccountSpeicherwertEnabled(): boolean {
  return process.env.ACCOUNT_SPEICHERWERT_ENABLED === "1";
}

type RpcClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>;
};

/**
 * Newest saved evaluation per calculation of the signed-in user, read with
 * the user's session (owner scope enforced in the database). Null on any
 * failure or malformed answer: the page says so instead of hiding results.
 */
export async function loadEvaluationSummaries(
  session: RpcClient,
): Promise<Map<string, SpeicherwertEvaluationSummary> | null> {
  try {
    const { data, error } = await session.rpc("list_speicherwert_evaluations");
    if (error) {
      console.error("[account] saved SPEICHERWERT evaluations not loaded", error.code ?? "", error.message ?? "");
      return null;
    }
    const rows = parseEvaluationRows(data);
    if (!rows) {
      console.error("[account] saved SPEICHERWERT evaluations: unexpected answer");
      return null;
    }
    return new Map(rows.map((row) => [row.calculationId, row]));
  } catch (caught) {
    console.error("[account] saved SPEICHERWERT evaluations not loaded", caught instanceof Error ? caught.message : "");
    return null;
  }
}

/**
 * Whether a new evaluation can be started, for calculations of `userId`
 * (verified by Supabase Auth on this server). Server-only function, called
 * with the service role in batches of 50, two at a time. A failed batch or
 * a missing key marks only its ids `check-failed`.
 */
export async function loadEligibility(
  service: RpcClient | null,
  userId: string,
  ids: readonly string[],
): Promise<Map<string, SpeicherwertEligibility>> {
  const result = new Map<string, SpeicherwertEligibility>();
  if (ids.length === 0) return result;
  const failAll = (batch: readonly string[]) => {
    for (const id of batch) result.set(id, { status: "check-failed" });
  };
  if (!service) {
    console.error("[account] SPEICHERWERT check skipped: service-role key not configured");
    failAll(ids);
    return result;
  }
  const batches = chunk(ids, ELIGIBILITY_BATCH_SIZE);
  const runBatch = async (batch: string[]) => {
    try {
      const { data, error } = await service.rpc("check_speicherwert_eligibility", {
        p_user_id: userId,
        p_calculation_ids: batch,
      });
      const parsed = error ? null : parseEligibility(data, batch);
      if (!parsed) {
        console.error("[account] SPEICHERWERT check failed", error?.code ?? "unexpected answer");
        failAll(batch);
        return;
      }
      for (const [id, verdict] of parsed) result.set(id, verdict);
    } catch (caught) {
      console.error("[account] SPEICHERWERT check failed", caught instanceof Error ? caught.message : "");
      failAll(batch);
    }
  };
  for (let i = 0; i < batches.length; i += ELIGIBILITY_PARALLEL_BATCHES) {
    await Promise.all(batches.slice(i, i + ELIGIBILITY_PARALLEL_BATCHES).map(runBatch));
  }
  return result;
}

/**
 * Saved evaluations of the signed-in user, or `off` when SPEICHERWERT is not
 * shown in the account. Runs in parallel with the calculation list.
 */
export async function loadAccountSpeicherwert(): Promise<AccountSpeicherwert> {
  if (!isAccountSpeicherwertEnabled()) return SPEICHERWERT_OFF;
  const evaluations = await loadEvaluationSummaries(await createServerSupabaseClient());
  return { kind: "on", evaluations, eligibility: null };
}

/**
 * History page: adds the check for calculations without a saved evaluation.
 * Independent of the evaluation list: a failed check never hides a saved
 * evaluation, and without the list nothing is checked.
 */
export async function withEligibility(
  userId: string,
  rows: readonly CalculationListRow[],
  speicherwert: AccountSpeicherwert,
): Promise<AccountSpeicherwert> {
  if (speicherwert.kind === "off" || !speicherwert.evaluations) return speicherwert;
  const ids = idsNeedingEligibility(rows, speicherwert.evaluations);
  const eligibility = await loadEligibility(createServiceRoleClient(), userId, ids);
  return { ...speicherwert, eligibility };
}
