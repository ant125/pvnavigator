import "server-only";

import type { SpeicherwertEvaluationRef } from "@pv-auth/session";
import {
  checkSourceProvenance,
  loadStoredPricedJob,
  repricingRecalculationReason,
  SpeicherwertStoreError,
  type RecalculationRequiredReason,
  type SpeicherwertRpcClient,
} from "@speicherwert/store";

import { pricesFromAssumptions, type PriceInput } from "@/calculation/prices";
import { ReportDataError, type SpeicherwertReport } from "@/report/model";

import { buildJobReport } from "./buildReport";
import { loadSourceRow, type SourceRow } from "./flow";

type SessionClient = Parameters<typeof loadSourceRow>[0] & SpeicherwertRpcClient;

export type SavedEvaluation = {
  report: SpeicherwertReport;
  jobId: string;
  pricingId: string;
  prices: PriceInput;
  /** The source row as read with the user's session (RLS). */
  source: SourceRow;
  /** Valid provenance record: sizing figures of the source may be shown. */
  provenanceValid: boolean;
  /** False when the provenance check failed technically: sizing figures are left out. */
  provenanceChecked: boolean;
  /** Set when this evaluation may only be viewed: why new prices need a new calculation first. */
  repricingBlocked: RecalculationRequiredReason | null;
};

export type SavedEvaluationOutcome =
  | { status: "ok"; evaluation: SavedEvaluation }
  /** Unknown, foreign, or ids that do not belong together: indistinguishable on purpose. */
  | { status: "not-found" }
  /** Stored data that this version cannot show (format, ledger link, tariff shape). */
  | { status: "unreadable" };

const NOT_FOUND_CODES = new Set(["PVN_SPEICHERWERT_NOT_FOUND", "PVN_SPEICHERWERT_UNAUTHENTICATED"]);

/**
 * Opens one saved evaluation exactly as stored: owner-scoped reads of the
 * source row (RLS), the completed job, its verified ledger and the requested
 * pricing. Never simulates, never stores a pricing, never consults the
 * eligibility check (a saved result stays available when that check is
 * down). Read failures of the database itself are thrown (retry page).
 */
export async function loadSavedEvaluation(args: {
  session: SessionClient;
  /** Service-role client for the read-only provenance status; null when not configured. */
  service: SpeicherwertRpcClient | null;
  /** Verified by Supabase Auth (getServerUser). */
  userId: string;
  ref: SpeicherwertEvaluationRef;
}): Promise<SavedEvaluationOutcome> {
  const { session, service, userId, ref } = args;
  const source = await loadSourceRow(session, ref.calculationId);
  if (!source) return { status: "not-found" };

  let priced;
  try {
    priced = await loadStoredPricedJob(session, {
      sourceCalculationId: source.id,
      jobId: ref.jobId,
      pricingId: ref.pricingId,
    });
  } catch (caught) {
    if (caught instanceof SpeicherwertStoreError) {
      if (NOT_FOUND_CODES.has(caught.code)) return { status: "not-found" };
      if (caught.code !== "PVN_SPEICHERWERT_RPC") {
        console.error("[speicherwert] saved evaluation unreadable", ref.pricingId, caught.code);
        return { status: "unreadable" };
      }
    }
    throw caught;
  }

  const prices = pricesFromAssumptions(priced.assumptions);
  if (!prices) {
    console.error("[speicherwert] saved evaluation has unexpected tariff assumptions", ref.pricingId);
    return { status: "unreadable" };
  }

  // Sizing figures are shown only from a source with a valid provenance
  // record, as for a fresh pricing. A failed check hides them and says so.
  let provenanceValid = false;
  let provenanceChecked = false;
  if (service) {
    try {
      provenanceValid = (await checkSourceProvenance({ client: service, userId }, source.id)).status === "valid";
      provenanceChecked = true;
    } catch (caught) {
      console.error(
        "[speicherwert] provenance check failed for saved evaluation",
        caught instanceof SpeicherwertStoreError ? caught.code : caught instanceof Error ? caught.message : "",
      );
    }
  } else {
    console.error("[speicherwert] provenance check skipped: service-role key not configured");
  }

  const snapshot = source.result_snapshot as Record<string, unknown> | null;
  try {
    const report = buildJobReport(
      priced,
      prices,
      { summaryAddress: source.summary_address, presentation: snapshot?.presentation, provenanceValid },
      new Date(priced.createdAt),
    );
    return {
      status: "ok",
      evaluation: {
        report,
        jobId: priced.job.job_id,
        pricingId: priced.pricingId,
        prices,
        source,
        provenanceValid,
        provenanceChecked,
        repricingBlocked: repricingRecalculationReason(priced.job),
      },
    };
  } catch (caught) {
    if (caught instanceof ReportDataError) {
      console.error("[speicherwert] saved evaluation cannot be displayed", ref.pricingId, caught.message);
      return { status: "unreadable" };
    }
    throw caught;
  }
}
