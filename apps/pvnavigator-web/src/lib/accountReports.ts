/**
 * Reports of the account pages: SPEICHERGRENZE calculations and the saved
 * SPEICHERWERT evaluation of each one. Pure (no I/O, no physics): validates
 * what the database returned, merges the latest reports and decides which
 * financial-report action a calculation gets.
 */
import {
  getSpeicherGrenzeResultUrl,
  getSpeicherwertCalculationUrl,
  getSpeicherwertEvaluationUrl,
} from "@pv-auth/session";

import { SPEICHER_GRENZE_PRODUCT_KEY, type CalculationListRow } from "./calculationsList";

/** Newest saved SPEICHERWERT evaluation of one SPEICHERGRENZE calculation. */
export type SpeicherwertEvaluationSummary = {
  calculationId: string;
  jobId: string;
  pricingId: string;
  /** When the newest evaluation was stored (ISO). */
  pricedAt: string;
  /** Saved tariff variants of this calculation (≥ 1). */
  evaluationCount: number;
  /** Tariff of the newest evaluation; null when the stored shape has no single value. */
  importCtPerKwh: number | null;
  feedInCtPerKwh: number | null;
};

/** Server verdict for starting a new evaluation (same order as SPEICHERWERT's own check). */
export type SpeicherwertEligibility =
  | { status: "usable" }
  | { status: "recalculation-required"; reason: string }
  | { status: "invalid" }
  /** The check itself failed (temporary): says nothing about the calculation. */
  | { status: "check-failed" };

/**
 * What the account knows about SPEICHERWERT. `off`: the Hub does not show
 * SPEICHERWERT (flag unset). `evaluations` null: the list could not be
 * loaded. `eligibility` null: not requested on this page.
 */
export type AccountSpeicherwert =
  | { kind: "off" }
  | {
      kind: "on";
      evaluations: ReadonlyMap<string, SpeicherwertEvaluationSummary> | null;
      eligibility: ReadonlyMap<string, SpeicherwertEligibility> | null;
    };

export const SPEICHERWERT_OFF: AccountSpeicherwert = { kind: "off" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function uuidOf(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value.toLowerCase()) ? value.toLowerCase() : null;
}

function ctOf(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * Rows of `list_speicherwert_evaluations()`. Null when any row is malformed
 * or a calculation appears twice: the caller shows a load error instead of
 * a partial list.
 */
export function parseEvaluationRows(data: unknown): SpeicherwertEvaluationSummary[] | null {
  if (!Array.isArray(data)) return null;
  const seen = new Set<string>();
  const rows: SpeicherwertEvaluationSummary[] = [];
  for (const raw of data) {
    if (!isRecord(raw)) return null;
    const calculationId = uuidOf(raw.source_calculation_id);
    const jobId = uuidOf(raw.job_id);
    const pricingId = uuidOf(raw.pricing_id);
    const pricedAt = typeof raw.priced_at === "string" && Number.isFinite(Date.parse(raw.priced_at)) ? raw.priced_at : null;
    const count = raw.evaluation_count;
    const importCt = ctOf(raw.import_ct_per_kwh);
    const feedInCt = ctOf(raw.feed_in_ct_per_kwh);
    if (!calculationId || !jobId || !pricingId || !pricedAt) return null;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1) return null;
    if (importCt === undefined || feedInCt === undefined) return null;
    if (seen.has(calculationId)) return null;
    seen.add(calculationId);
    rows.push({ calculationId, jobId, pricingId, pricedAt, evaluationCount: count, importCtPerKwh: importCt, feedInCtPerKwh: feedInCt });
  }
  return rows;
}

const ELIGIBILITY_STATUSES = new Set(["usable", "recalculation-required", "invalid"]);

/**
 * Answer of `check_speicherwert_eligibility` for the requested ids. Null when
 * the answer is malformed or names an id that was not asked for. A requested
 * id without an answer (deleted meanwhile) becomes `check-failed`, never
 * eligible.
 */
export function parseEligibility(data: unknown, requested: readonly string[]): Map<string, SpeicherwertEligibility> | null {
  if (!Array.isArray(data)) return null;
  const asked = new Set(requested);
  const result = new Map<string, SpeicherwertEligibility>();
  for (const raw of data) {
    if (!isRecord(raw)) return null;
    const id = uuidOf(raw.calculation_id);
    const status = raw.status;
    if (!id || !asked.has(id) || result.has(id) || typeof status !== "string" || !ELIGIBILITY_STATUSES.has(status)) {
      return null;
    }
    if (status === "recalculation-required") {
      if (typeof raw.reason !== "string" || !raw.reason) return null;
      result.set(id, { status, reason: raw.reason });
    } else {
      if (raw.reason !== null && raw.reason !== undefined) return null;
      result.set(id, { status } as SpeicherwertEligibility);
    }
  }
  for (const id of requested) if (!result.has(id)) result.set(id, { status: "check-failed" });
  return result;
}

