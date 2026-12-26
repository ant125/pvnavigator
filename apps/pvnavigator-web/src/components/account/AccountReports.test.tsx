/**
 * „Meine Berechnungen“ with both products: one address with three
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

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const JOB = "33333333-3333-4333-8333-333333333333";
const NEWEST_PRICING = "44444444-4444-4444-8444-000000000003";
const SW = "https://speicherwert.pvnavigator.de";
const SG = "https://speichergrenze.pvnavigator.de";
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
  pv_surfaces: [
    { systemSizeKwP: 6.2, tiltDeg: 35, azimuthDeg: 90 },
    { systemSizeKwP: 4.08, tiltDeg: 35, azimuthDeg: 270 },
    { systemSizeKwP: 2, tiltDeg: 10, azimuthDeg: 180 },
  ],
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

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SPEICHER_GRENZE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

const count = (html: string, needle: string) => html.split(needle).length - 1;

const render = (speicherwert: AccountSpeicherwert, list = rows) =>
  renderToStaticMarkup(<AccountCalculations calculations={list} calculateUrl={`${SG}/calculate`} speicherwert={speicherwert} />);
/** Markup of the entry of one calculation. */
const entry = (html: string, n: number) => {
  const part = html.split("<li class=\"ac-entry\"").find((piece) => piece.startsWith(` data-calculation-id="${id(n)}"`));
  if (!part) throw new Error(`no entry for calculation ${n}`);
  return part;
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Meine Berechnungen: one entry per source calculation under its address", () => {
  it("puts all calculations of an address under one heading, newest first", () => {
    const html = render(on());
    expect(count(html, `<h3>${AUGSBURG}</h3>`)).toBe(1);
    expect(count(html, "<h3>")).toBe(3);
    expect(count(html, 'class="ac-entry"')).toBe(5);
    expect(html).toContain("3 Berechnungen</span>");
    expect(text(html)).toContain("3 Adressen · 5 Berechnungen");
    const order = [3, 2, 1].map((n) => html.indexOf(`data-calculation-id="${id(n)}"`));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Every address is open; nothing is hidden behind a click.
    expect(count(html, '<details class="ac-address" open=""')).toBe(3);
  });

  it("shows date, time and the stored configuration of each calculation", () => {
    const html = render(on());
    expect(text(entry(html, 1))).toContain("01.12.2026 09:00 Uhr");
    expect(text(entry(html, 2))).toContain("10.12.2026 10:12 Uhr");
    expect(text(entry(html, 3))).toContain("16.12.2026 13:58 Uhr");
    for (const n of [1, 2, 3]) {
      expect(text(entry(html, n))).toContain("PV-Leistung 12,28 kWp Dachflächen 3 Haushalt 4.500 kWh/a");
      expect(text(entry(html, n))).toContain("Dach 1 6,2 kWp · Ost · 35° Neigung Dach 2 4,08 kWp · West · 35° Neigung Dach 3 2 kWp · Süd · 10° Neigung");
    }
    expect(text(entry(html, 2))).toContain("Wärmepumpe 3.000 kWh/a Luft/Wasser");
    expect(text(entry(html, 3))).toContain("E-Auto 15.000 km/a PV-Überschussladen Notstromreserve 2 kWh");
    expect(entry(html, 1)).not.toContain("Wärmepumpe");
    expect(entry(html, 1)).not.toContain("E-Auto");
    expect(entry(html, 1)).not.toContain("Notstromreserve");
  });

  it("shows a name the user gave, but no product label in an entry", () => {
    const html = render(on(), [row(3, "2026-12-16T12:58:00Z", { name: "Variante mit Gaube" }), rows[1]]);
    expect(entry(html, 3)).toContain("Variante mit Gaube");
    for (const n of [2, 3]) expect(text(entry(html, n))).not.toMatch(/SPEICHERGRENZE|SPEICHERWERT|SpeicherGrenze/);
  });

  it("keeps both reports of a calculation together, at an address with several calculations", () => {
    const html = render(on());
    const both = entry(html, 2);
    const context = `${AUGSBURG}, Berechnung vom 10.12.2026, 10:12 Uhr`;
    expect(both).toContain(
      `<a href="${SG}/result/${id(2)}" class="ac-open" data-opens="speichergrenze" aria-label="Speichergrenze-Bericht öffnen: ${context}"><span>Speichergrenze-Bericht öffnen</span>`,
    );
    expect(both).toContain(
      `<a href="${SW}/berechnung/${id(2)}?auftrag=${JOB}&amp;bewertung=${NEWEST_PRICING}" class="ac-open" data-opens="speicherwert" aria-label="Speicherwert-Bericht öffnen: ${context}"><span>Speicherwert-Bericht öffnen</span>`,
    );
    expect(text(both)).toContain("Strom 32,55 ct/kWh · Einspeisung 7,86 ct/kWh Neueste von 3 Bewertungen, 16.12.2026");
    // No entry links the report of another calculation.
    for (const n of [1, 2, 3, 4, 5]) {
      const links = [...entry(html, n).matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      expect(links[0]).toBe(`${SG}/result/${id(n)}`);
      expect(links.every((href) => href.includes(id(n)))).toBe(true);
    }
    expect(count(html, 'data-opens="speicherwert"')).toBe(1);
    expect(count(html, 'data-opens="speichergrenze"')).toBe(5);
    expect(html).not.toContain("SPEICHERWERT öffnen");
    expect(html).not.toContain("SPEICHERGRENZE öffnen");
  });

  it("offers a new evaluation only for an eligible calculation and explains the other states", () => {
    const html = render(on());
    expect(count(html, 'aria-label="Speicherwert berechnen:')).toBe(1);
    expect(entry(html, 3)).toContain(`href="${SW}/berechnung/${id(3)}" class="ac-start"`);
    expect(entry(html, 1)).toContain(FINANCIAL_SLOT_TEXT.recalculation);
    expect(entry(html, 1)).toContain('data-reason="legacy-ev-first-baseline"');
    expect(entry(html, 4)).toContain(FINANCIAL_SLOT_TEXT.invalid);
    expect(entry(html, 5)).toContain(FINANCIAL_SLOT_TEXT.checkFailed);
    // A temporary failure is not presented as a need to recalculate.
    expect(html).toContain('data-state="check-failed" data-tone="temporary"');
    expect(html).toContain('data-state="recalculation-required" data-tone="attention"');
  });

  it("keeps saved evaluations available when every check failed", () => {
    const failed = new Map<string, SpeicherwertEligibility>([...eligibility.keys()].map((k) => [k, { status: "check-failed" }]));
    const html = render(on({ eligibility: failed }));
    expect(count(html, 'aria-label="Speicherwert-Bericht öffnen:')).toBe(1);
    expect(html).not.toContain("Speicherwert berechnen");
    expect(count(html, FINANCIAL_SLOT_TEXT.checkFailed)).toBe(4);
  });

  it("says once that the saved evaluations are unavailable instead of offering new ones", () => {
    const html = render(on({ evaluations: null, eligibility: null }));
    expect(count(html, FINANCIAL_SLOT_TEXT.listFailed)).toBe(1);
    expect(html).not.toContain("Speicherwert berechnen");
    expect(html).not.toContain("Speicherwert-Bericht öffnen");
    expect(count(html, 'data-opens="speichergrenze"')).toBe(5);
  });

  it("is SPEICHERGRENZE-only while the account flag is off", () => {
    const html = render({ kind: "off" });
    expect(html).not.toContain("SPEICHERWERT");
    expect(html).not.toContain("Speicherwert berechnen");
    expect(html).not.toContain("Speicherwert-Bericht");
    expect(count(html, 'aria-label="Speichergrenze-Bericht öffnen:')).toBe(5);
  });
});
