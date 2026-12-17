import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sessionRpc: vi.fn(),
  serviceRpc: vi.fn(),
  service: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.sessionRpc }) }));
vi.mock("@/lib/supabase/serviceRole", () => ({
  createServiceRoleClient: () => (mocks.service ? { rpc: mocks.serviceRpc } : null),
}));

import type { CalculationListRow } from "./calculationsList";
import {
  ELIGIBILITY_BATCH_SIZE,
  isAccountSpeicherwertEnabled,
  loadAccountSpeicherwert,
  loadEligibility,
  withEligibility,
} from "./speicherwertSummaries";

const USER = "99999999-9999-4999-8999-999999999999";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (n: number): CalculationListRow => ({
  id: id(n),
  product_key: "speicher_grenze",
  name: "SpeicherGrenze",
  summary_address: "Teststraße 1, 80331 München",
  summary_pv_kwp: 10,
  summary_consumption_kwh: 4000,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
});
const listRow = (n: number) => ({
  source_calculation_id: id(n),
  job_id: "33333333-3333-4333-8333-333333333333",
  pricing_id: `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`,
  priced_at: "2026-12-16T13:05:00+00:00",
  evaluation_count: 2,
  import_ct_per_kwh: 35,
  feed_in_ct_per_kwh: 8,
});

beforeEach(() => {
  vi.stubEnv("ACCOUNT_SPEICHERWERT_ENABLED", "1");
  mocks.service = true;
  mocks.sessionRpc.mockReset();
  mocks.serviceRpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("account flag", () => {
  it("is on only for exactly 1, and off means no SPEICHERWERT request at all", async () => {
    for (const value of ["", "0", "true", " 1", "yes"]) {
      vi.stubEnv("ACCOUNT_SPEICHERWERT_ENABLED", value);
      expect(isAccountSpeicherwertEnabled()).toBe(false);
      expect(await loadAccountSpeicherwert()).toEqual({ kind: "off" });
    }
    expect(mocks.sessionRpc).not.toHaveBeenCalled();
    expect(await withEligibility(USER, [row(1)], { kind: "off" })).toEqual({ kind: "off" });
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });
});

describe("saved evaluations", () => {
  it("reads the owner-scoped list with the user's session", async () => {
    mocks.sessionRpc.mockResolvedValue({ data: [listRow(1)], error: null });
    const result = await loadAccountSpeicherwert();
    expect(mocks.sessionRpc).toHaveBeenCalledWith("list_speicherwert_evaluations");
    expect(result.kind === "on" && result.evaluations?.get(id(1))?.evaluationCount).toBe(2);
  });

  it("reports a failed or malformed list as not loaded, never as empty", async () => {
    mocks.sessionRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "function not found" } });
    expect(await loadAccountSpeicherwert()).toEqual({ kind: "on", evaluations: null, eligibility: null });
    mocks.sessionRpc.mockResolvedValueOnce({ data: [{ ...listRow(1), job_id: "x" }], error: null });
    expect(await loadAccountSpeicherwert()).toEqual({ kind: "on", evaluations: null, eligibility: null });
    mocks.sessionRpc.mockRejectedValueOnce(new Error("fetch failed"));
    expect(await loadAccountSpeicherwert()).toEqual({ kind: "on", evaluations: null, eligibility: null });
  });
});

describe("eligibility check", () => {
  it("checks in batches of 50, at most two at a time, for the verified user", async () => {
    const ids = Array.from({ length: 120 }, (_, i) => id(i + 1));
    let inFlight = 0;
    let maxInFlight = 0;
    mocks.serviceRpc.mockImplementation(async (_fn: string, args: { p_calculation_ids: string[] }) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return { data: args.p_calculation_ids.map((c) => ({ calculation_id: c, status: "usable", reason: null })), error: null };
    });
    const result = await loadEligibility({ rpc: mocks.serviceRpc }, USER, ids);
    expect(mocks.serviceRpc).toHaveBeenCalledTimes(3);
    for (const [fn, args] of mocks.serviceRpc.mock.calls) {
      expect(fn).toBe("check_speicherwert_eligibility");
      expect(args.p_user_id).toBe(USER);
      expect(args.p_calculation_ids.length).toBeLessThanOrEqual(ELIGIBILITY_BATCH_SIZE);
    }
    expect(maxInFlight).toBe(2);
    expect(result.size).toBe(120);
    expect([...result.values()].every((v) => v.status === "usable")).toBe(true);
  });

  it("marks only the ids of a failed batch as a failed check", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => id(i + 1));
    mocks.serviceRpc
      .mockResolvedValueOnce({ data: null, error: { code: "57014", message: "timeout" } })
      .mockResolvedValueOnce({
        data: ids.slice(50).map((c) => ({ calculation_id: c, status: "recalculation-required", reason: "source-pv-missing" })),
        error: null,
      });
    const result = await loadEligibility({ rpc: mocks.serviceRpc }, USER, ids);
    expect(result.get(id(1))).toEqual({ status: "check-failed" });
    expect(result.get(id(50))).toEqual({ status: "check-failed" });
    expect(result.get(id(51))).toEqual({ status: "recalculation-required", reason: "source-pv-missing" });
  });

  it("without the service key every check fails visibly and nothing is called", async () => {
    const result = await loadEligibility(null, USER, [id(1)]);
    expect(result.get(id(1))).toEqual({ status: "check-failed" });
  });

  it("checks only calculations without a saved evaluation, and nothing when the list failed", async () => {
    mocks.sessionRpc.mockResolvedValue({ data: [listRow(1)], error: null });
    mocks.serviceRpc.mockResolvedValue({ data: [{ calculation_id: id(2), status: "usable", reason: null }], error: null });
    const result = await withEligibility(USER, [row(1), row(2)], await loadAccountSpeicherwert());
    expect(mocks.serviceRpc).toHaveBeenCalledWith("check_speicherwert_eligibility", { p_user_id: USER, p_calculation_ids: [id(2)] });
    expect(result.kind === "on" && result.eligibility?.get(id(2))).toEqual({ status: "usable" });

    mocks.serviceRpc.mockClear();
    const failed = { kind: "on", evaluations: null, eligibility: null } as const;
    expect(await withEligibility(USER, [row(1), row(2)], failed)).toBe(failed);
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });
});
