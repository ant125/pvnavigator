import "server-only";

import {
  checkSourceProvenance,
  createSpeicherwertJob,
  createSpeicherwertServerContext,
  priceCompletedJob,
  recalculationRequiredMessage,
  rpcLoadJob,
  runNextJobBlock,
  SpeicherwertStoreError,
  type BlockComputer,
  type RecalculationRequiredReason,
  type SpeicherwertJobSummary,
  type SpeicherwertServerContext,
  type SourceCalculationRow,
} from "@speicherwert/store";

import { FLOW_MESSAGES } from "@/calculation/messages";
import type { JobProgress } from "@/calculation/runCalculation";
import { toEurPerKwh, type PriceInput } from "@/calculation/prices";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { SpeicherwertReport } from "@/report/model";

import { buildJobReport } from "./buildReport";
import { createServiceRoleClient } from "./serviceClient";

export const SPEICHER_GRENZE_PRODUCT_KEY = "speicher_grenze";

type SessionClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

export type StartResult =
  | { status: "started"; reusedCompleted: boolean; progress: JobProgress }
  | { status: "recalculation-required"; reason: RecalculationRequiredReason; message: string };

export type BlockResult =
  | { status: "running"; progress: JobProgress }
  | { status: "complete"; progress: JobProgress }
  | { status: "busy"; reason: "instance-busy" | "job-block-active"; retryAfterSeconds: number; message: string; progress: JobProgress }
  | { status: "restart-required"; message: string };

/** `pricingId` names the stored evaluation; the page links to it so a reload re-reads instead of re-pricing. */
export type PriceResult =
  | { status: "priced"; report: SpeicherwertReport; pricingId: string }
  /** Completed with a superseded baseline rule: readable, but not priced again. */
  | { status: "recalculation-required"; reason: RecalculationRequiredReason; message: string };

/** Failure of a flow step with the HTTP status and German text the route returns. */
export class FlowError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly publicMessage: string,
    readonly code: string,
  ) {
    super(`${code}: ${publicMessage}`);
    this.name = "FlowError";
  }
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function progressOf(job: SpeicherwertJobSummary): JobProgress {
  return {
    jobId: job.job_id,
    complete: job.status === "complete",
    storedOperatingYears: [...job.ledger_years].sort((a, b) => a - b),
    operatingYearCount: job.job_input.simulation.operatingYears.length,
    chunkOperatingYears: job.job_input.simulation.chunkOperatingYears,
    activeWindow: job.block_lease_operating_years,
  };
}

/**
 * Session client (owner reads) + trusted writer bound to the user verified by
 * Supabase Auth, pinned to the simulation build id of this instance.
 */
export async function requestContext(
  simulationBuildId: string,
  capabilities: Pick<SpeicherwertServerContext, "evFirstBaselineReady"> = {},
): Promise<{
  ctx: SpeicherwertServerContext;
  session: SessionClient;
}> {
  const service = createServiceRoleClient();
  if (!service) throw new FlowError(503, FLOW_MESSAGES.unavailable, "service-role-key-missing");
  const session = await createServerSupabaseClient();
  try {
    const ctx = await createSpeicherwertServerContext(session, service, { simulationBuildId });
    return { ctx: { ...ctx, ...capabilities }, session };
  } catch (caught) {
    if (caught instanceof SpeicherwertStoreError && caught.code === "PVN_SPEICHERWERT_UNAUTHENTICATED") {
      throw new FlowError(401, FLOW_MESSAGES.unauthenticated, caught.code);
    }
    throw caught;
  }
}

export type SourceRow = SourceCalculationRow & {
  summary_address: string | null;
  created_at: string;
};

/** The user's own SPEICHERGRENZE calculation (RLS), or null. */
export async function loadSourceRow(session: SessionClient, calculationId: string): Promise<SourceRow | null> {
  if (!UUID_PATTERN.test(calculationId)) return null;
  const { data, error } = await session
    .from("calculations")
    .select("id, product_key, input, result_snapshot, result_schema_version, battery_model_version, summary_address, created_at")
    .eq("id", calculationId)
    .maybeSingle();
  if (error) throw new Error(`calculations read failed: ${error.message}`);
  if (!data || data.product_key !== SPEICHER_GRENZE_PRODUCT_KEY) return null;
  return data as SourceRow;
}

function storeErrorToFlow(caught: unknown): never {
  if (caught instanceof SpeicherwertStoreError) {
    if (caught.code === "PVN_SPEICHERWERT_NOT_FOUND") throw new FlowError(404, FLOW_MESSAGES.notFound, caught.code);
    if (caught.code === "PVN_SPEICHERWERT_UNAUTHENTICATED") {
      throw new FlowError(401, FLOW_MESSAGES.unauthenticated, caught.code);
    }
    if (caught.code === "EV_FIRST_UNAVAILABLE") throw new FlowError(503, FLOW_MESSAGES.unavailable, caught.code);
  }
  throw caught;
}

