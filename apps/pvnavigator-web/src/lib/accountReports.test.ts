import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  chunk,
  financialSlot,
  formatCt,
  idsNeedingEligibility,
  latestReports,
  parseEligibility,
  parseEvaluationRows,
  tariffLine,
  type AccountSpeicherwert,
  type SpeicherwertEligibility,
  type SpeicherwertEvaluationSummary,
} from "./accountReports";
import type { CalculationListRow } from "./calculationsList";

beforeEach(() => {
  // Production origins, independent of the developer's .env.
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SPEICHER_GRENZE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const JOB = "33333333-3333-4333-8333-333333333333";
const PRICING = (n: number) => `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`;

const row = (n: number, createdAt: string, over: Partial<CalculationListRow> = {}): CalculationListRow => ({
  id: id(n),
  product_key: "speicher_grenze",
  name: "SpeicherGrenze",
  summary_address: "Branderstraße 44, 86154 Augsburg",
  summary_pv_kwp: 12.28,
  summary_consumption_kwh: 4500,
  created_at: createdAt,
  updated_at: createdAt,
  ...over,
});

const evaluation = (n: number, pricedAt: string, over: Partial<SpeicherwertEvaluationSummary> = {}): SpeicherwertEvaluationSummary => ({
  calculationId: id(n),
  jobId: JOB,
  pricingId: PRICING(n),
  pricedAt,
  evaluationCount: 1,
  importCtPerKwh: 32.549999999999996,
  feedInCtPerKwh: 7.86,
  ...over,
});

const on = (
  evaluations: SpeicherwertEvaluationSummary[] | null,
  eligibility: ReadonlyMap<string, SpeicherwertEligibility> | null = null,
): AccountSpeicherwert => ({
  kind: "on",
  evaluations: evaluations ? new Map(evaluations.map((e) => [e.calculationId, e])) : null,
  eligibility,
});

const dbRow = (n: number, over: Record<string, unknown> = {}) => ({
  source_calculation_id: id(n),
  job_id: JOB,
  pricing_id: PRICING(n),
  priced_at: "2026-12-16T13:05:00+00:00",
  evaluation_count: 3,
  import_ct_per_kwh: 32.549999999999996,
  feed_in_ct_per_kwh: null,
  ...over,
});

describe("saved evaluation list", () => {
  it("accepts the database rows and refuses any malformed answer as a whole", () => {
    expect(parseEvaluationRows([dbRow(1), dbRow(2, { feed_in_ct_per_kwh: 0 })])).toEqual([
      expect.objectContaining({ calculationId: id(1), evaluationCount: 3, importCtPerKwh: 32.549999999999996, feedInCtPerKwh: null }),
      expect.objectContaining({ calculationId: id(2), feedInCtPerKwh: 0 }),
    ]);
    expect(parseEvaluationRows([])).toEqual([]);
    for (const bad of [
      null,
      {},
      [dbRow(1), dbRow(1)],
      [dbRow(1, { pricing_id: "p" })],
      [dbRow(1, { evaluation_count: 0 })],
      [dbRow(1, { evaluation_count: 1.5 })],
      [dbRow(1, { priced_at: "gestern" })],
      [dbRow(1, { import_ct_per_kwh: "32.55" })],
      [dbRow(1, { feed_in_ct_per_kwh: -1 })],
    ]) {
      expect(parseEvaluationRows(bad)).toBeNull();
    }
  });
});

describe("eligibility answer", () => {
  const asked = [id(1), id(2), id(3)];

  it("keeps the verdicts and turns a missing answer into a failed check, never into eligible", () => {
    const parsed = parseEligibility(
      [
        { calculation_id: id(1), status: "usable", reason: null },
        { calculation_id: id(2), status: "recalculation-required", reason: "source-provenance-missing" },
      ],
      asked,
    );
    expect(parsed?.get(id(1))).toEqual({ status: "usable" });
    expect(parsed?.get(id(2))).toEqual({ status: "recalculation-required", reason: "source-provenance-missing" });
    expect(parsed?.get(id(3))).toEqual({ status: "check-failed" });
  });

  it("refuses answers for ids that were not asked for, unknown states and inconsistent reasons", () => {
    expect(parseEligibility([{ calculation_id: id(9), status: "usable", reason: null }], asked)).toBeNull();
    expect(parseEligibility([{ calculation_id: id(1), status: "maybe", reason: null }], asked)).toBeNull();
    expect(parseEligibility([{ calculation_id: id(1), status: "recalculation-required", reason: null }], asked)).toBeNull();
    expect(parseEligibility([{ calculation_id: id(1), status: "usable", reason: "x" }], asked)).toBeNull();
    expect(parseEligibility({}, asked)).toBeNull();
  });

  it("checks only SPEICHERGRENZE calculations without a saved evaluation, in batches", () => {
    const rows = [row(1, "2026-12-01T10:00:00Z"), row(2, "2026-12-02T10:00:00Z"), row(3, "2026-12-03T10:00:00Z", { product_key: "pvshadow" })];
    expect(idsNeedingEligibility(rows, new Map([[id(1), evaluation(1, "2026-12-05T10:00:00Z")]]))).toEqual([id(2)]);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe("latest reports across both products", () => {
  it("lists SPEICHERGRENZE at calculation time and SPEICHERWERT at evaluation time, newest first", () => {
    const rows = [
      row(1, "2026-12-10T09:00:00Z"),
      row(2, "2026-12-12T09:00:00Z"),
      row(3, "2026-12-14T09:00:00Z"),
    ];
    const reports = latestReports(rows, on([evaluation(2, "2026-12-16T13:05:00Z", { evaluationCount: 3 })]));
    expect(reports.map((r) => `${r.kind}:${r.row.id.slice(-1)}`)).toEqual([
      "speicherwert:2",
      "speichergrenze:3",
      "speichergrenze:2",
      "speichergrenze:1",
    ]);
    const saved = reports[0];
    expect(saved.href).toBe(
      `https://speicherwert.pvnavigator.de/berechnung/${id(2)}?auftrag=${JOB}&bewertung=${PRICING(2)}`,
    );
    expect(reports[1].href).toBe(`https://speicher.pvnavigator.de/result/${id(3)}`);
  });

  it("shows at most 10 reports", () => {
    const rows = Array.from({ length: 8 }, (_, i) => row(i + 1, `2026-12-0${i + 1}T09:00:00Z`));
    const evaluations = rows.map((r, i) => evaluation(i + 1, `2026-12-1${i}T09:00:00Z`));
    const reports = latestReports(rows, on(evaluations));
    expect(reports).toHaveLength(10);
    // All eight evaluations are newer than every calculation.
    expect(reports.slice(0, 8).every((r) => r.kind === "speicherwert")).toBe(true);
    expect(reports.slice(8).map((r) => r.row.id)).toEqual([id(8), id(7)]);
  });

  it("shows SPEICHERGRENZE only when SPEICHERWERT is off or its list failed, and never a foreign evaluation", () => {
    const rows = [row(1, "2026-12-10T09:00:00Z")];
    expect(latestReports(rows, { kind: "off" }).map((r) => r.kind)).toEqual(["speichergrenze"]);
    expect(latestReports(rows, on(null)).map((r) => r.kind)).toEqual(["speichergrenze"]);
    expect(latestReports(rows, on([evaluation(7, "2026-12-16T13:05:00Z")])).map((r) => r.kind)).toEqual(["speichergrenze"]);
    expect(latestReports([row(2, "2026-12-10T09:00:00Z", { product_key: "pvshadow" })], on([]))).toEqual([]);
  });
});

describe("financial report slot", () => {
  const calc = row(1, "2026-12-10T09:00:00Z");

  it("opens the newest saved evaluation of exactly this calculation", () => {
    const slot = financialSlot(calc, on([evaluation(1, "2026-12-16T13:05:00Z", { evaluationCount: 3 })]));
    expect(slot).toMatchObject({ kind: "evaluated", evaluation: { evaluationCount: 3 } });
    if (slot.kind === "evaluated") expect(slot.href).toContain(`/berechnung/${id(1)}?auftrag=${JOB}&bewertung=${PRICING(1)}`);
  });

  it("keeps a saved evaluation reachable when the check failed", () => {
    const slot = financialSlot(calc, on([evaluation(1, "2026-12-16T13:05:00Z")], new Map([[id(1), { status: "check-failed" }]])));
    expect(slot.kind).toBe("evaluated");
  });

  it("distinguishes eligible, recalculation required, unusable and a temporary failure", () => {
    const states = (verdict: SpeicherwertEligibility | null) =>
      financialSlot(calc, on([], new Map(verdict ? [[id(1), verdict]] : [])));
    expect(states({ status: "usable" })).toEqual({ kind: "eligible", href: `https://speicherwert.pvnavigator.de/berechnung/${id(1)}` });
    expect(states({ status: "recalculation-required", reason: "legacy-ev-first-baseline" })).toEqual({ kind: "recalculation-required", reason: "legacy-ev-first-baseline" });
    expect(states({ status: "invalid" })).toEqual({ kind: "invalid" });
    expect(states({ status: "check-failed" })).toEqual({ kind: "check-failed" });
    expect(states(null)).toEqual({ kind: "check-failed" });
    expect(financialSlot(calc, on([], null))).toEqual({ kind: "check-failed" });
    expect(financialSlot(calc, on(null))).toEqual({ kind: "list-failed" });
    expect(financialSlot(calc, { kind: "off" })).toEqual({ kind: "off" });
    expect(financialSlot({ ...calc, product_key: "pvshadow" }, on([]))).toEqual({ kind: "off" });
  });
});

describe("tariff display", () => {
  it("shows the entered cents, not float noise of the stored EUR value", () => {
    expect(formatCt(32.549999999999996)).toBe("32,55 ct/kWh");
    expect(formatCt(8)).toBe("8 ct/kWh");
    expect(tariffLine(evaluation(1, "2026-12-16T13:05:00Z"))).toBe("Strom 32,55 ct/kWh · Einspeisung 7,86 ct/kWh");
    expect(tariffLine(evaluation(1, "2026-12-16T13:05:00Z", { feedInCtPerKwh: null }))).toBe("Strom 32,55 ct/kWh");
  });
});