/** SPEICHERGRENZE calculations without a saved evaluation: the only ones that need the check. */
export function idsNeedingEligibility(
  rows: readonly CalculationListRow[],
  evaluations: ReadonlyMap<string, SpeicherwertEvaluationSummary>,
): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    const id = uuidOf(row.id);
    if (row.product_key === SPEICHER_GRENZE_PRODUCT_KEY && id && !evaluations.has(id)) ids.push(id);
  }
  return ids;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/* ---------------------------------------------------------------- display */

const berlin = "Europe/Berlin";

export function formatReportDateTime(iso: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: berlin }).format(date);
  const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: berlin }).format(date);
  return `${day}, ${time}`;
}

export function formatReportDate(iso: string): string {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: berlin }).format(new Date(iso));
}

/** Entered prices have at most two decimals; the stored EUR value may carry float noise. */
export function formatCt(value: number): string {
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(value)} ct/kWh`;
}

/** "Strom 32,55 ct/kWh · Einspeisung 7,86 ct/kWh", only the values that are stored. */
export function tariffLine(evaluation: SpeicherwertEvaluationSummary): string | null {
  const parts: string[] = [];
  if (evaluation.importCtPerKwh !== null) parts.push(`Strom ${formatCt(evaluation.importCtPerKwh)}`);
  if (evaluation.feedInCtPerKwh !== null) parts.push(`Einspeisung ${formatCt(evaluation.feedInCtPerKwh)}`);
  return parts.length ? parts.join(" · ") : null;
}

/* ------------------------------------------------------- latest reports */

export type AccountReport =
  | { kind: "speichergrenze"; key: string; row: CalculationListRow; at: string; href: string }
  | {
      kind: "speicherwert";
      key: string;
      row: CalculationListRow;
      at: string;
      href: string;
      /**
       * The exact technical source report, built from the evaluation's
       * source_calculation_id: independent of the address and of whether that
       * report is among the latest ones shown.
       */
      sourceHref: string | null;
      evaluation: SpeicherwertEvaluationSummary;
    };

/**
 * Up to `limit` latest openable reports across both products, newest first:
 * a SPEICHERGRENZE report at its calculation time, a SPEICHERWERT report at
 * the time of the newest saved evaluation of that calculation.
 */
export function latestReports(
  rows: readonly CalculationListRow[],
  speicherwert: AccountSpeicherwert,
  limit = 10,
): AccountReport[] {
  const reports: AccountReport[] = [];
  const evaluations = speicherwert.kind === "on" ? speicherwert.evaluations : null;
  for (const row of rows) {
    if (row.product_key !== SPEICHER_GRENZE_PRODUCT_KEY) continue;
    const href = getSpeicherGrenzeResultUrl(row.id);
    if (href) reports.push({ kind: "speichergrenze", key: `sg:${row.id}`, row, at: row.created_at, href });
    const evaluation = evaluations?.get(row.id.toLowerCase());
    if (!evaluation) continue;
    const evaluationHref = getSpeicherwertEvaluationUrl({
      calculationId: evaluation.calculationId,
      jobId: evaluation.jobId,
      pricingId: evaluation.pricingId,
    });
    if (evaluationHref) {
      reports.push({
        kind: "speicherwert",
        key: `sw:${evaluation.pricingId}`,
        row,
        at: evaluation.pricedAt,
        href: evaluationHref,
        sourceHref: getSpeicherGrenzeResultUrl(evaluation.calculationId),
        evaluation,
      });
    }
  }
  return reports
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.key.localeCompare(b.key))
    .slice(0, limit);
}

/* ------------------------------------------------ financial report slot */

export type FinancialSlot =
  | { kind: "off" }
  | { kind: "evaluated"; evaluation: SpeicherwertEvaluationSummary; href: string }
  | { kind: "eligible"; href: string }
  | { kind: "recalculation-required"; reason: string }
  | { kind: "invalid" }
  | { kind: "check-failed" }
  /** The evaluation list itself could not be loaded. */
  | { kind: "list-failed" };

export function financialSlot(row: CalculationListRow, speicherwert: AccountSpeicherwert): FinancialSlot {
  if (speicherwert.kind === "off" || row.product_key !== SPEICHER_GRENZE_PRODUCT_KEY) return { kind: "off" };
  if (!speicherwert.evaluations) return { kind: "list-failed" };
  const id = row.id.toLowerCase();
  const evaluation = speicherwert.evaluations.get(id);
  if (evaluation) {
    const href = getSpeicherwertEvaluationUrl({
      calculationId: evaluation.calculationId,
      jobId: evaluation.jobId,
      pricingId: evaluation.pricingId,
    });
    return href ? { kind: "evaluated", evaluation, href } : { kind: "check-failed" };
  }
  const verdict = speicherwert.eligibility?.get(id);
  if (!verdict || verdict.status === "check-failed") return { kind: "check-failed" };
  if (verdict.status === "recalculation-required") return { kind: "recalculation-required", reason: verdict.reason };
  if (verdict.status === "invalid") return { kind: "invalid" };
  const href = getSpeicherwertCalculationUrl(row.id);
  return href ? { kind: "eligible", href } : { kind: "check-failed" };
}
