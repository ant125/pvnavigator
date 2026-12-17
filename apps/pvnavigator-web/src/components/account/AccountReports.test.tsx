/**
 * Overview and history with both products: one address with three
 * calculations (one evaluated with three tariff variants, one eligible, one
 * that needs a new calculation), further addresses with an unusable source
 * and a failed check.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/trustpilot", () => ({
  recordTrustpilotClick: vi.fn(async () => "saved"),
  recordTrustpilotShown: vi.fn(async () => {}),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/konto",
  useRouter: () => ({ replace: () => undefined, refresh: () => undefined }),
}));

import type { AccountSpeicherwert, SpeicherwertEligibility, SpeicherwertEvaluationSummary } from "@/lib/accountReports";
import type { CalculationListRow } from "@/lib/calculationsList";
import { AccountCalculations } from "./AccountCalculations";
import { FINANCIAL_SLOT_TEXT } from "./CalculationsHistory";
import { AccountOverview } from "./AccountOverview";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const JOB = "33333333-3333-4333-8333-333333333333";
const NEWEST_PRICING = "44444444-4444-4444-8444-000000000003";
const SW = "https://speicherwert.pvnavigator.de";
const SG = "https://speicher.pvnavigator.de";
const AUGSBURG = "Branderstraße 44, 86154 Augsburg";

const row = (n: number, createdAt: string, over: Partial<CalculationListRow> = {}): CalculationListRow => ({
  id: id(n),
  product_key: "speicher_grenze",
  name: "SpeicherGrenze",
  summary_address: AUGSBURG,
  address_key: "augsburg",
  summary_pv_kwp: 12.28,
  summary_consumption_kwh: 4500,
  heat_pump_enabled: false,
  ev_enabled: false,
  pv_surfaces: [{}, {}, {}],
  created_at: createdAt,
  updated_at: createdAt,
  ...over,
});

const rows: CalculationListRow[] = [
  row(1, "2026-12-01T08:00:00Z"),
  row(2, "2026-12-10T09:12:00Z", {
    heat_pump_enabled: true,
    heat_pump_technology: "luftwasser",
    heat_pump_consumption_kwh: 3000,
  }),
  row(3, "2026-12-16T12:58:00Z", {
    ev_enabled: true,
    ev_annual_km: 15000,
    ev_charging_strategy: "pv-surplus",
    backup_reserve_kwh: 2,
  }),
  row(4, "2026-11-20T10:00:00Z", { summary_address: "Marienplatz 8, 80331 München", address_key: "muenchen" }),
  row(5, "2026-11-21T10:00:00Z", { summary_address: "Domplatz 1, 93047 Regensburg", address_key: "regensburg" }),
];

const evaluation: SpeicherwertEvaluationSummary = {
  calculationId: id(2),
  jobId: JOB,
  pricingId: NEWEST_PRICING,
  pricedAt: "2026-12-16T13:05:00Z",
  evaluationCount: 3,
  importCtPerKwh: 32.549999999999996,
  feedInCtPerKwh: 7.86,
};

const eligibility = new Map<string, SpeicherwertEligibility>([
  [id(1), { status: "recalculation-required", reason: "legacy-ev-first-baseline" }],
  [id(3), { status: "usable" }],
  [id(4), { status: "invalid" }],
  [id(5), { status: "check-failed" }],
]);

const on = (over: Partial<Extract<AccountSpeicherwert, { kind: "on" }>> = {}): AccountSpeicherwert => ({
  kind: "on",
  evaluations: new Map([[evaluation.calculationId, evaluation]]),
  eligibility,
  ...over,
});

const overviewProps = { hasInvoices: false, calculateUrl: `${SG}/calculate` };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SPEICHER_GRENZE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("Übersicht: latest reports of both products", () => {
  it("labels each report by product and opens it directly, newest first", () => {
    const html = renderToStaticMarkup(<AccountOverview {...overviewProps} calculations={rows} speicherwert={on()} />);
    const evaluationUrl = `${SW}/berechnung/${id(2)}?auftrag=${JOB}&amp;bewertung=${NEWEST_PRICING}`;
    expect(html).toContain(`href="${evaluationUrl}"`);
    expect(html).toContain(`href="${SG}/result/${id(3)}"`);
    expect(count(html, 'class="ac-report"')).toBe(6);
    expect(count(html, 'data-product="speicherwert"')).toBeGreaterThanOrEqual(1);
    // Newest first: the evaluation (16.12., 14:05) before the calculation of 16.12., 13:58.
    expect(html.indexOf(evaluationUrl)).toBeLessThan(html.indexOf(`${SG}/result/${id(3)}`));
    expect(html).toContain("Bewertet 16.12.2026, 14:05 · Strom 32,55 ct/kWh · Einspeisung 7,86 ct/kWh");
    expect(html).toContain("Grundlage: Berechnung vom 10.12.2026, 10:12 · Haushalt + Wärmepumpe · 3 Preisvarianten, die neueste wird geöffnet");
    expect(html).toContain("Berechnet 16.12.2026, 13:58 · PV 12,28 kWp · 3 Flächen · Haushalt 4.500 kWh/a");
    expect(html).toContain("Haushalt + Elektroauto");
    expect(html).toContain("1 mit SPEICHERWERT-Bewertung");
    expect(html).toContain('href="/konto/berechnungen"');
  });

  it("opens the financial report and its exact technical source from the saved evaluation row", () => {
    const html = renderToStaticMarkup(<AccountOverview {...overviewProps} calculations={rows} speicherwert={on()} />);
    const swRow = html.split('<li class="ac-report"').find((part) => part.includes('data-product="speicherwert"')) ?? "";
    expect(swRow).toContain(
      `href="${SW}/berechnung/${id(2)}?auftrag=${JOB}&amp;bewertung=${NEWEST_PRICING}" class="ac-btn ac-btn--sw" data-opens="speicherwert" aria-label="Speicherwert-Bericht öffnen: ${AUGSBURG}">Speicherwert-Bericht öffnen`,
    );
    expect(swRow).toContain(
      `href="${SG}/result/${id(2)}" class="ac-btn ac-btn--sg" data-opens="speichergrenze" aria-label="Speichergrenze-Bericht öffnen: ${AUGSBURG}">Speichergrenze-Bericht öffnen`,
    );
    // Financial report first, then its source.
    expect(swRow.indexOf('data-opens="speicherwert"')).toBeLessThan(swRow.indexOf('data-opens="speichergrenze"'));
    // Technical rows open only their own report.
    expect(count(html, 'data-opens="speicherwert"')).toBe(1);
    expect(count(html, 'data-opens="speichergrenze"')).toBe(6);
    expect(html).not.toContain("SPEICHERWERT öffnen");
    expect(html).not.toContain("SPEICHERGRENZE öffnen");
  });

  it("links the technical source by source_calculation_id, also outside the latest ten and at a shared address", () => {
    // Twelve newer calculations at the same address push the source out of the latest ten.
    const newer = Array.from({ length: 12 }, (_, i) => row(20 + i, `2026-12-${String(i + 2).padStart(2, "0")}T08:00:00Z`));
    const source = row(2, "2026-11-01T08:00:00Z");
    const html = renderToStaticMarkup(
      <AccountOverview {...overviewProps} calculations={[...newer, source]} speicherwert={on()} />,
    );
    expect(count(html, 'class="ac-report"')).toBe(10);
    // The only link to the source report is the one on its evaluation row.
    expect(count(html, `href="${SG}/result/${id(2)}"`)).toBe(1);
    const swRow = html.split('<li class="ac-report"').find((part) => part.includes('data-product="speicherwert"')) ?? "";
    expect(swRow).toContain(`href="${SG}/result/${id(2)}"`);
    expect(swRow).not.toMatch(new RegExp(`${SG}/result/(?!${id(2)})`));
  });

  it("shows at most ten reports", () => {
    const many = Array.from({ length: 12 }, (_, i) => row(10 + i, `2026-12-${String(i + 1).padStart(2, "0")}T08:00:00Z`));
    const html = renderToStaticMarkup(<AccountOverview {...overviewProps} calculations={many} speicherwert={on()} />);
    expect(count(html, 'class="ac-report"')).toBe(10);
  });

  it("keeps the technical reports and says so when the saved evaluations could not be loaded", () => {
    const html = renderToStaticMarkup(
      <AccountOverview {...overviewProps} calculations={rows} speicherwert={on({ evaluations: null })} />,
    );
    expect(html).toContain("Gespeicherte SPEICHERWERT-Bewertungen konnten gerade nicht geladen werden");
    expect(count(html, 'class="ac-report"')).toBe(5);
    expect(html).not.toContain("auftrag=");
  });

  it("shows no SPEICHERWERT element while the account flag is off", () => {
    const html = renderToStaticMarkup(<AccountOverview {...overviewProps} calculations={rows} />);
    expect(html).not.toContain("SPEICHERWERT");
    expect(html).not.toContain("Speicherwert-Bericht");
    expect(html).not.toContain(SW);
    expect(count(html, 'class="ac-report"')).toBe(5);
    expect(count(html, 'aria-label="Speichergrenze-Bericht öffnen:')).toBe(5);
  });
});

describe("Meine Berechnungen: technical and financial report per calculation", () => {
  const render = (speicherwert: AccountSpeicherwert) =>
    renderToStaticMarkup(<AccountCalculations calculations={rows} calculateUrl={`${SG}/calculate`} speicherwert={speicherwert} />);

  it("groups several calculations of one address and tells them apart", () => {
    const html = render(on());
    expect(count(html, AUGSBURG)).toBeGreaterThanOrEqual(1);
    expect(html).toContain("3 Berechnungen · 1 mit SPEICHERWERT · zuletzt 16.12.2026");
    expect(html).toContain("Berechnung 3 von 3 · 16.12.2026, 13:58");
    expect(html).toContain("Berechnung 2 von 3 · 10.12.2026, 10:12");
    expect(html).toContain("Berechnung 1 von 3 · 01.12.2026, 09:00");
    expect(html).toContain("Haushalt + Wärmepumpe");
    expect(html).toContain("<b>Wärmepumpe</b> Luft/Wasser · 3.000 kWh/a");
    expect(html).toContain("<b>E-Auto</b> 15.000 km/a · PV-Überschussladen");
    expect(html).toContain("<b>Notstromreserve</b> 2 kWh");
    // Every SPEICHERGRENZE calculation keeps its technical report.
    for (const n of [1, 2, 3, 4, 5]) expect(html).toContain(`href="${SG}/result/${id(n)}"`);
  });

  it("opens the newest saved evaluation of exactly that calculation", () => {
    const html = render(on());
    expect(count(html, 'aria-label="Speicherwert-Bericht öffnen:')).toBe(1);
    expect(html).toContain(`href="${SW}/berechnung/${id(2)}?auftrag=${JOB}&amp;bewertung=${NEWEST_PRICING}"`);
    expect(count(html, ">Speicherwert-Bericht öffnen <")).toBe(1);
    expect(count(html, ">Speichergrenze-Bericht öffnen <")).toBe(5);
    expect(html).not.toContain("SPEICHERWERT öffnen");
    expect(html).not.toContain("SPEICHERGRENZE öffnen");
    expect(html).toContain("3 Preisvarianten gespeichert – geöffnet wird die neueste.");
    expect(html).toContain("Bewertet am 16.12.2026, 14:05");
  });

  it("offers a new evaluation only for an eligible calculation and explains the other states", () => {
    const html = render(on());
    expect(count(html, 'aria-label="Speicherwert berechnen:')).toBe(1);
    expect(html).toContain(`href="${SW}/berechnung/${id(3)}"`);
    expect(html).not.toContain(`href="${SW}/berechnung/${id(1)}"`);
    expect(html).not.toContain(`href="${SW}/berechnung/${id(4)}"`);
    expect(html).not.toContain(`href="${SW}/berechnung/${id(5)}"`);
    expect(html).toContain(FINANCIAL_SLOT_TEXT.recalculation);
    expect(html).toContain('data-reason="legacy-ev-first-baseline"');
    expect(html).toContain(FINANCIAL_SLOT_TEXT.invalid);
    expect(html).toContain(FINANCIAL_SLOT_TEXT.checkFailed);
    // A temporary failure is not presented as a need to recalculate.
    expect(html).toMatch(/data-state="check-failed"[^]*?data-tone="temporary"/);
    expect(html).toMatch(/data-state="recalculation-required"[^]*?data-tone="attention"/);
  });

  it("keeps saved evaluations available when every check failed", () => {
    const failed = new Map<string, SpeicherwertEligibility>([...eligibility.keys()].map((k) => [k, { status: "check-failed" }]));
    const html = render(on({ eligibility: failed }));
    expect(count(html, 'aria-label="Speicherwert-Bericht öffnen:')).toBe(1);
    expect(html).not.toContain("Speicherwert berechnen");
    expect(count(html, FINANCIAL_SLOT_TEXT.checkFailed)).toBe(4);
  });

  it("says the list is unavailable instead of offering a new evaluation", () => {
    const html = render(on({ evaluations: null, eligibility: null }));
    expect(count(html, FINANCIAL_SLOT_TEXT.listFailed)).toBe(5);
    expect(html).not.toContain("Speicherwert berechnen");
    expect(html).not.toContain("Speicherwert-Bericht öffnen");
  });

  it("is SPEICHERGRENZE-only while the account flag is off", () => {
    const html = render({ kind: "off" });
    expect(html).not.toContain("SPEICHERWERT");
    expect(html).not.toContain("Speicherwert berechnen");
    expect(html).not.toContain("Speicherwert-Bericht");
    expect(count(html, 'aria-label="Speichergrenze-Bericht öffnen:')).toBe(5);
  });
});