/** Creates the job of the current build, or returns the existing / reusable completed one. */
export async function startJob(
  ctx: SpeicherwertServerContext,
  session: SessionClient,
  calculationId: string,
): Promise<StartResult> {
  const source = await loadSourceRow(session, calculationId);
  if (!source) throw new FlowError(404, FLOW_MESSAGES.notFound, "source-not-found");
  try {
    const created = await createSpeicherwertJob(ctx, source);
    if (created.status === "recalculation-required") return created;
    return { status: "started", reusedCompleted: created.reusedCompleted, progress: progressOf(created.job) };
  } catch (caught) {
    storeErrorToFlow(caught);
  }
}

/** One block (sequential, leased); finalizes after the last one. */
/**
 * `compute` runs the CPU part; the block route passes the worker-thread
 * computer (imported only there, so pages never bundle the worker spawn).
 */
export async function nextBlock(
  ctx: SpeicherwertServerContext,
  jobId: string,
  compute: BlockComputer,
): Promise<BlockResult> {
  if (!UUID_PATTERN.test(jobId)) throw new FlowError(404, FLOW_MESSAGES.notFound, "job-id");
  try {
    const result = await runNextJobBlock(ctx, jobId, { compute });
    switch (result.status) {
      case "restart-required":
        return { status: "restart-required", message: result.message };
      case "complete":
        return { status: "complete", progress: progressOf(result.job) };
      case "busy":
        return {
          status: "busy",
          reason: result.reason,
          retryAfterSeconds: result.retryAfterSeconds,
          message: result.reason === "instance-busy" ? FLOW_MESSAGES.busyInstance : FLOW_MESSAGES.busyJob,
          progress: progressOf(await rpcLoadJob(ctx.reader, jobId)),
        };
      case "block-stored":
        return { status: "running", progress: progressOf(await rpcLoadJob(ctx.reader, jobId)) };
    }
  } catch (caught) {
    storeErrorToFlow(caught);
  }
}

export type ProgressResult = { status: "progress"; progress: JobProgress };

/** Stored progress of the user's job (owner-scoped read; never switches to another job). */
export async function jobProgress(ctx: SpeicherwertServerContext, jobId: string): Promise<ProgressResult> {
  if (!UUID_PATTERN.test(jobId)) throw new FlowError(404, FLOW_MESSAGES.notFound, "job-id");
  try {
    return { status: "progress", progress: progressOf(await rpcLoadJob(ctx.reader, jobId)) };
  } catch (caught) {
    storeErrorToFlow(caught);
  }
}

/** Prices the stored ledger (no physics) and returns the display model. */
export async function priceJob(
  ctx: SpeicherwertServerContext,
  session: SessionClient,
  jobId: string,
  prices: PriceInput,
): Promise<PriceResult> {
  if (!UUID_PATTERN.test(jobId)) throw new FlowError(404, FLOW_MESSAGES.notFound, "job-id");
  try {
    const priced = await priceCompletedJob(ctx, jobId, {
      importTariff: { grossVariablePriceEurPerKwh: toEurPerKwh(prices.importCtPerKwh) },
      feedInTariff: {
        segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: toEurPerKwh(prices.feedInCtPerKwh) }],
      },
    });
    const source = await loadSourceRow(session, priced.job.source_calculation_id);
    if (!source) throw new FlowError(404, FLOW_MESSAGES.notFound, "source-not-found");
    const provenance = await checkSourceProvenance(ctx.writer, source.id);
    const snapshot = source.result_snapshot as Record<string, unknown> | null;
    const report = buildJobReport(priced, prices, {
      summaryAddress: source.summary_address,
      presentation: snapshot?.presentation,
      provenanceValid: provenance.status === "valid",
    });
    return { status: "priced", report, pricingId: priced.pricingId };
  } catch (caught) {
    if (caught instanceof SpeicherwertStoreError && caught.code === "PVN_SPEICHERWERT_NOT_COMPLETE") {
      throw new FlowError(409, "Die Berechnung ist noch nicht abgeschlossen.", caught.code);
    }
    if (caught instanceof SpeicherwertStoreError && caught.code === "PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE") {
      const reason = "legacy-ev-first-baseline";
      return { status: "recalculation-required", reason, message: recalculationRequiredMessage(reason) };
    }
    storeErrorToFlow(caught);
  }
}
