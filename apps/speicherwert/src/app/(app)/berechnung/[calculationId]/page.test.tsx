import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sourceRow } from "@/test/sourceRows";

const ID = "ab0b27a9-30a1-469c-99ca-679aa597f80f";
const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  loadSourceRow: vi.fn(),
  rpc: vi.fn(),
  limitations: [] as string[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/auth", () => ({ getServerUser: async () => mocks.user }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({}) }));
vi.mock("@/server/readiness", () => ({ serverReadiness: async () => ({ ready: true, problems: [], limitations: mocks.limitations, simulationBuildId: "local:t" }) }));
vi.mock("@/server/serviceClient", () => ({ createServiceRoleClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/server/flow", () => ({ SPEICHER_GRENZE_PRODUCT_KEY: "speicher_grenze", loadSourceRow: mocks.loadSourceRow }));

import BerechnungPage from "./page";

const render = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await BerechnungPage({ params: Promise.resolve({ calculationId: ID }), searchParams: Promise.resolve(query) }),
  );
const answer = (over: object = {}) => ({
  data: [{ calculation_id: ID, status: "valid", mismatched: [], pv_weather_stored: true, ...over }],
  error: null,
});

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SPEICHERWERT_CALCULATION_ENABLED", "1");
  for (const name of ["NEXT_PUBLIC_HUB_URL", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SPEICHER_GRENZE_URL"]) vi.stubEnv(name, "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.user = { id: "user-1" };
  mocks.limitations = [];
  const { snapshot_ev, snapshot_presentation, ...row } = sourceRow(ID);
  mocks.loadSourceRow.mockReset().mockResolvedValue({ ...row, result_snapshot: { ev: snapshot_ev, presentation: snapshot_presentation } });
  mocks.rpc.mockReset().mockResolvedValue(answer());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/berechnung/[calculationId]", () => {
  it("opens empty tariff entry for exactly this calculation", async () => {
    const html = await render();
    expect(mocks.loadSourceRow).toHaveBeenCalledWith(expect.anything(), ID);
    expect(html).toContain("Teststraße 1, 80331 München");
    expect(html).toMatch(/id="price-import"[^>]*value=""/);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("keeps the price fields on screen on mobile until a calculation starts", async () => {
    const entry = await render();
    expect(entry).not.toContain("sw-form-column");
    expect(entry).not.toContain("Eingabedaten anzeigen");
    // Prices in the URL start the calculation on load: the panel is collapsed at once.
    const resumed = await render({ strompreis: "35", einspeisung: "8" });
    expect(resumed).toContain("sw-form-column");
    expect(resumed).toContain("Eingabedaten anzeigen");
  });

  it("sends a signed-out visitor to the sign-in that returns to this calculation", async () => {
    mocks.user = null;
    const html = await render();
    expect(html).toContain(`href="https://pvnavigator.de/anmelden?next=speicherwert-calculation%3A${ID}"`);
    expect(mocks.loadSourceRow).not.toHaveBeenCalled();
  });

  it("says before tariff entry when a new calculation is required", async () => {
    mocks.rpc.mockResolvedValue(answer({ status: "missing" }));
    const html = await render();
    expect(html).toContain("Neuberechnung nötig");
    expect(html).toContain(`href="https://speichergrenze.pvnavigator.de/result/${ID}"`);
    expect(html).not.toContain("price-import");
  });

  it("offers a retry when the check or the read fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    const checkFailed = await render();
    mocks.loadSourceRow.mockRejectedValue(new Error("calculations read failed"));
    const readFailed = await render();
    for (const html of [checkFailed, readFailed]) {
      expect(html).toContain("Erneut prüfen");
      expect(html).not.toContain("Neuberechnung nötig");
      expect(html).not.toContain("price-import");
    }
  });

  it("holds back only EV-first calculations while the baseline v3 migration is missing", async () => {
    mocks.limitations = ["ev-first-baseline-migration-missing"];
    expect(await render()).toMatch(/id="price-import"/);

    const row = await mocks.loadSourceRow();
    mocks.loadSourceRow.mockResolvedValue({
      ...row,
      input: { ...row.input, ev: { enabled: true, annualKm: 15000, chargingStrategy: "pv-surplus" } },
      result_snapshot: {
        ...row.result_snapshot,
        ev: { enabled: true },
        zero_storage_baseline_version: "zero-storage-baseline/v3",
        speicherGrenz: { averageLoadWithoutStorageKwhAnnual: 7200 },
      },
    });
    const held = await render();
    expect(held).toContain("derzeit nicht verfügbar");
    expect(held).not.toContain("price-import");
    mocks.limitations = [];
    expect(await render()).toMatch(/id="price-import"/);
  });

  it("answers 404 for a calculation the user does not own", async () => {
    mocks.loadSourceRow.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("NOT_FOUND");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
