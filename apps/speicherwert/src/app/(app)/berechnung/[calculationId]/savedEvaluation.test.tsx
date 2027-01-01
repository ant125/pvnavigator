/**
 * /berechnung/<id>?auftrag=<job>&bewertung=<pricing>: a saved evaluation
 * opens exactly as stored. The store reads are stubbed with a synthetic
 * priced job; savedResult, the price inverse, buildJobReport and the page
 * are real.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pricedJob } from "@/test/pricedJobFixture";
import { sourceRow } from "@/test/sourceRows";

const ID = "ab0b27a9-30a1-469c-99ca-679aa597f80f";
const JOB = "33333333-3333-4333-8333-333333333333";
const PRICING = "44444444-4444-4444-8444-444444444444";

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  loadSourceRow: vi.fn(),
  loadStoredPricedJob: vi.fn(),
  checkSourceProvenance: vi.fn(),
  serverReadiness: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/auth", () => ({ getServerUser: async () => mocks.user }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/server/readiness", () => ({ serverReadiness: mocks.serverReadiness }));
vi.mock("@/server/serviceClient", () => ({ createServiceRoleClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/server/flow", () => ({ SPEICHER_GRENZE_PRODUCT_KEY: "speicher_grenze", loadSourceRow: mocks.loadSourceRow }));
vi.mock("@speicherwert/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@speicherwert/store")>()),
  loadStoredPricedJob: mocks.loadStoredPricedJob,
  checkSourceProvenance: mocks.checkSourceProvenance,
}));

import { SpeicherwertStoreError } from "@speicherwert/store";

import BerechnungPage from "./page";

const render = async (query: Record<string, string> = { auftrag: JOB, bewertung: PRICING }) =>
  renderToStaticMarkup(
    await BerechnungPage({ params: Promise.resolve({ calculationId: ID }), searchParams: Promise.resolve(query) }),
  );

const ASSUMPTIONS = {
  importTariff: { grossVariablePriceEurPerKwh: 0.3255 },
  feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }] },
};

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SPEICHERWERT_CALCULATION_ENABLED", "1");
  for (const name of ["NEXT_PUBLIC_HUB_URL", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SPEICHER_GRENZE_URL", "NEXT_PUBLIC_SPEICHERWERT_URL"]) {
    vi.stubEnv(name, "");
  }
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.user = { id: "user-1" };
  const { snapshot_ev, snapshot_presentation, ...row } = sourceRow(ID);
  mocks.loadSourceRow.mockReset().mockResolvedValue({
    ...row,
    summary_address: "Marienplatz 8, 80331 München",
    result_snapshot: { ev: snapshot_ev, presentation: { ...(snapshot_presentation as object), recommendedPlanningSize: 9 } },
  });
  mocks.loadStoredPricedJob.mockReset().mockResolvedValue({
    ...pricedJob(),
    pricingId: PRICING,
    status: "unchanged",
    createdAt: "2026-12-16T13:05:00+00:00",
    assumptions: ASSUMPTIONS,
  });
  mocks.checkSourceProvenance.mockReset().mockResolvedValue({ status: "valid", mismatched: [] });
  mocks.serverReadiness.mockReset().mockResolvedValue({ ready: false, problems: ["schema"], simulationBuildId: null });
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: { message: "unexpected rpc" } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("saved SPEICHERWERT evaluation", () => {
  it("shows the stored evaluation with its prices, without readiness, eligibility or any job request", async () => {
    const html = await render();
    expect(mocks.loadStoredPricedJob).toHaveBeenCalledWith(expect.anything(), {
      sourceCalculationId: ID,
      jobId: JOB,
      pricingId: PRICING,
    });
    // The exact stored tariff, not a default and not the URL.
    expect(html).toMatch(/id="price-import"[^>]*value="32,55"/);
    expect(html).toMatch(/id="price-feed-in"[^>]*value="7,86"/);
    expect(html).toContain("Mit neuen Preisen bewerten");
    expect(html).toContain("16.12.2026");
    expect(html).not.toContain("Berechnung läuft");
    expect(html).not.toContain('data-testid="saved-notice"');
    expect(html).toContain("Die Markierung zeigt die Planungsgröße aus der SPEICHERGRENZE-Berechnung.");
    // Saved results stay reachable while the server is not ready and without the source check.
    expect(mocks.serverReadiness).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("shows a completed EV-first evaluation of an older baseline rule, but offers no new prices", async () => {
    const evFirst = (version: string) => {
      const plain = pricedJob();
      const input = plain.job.source_input as { ev: Record<string, unknown> };
      // EV-first: PV surplus without a phase mode.
      const ev = { ...input.ev };
      delete ev.phaseMode;
      const priced = pricedJob({ evFirst: true, input: { ...input, ev } });
      return {
        ...priced,
        job: { ...priced.job, zero_storage_baseline_version: version },
        pricingId: PRICING, status: "unchanged", createdAt: "2026-12-16T13:05:00+00:00", assumptions: ASSUMPTIONS,
      };
    };
    mocks.loadStoredPricedJob.mockResolvedValue(evFirst("zero-storage-baseline/v2"));
    const html = await render();
    // The stored result itself is shown.
    expect(html).toContain("16.12.2026");
    expect(html).toContain("Kumulierter Speichernutzen");
    expect(html).toContain("Nach 15 Jahren");
    expect(html).not.toContain("nicht lesbar");
    // No price entry; the way to a new calculation instead.
    expect(html).not.toContain("price-import");
    expect(html).not.toContain("Mit neuen Preisen bewerten");
    expect(html).toContain('data-testid="repricing-blocked"');
    expect(html).toContain("eine neue SPEICHERGRENZE-Berechnung nötig");
    expect(html).toContain(`href="https://speichergrenze.pvnavigator.de/result/${ID}"`);

    mocks.loadStoredPricedJob.mockResolvedValue(evFirst("zero-storage-baseline/v3"));
    expect(await render()).toContain("Mit neuen Preisen bewerten");
  });

  it("answers 404 for incomplete or malformed ids and for ids that do not belong together", async () => {
    const queries: Record<string, string>[] = [{ auftrag: JOB }, { bewertung: PRICING }, { auftrag: "x", bewertung: PRICING }, { auftrag: JOB, bewertung: `${PRICING}x` }];
    for (const query of queries) {
      await expect(render(query)).rejects.toThrow("NOT_FOUND");
    }
    expect(mocks.loadStoredPricedJob).not.toHaveBeenCalled();
    mocks.loadStoredPricedJob.mockRejectedValue(new SpeicherwertStoreError("PVN_SPEICHERWERT_NOT_FOUND", "other job"));
    await expect(render()).rejects.toThrow("NOT_FOUND");
  });

  it("answers 404 for a calculation of another account, before any Speicherwert read", async () => {
    mocks.loadSourceRow.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NOT_FOUND");
    expect(mocks.loadStoredPricedJob).not.toHaveBeenCalled();
  });

  it("returns a signed-out visitor to exactly this evaluation after the hub sign-in", async () => {
    mocks.user = null;
    const html = await render();
    const next = encodeURIComponent(`speicherwert-evaluation:${ID}:${JOB}:${PRICING}`);
    expect(html).toContain(`href="https://pvnavigator.de/anmelden?next=${next}"`);
    expect(mocks.loadSourceRow).not.toHaveBeenCalled();
  });

  it("still shows the result when the provenance check is down, without sizing figures and with a note", async () => {
    mocks.checkSourceProvenance.mockRejectedValue(new SpeicherwertStoreError("PVN_SPEICHERWERT_RPC", "timeout"));
    const html = await render();
    expect(html).toContain('data-testid="saved-notice"');
    expect(html).toContain("konnten gerade nicht geprüft werden");
    expect(html).not.toContain("Die Markierung zeigt die Planungsgröße");
    expect(html).toMatch(/id="price-import"[^>]*value="32,55"/);
  });

  it("says so, with a way forward, when the stored evaluation cannot be shown", async () => {
    mocks.loadStoredPricedJob.mockResolvedValue({
      ...(await mocks.loadStoredPricedJob()),
      assumptions: { importTariff: { grossVariablePriceEurPerKwh: 0.3 }, feedInTariff: { segments: [] } },
    });
    const html = await render();
    expect(html).toContain("Gespeicherte Bewertung nicht lesbar");
    expect(html).toContain(`href="https://speicherwert.pvnavigator.de/berechnung/${ID}"`);
    expect(html).not.toContain("price-import");
  });

  it("offers a retry when the database read itself fails", async () => {
    mocks.loadStoredPricedJob.mockRejectedValue(new SpeicherwertStoreError("PVN_SPEICHERWERT_RPC", "connection reset"));
    const html = await render();
    expect(html).toContain("Laden gerade nicht möglich");
    expect(html).not.toContain("price-import");
  });
});
