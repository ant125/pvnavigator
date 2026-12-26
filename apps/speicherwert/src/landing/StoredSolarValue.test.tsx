import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { STORED_SOLAR_INITIAL_STATE, type StoredSolarFormState } from "./storedSolar";
import { INVALID_TEXT, StoredSolarValue, StoredSolarView, VERDICT_TEXT } from "./StoredSolarValue";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/[  ]/g, " ");
const view = (over: Partial<StoredSolarFormState> = {}) =>
  renderToStaticMarkup(<StoredSolarView state={{ ...STORED_SOLAR_INITIAL_STATE, ...over }} onChange={vi.fn()} />);
/** Element structure without text, numbers, state classes or bar fill: what the layout depends on. */
const shape = (html: string) =>
  html
    .replace(/<div class="absolute[^"]*"[^>]*><\/div>/g, "")
    .replace(/>[^<]*</g, "><")
    .replace(/ (value|aria-valuetext|style|data-verdict|checked|aria-invalid)="[^"]*"/g, "")
    .replace(/ checked=""/g, "")
    .replace(/ aria-invalid=""/g, "")
    .replace(/\btext-(ink-muted|ink|danger|warning|accent-text)(?![-\w])|peer-checked:text-white/g, "X")
    .replace(/border-danger/g, "border-field-border");

describe("StoredSolarValue", () => {
  it("shows the default example: 32 ct, 7,70 ct, fixed 90 %", () => {
    const plain = text(renderToStaticMarkup(<StoredSolarValue />));
    expect(plain).toContain("Beispiel: 1 kWh überschüssiger Solarstrom");
    expect(plain).toContain("Ohne Speicher Ins Netz einspeisen");
    expect(plain).toContain("Mit Speicher Später selbst verbrauchen");
    expect(plain).toContain("1 kWh eingespeist");
    expect(plain).toContain("Einspeisevergütung 7,7 ct");
    expect(plain).toContain("0,9 kWh nutzbar");
    expect(plain).toContain("Speicherverluste 0,1 kWh");
    expect(plain).toContain("Vermiedene Stromkosten 28,8 ct");
    expect(plain).toContain("Entgangene Einspeisevergütung minus 7,7 ct");
    expect(plain).toContain("Zusätzlicher finanzieller Nutzen +21,1 ct");
    expect(plain).toContain(VERDICT_TEXT.better);
  });

  it("offers editable numeric fields with the flow's labels and values, and no efficiency control", () => {
    const html = view().replace(/[  ]/g, " ");
    for (const [id, label, value] of [
      ["stored-solar-purchase", "Strompreis", "32"],
      ["stored-solar-feedin", "Einspeisevergütung", "7,70"],
    ] as const) {
      expect(html).toMatch(new RegExp(`<label for="${id}"[^>]*>${label}</label>`));
      const input = html.match(new RegExp(`<input id="${id}"[^>]*>`))?.[0] ?? "";
      expect(input).toContain('type="text"');
      expect(input).toContain('inputMode="decimal"');
      expect(input).toContain(`value="${value}"`);
      expect(input).toContain(`aria-describedby="${id}-note"`);
      expect(html).toContain(`id="${id}-note"`);
    }
    expect(html).not.toContain('type="range"');
    expect(html).not.toContain("Wirkungsgrad (Annahme)");
    expect(html).not.toContain("stored-solar-efficiency");
  });

  it("offers the implemented price growth scenarios as a labelled radio group, 2 % preselected", () => {
    const html = view();
    expect(html).toContain("Strompreissteigerung pro Jahr");
    const radios = html.match(/<input type="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(3);
    expect(radios.map((r) => r.match(/value="(\d)"/)?.[1])).toEqual(["1", "2", "3"]);
    expect(radios.filter((r) => r.includes('checked=""')).map((r) => r.match(/value="(\d)"/)?.[1])).toEqual(["2"]);
    expect(text(html)).not.toMatch(/\b0 %/);
    const third = view({ growthPct: 3 }).match(/<input type="radio"[^>]*>/g) ?? [];
    expect(third.filter((r) => r.includes('checked=""')).map((r) => r.match(/value="(\d)"/)?.[1])).toEqual(["3"]);
  });

  it("shows the time development as per-kWh values, clearly not cumulative", () => {
    const plain = text(view());
    expect(plain).toContain("Derselbe Nutzen im Zeitverlauf");
    expect(plain).toContain("Je 1 kWh im jeweiligen Betriebsjahr, nicht kumuliert.");
    expect(plain).toMatch(/Heute Strompreis 32 ct\/kWh\s+\+21,1 ct/);
    expect(plain).toMatch(/Jahr 5 Strompreis 34,64 ct\/kWh\s+\+23,47 ct/);
    expect(plain).toMatch(/Jahr 10 Strompreis 38,24 ct\/kWh\s+\+26,72 ct/);
    expect(plain).toMatch(/Jahr 15 Strompreis 42,22 ct\/kWh/);
    expect(plain).toContain("Ohne Batteriealterung und Investitionskosten.");
    expect(plain).toContain("Die Berechnung in SPEICHERWERT berücksichtigt die Batteriealterung.");
    expect(plain).toContain("die Einspeisevergütung bleibt konstant");
    for (const bad of ["Ersparnis", "kumuliert in", "Gesamtnutzen"]) expect(plain).not.toContain(bad);
  });

  it("changes only the future rows with the scenario, never today's comparison", () => {
    const today = (html: string) => text(html).split("Derselbe Nutzen im Zeitverlauf")[0];
    expect(today(view({ growthPct: 1 }))).toBe(today(view({ growthPct: 3 })));
    expect(text(view({ growthPct: 1 }))).toMatch(/Jahr 5 Strompreis 33,30 ct\/kWh/);
    expect(text(view({ growthPct: 3 }))).toMatch(/Jahr 5 Strompreis 36,02 ct\/kWh/);
    for (const growthPct of [1, 2, 3]) expect(text(view({ growthPct }))).toMatch(/Heute Strompreis 32 ct\/kWh\s+\+21,1 ct/);
  });

  it("uses the required terminology and discloses the fixed assumption, the example feed-in and the limits", () => {
    const plain = text(view());
    for (const term of [
      "Strompreis",
      "Einspeisevergütung",
      "Vermiedene Stromkosten",
      "Entgangene Einspeisevergütung",
      "Speicherverluste",
      "Zusätzlicher finanzieller Nutzen",
      "Strompreissteigerung pro Jahr",
    ]) {
      expect(plain).toContain(term);
    }
    expect(plain).toContain("Vereinfachtes Modellbeispiel. Keine individuelle Berechnung. Ohne Investitionskosten.");
    expect(plain).toContain("Der Wirkungsgrad von 90 % ist eine vereinfachte Annahme zur Veranschaulichung, nicht der Wert eines simulierten Speichers");
    expect(plain).toContain("Verluste werden nur einmal berücksichtigt");
    expect(plain).toContain("Gemeint ist 1 kWh überschüssiger Strom, nicht 1 kWh Speicherkapazität.");
    expect(plain).toContain("7,70 ct/kWh ist ein Beispielwert");
    expect(plain).toContain("Stand: 26.12.2026");
    expect(plain).toContain("Für Ihre Anlage kann die Vergütung abweichen.");
    for (const bad of ["Rendite", "Gewinn", "garantiert", "Preisgrenze", "Barwert", "Prognose"]) expect(plain).not.toContain(bad);
  });

  it("reacts to price and feed-in, with exact decimals", () => {
    expect(text(view({ purchaseText: "40" }))).toContain("Vermiedene Stromkosten 36 ct");
    expect(text(view({ purchaseText: "40" }))).toContain("+28,3 ct");
    const precise = text(view({ feedInText: "7,77" }));
    expect(precise).toContain("Entgangene Einspeisevergütung minus 7,77 ct");
    expect(precise).toContain("+21,03 ct");
    expect(text(view({ purchaseText: "32,55", feedInText: "7.70" }))).toContain("Vermiedene Stromkosten 29,3 ct");
  });

  it("shows zero and negative benefits with matching wording and colour", () => {
    const zero = view({ purchaseText: "10", feedInText: "9" });
    expect(text(zero)).toContain("Zusätzlicher finanzieller Nutzen 0 ct");
    expect(text(zero)).not.toMatch(/\+0 ct|−0 ct/);
    expect(text(zero)).toContain(VERDICT_TEXT.equal);
    const negative = view({ purchaseText: "10", feedInText: "20" });
    expect(text(negative)).toContain("Zusätzlicher finanzieller Nutzen −11 ct");
    expect(text(negative)).toContain(VERDICT_TEXT.worse);
    expect(negative).toMatch(/text-warning[^"]*"[^>]*>−11/);
    expect(text(negative)).toMatch(/Heute Strompreis 10 ct\/kWh\s+−11 ct/);
    expect(view()).not.toMatch(/text-warning[^"]*"[^>]*>\+21,1/);
  });

  it("never shows stale or plausible numbers for an invalid entry", () => {
    const html = view({ purchaseText: "abc", feedInText: "7,777" });
    const plain = text(html);
    expect(plain).toContain(INVALID_TEXT);
    expect(plain.match(/Bitte gültigen Wert eingeben\./g)).toHaveLength(2);
    expect(plain).toContain("(bis 100 ct/kWh, höchstens zwei Nachkommastellen)");
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(2);
    expect(plain).toContain("Zusätzlicher finanzieller Nutzen —");
    expect(plain).not.toMatch(/\+\d/);
    expect(plain).toMatch(/Heute Strompreis —\s+—/);
    // One invalid field marks only that field.
    expect(view({ feedInText: "-1" }).match(/aria-invalid="true"/g)).toHaveLength(1);
  });

  it("keeps the element structure identical in every state (stable card height)", () => {
    const states: Array<Partial<StoredSolarFormState>> = [
      {},
      { growthPct: 1 },
      { growthPct: 3 },
      { purchaseText: "10", feedInText: "20" },
      { purchaseText: "100", feedInText: "0", growthPct: 3 },
      { purchaseText: "10", feedInText: "9" },
      { purchaseText: "abc", feedInText: "" },
      { feedInText: "100" },
    ];
    expect(new Set(states.map((s) => shape(view(s)))).size).toBe(1);
    // The reading hint and the field notes sit in fixed slots.
    expect(view()).toMatch(/min-h-\[3\.75rem\][^>]*sm:min-h-10[^>]*data-verdict/);
    expect(view().match(/mt-1 min-h-8 text-xs/g)).toHaveLength(2);
  });

  it("keeps bars decorative and announces results politely", () => {
    const html = view();
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/<ol aria-label="Zusätzlicher finanzieller Nutzen je kWh nach Betriebsjahr" aria-live="polite"/);
    // Bars carry no information that the text does not.
    expect(html.match(/aria-hidden="true"[^>]*class="[^"]*(h-3\.5|relative)/g)?.length).toBeGreaterThanOrEqual(6);
  });

  it("feeds both columns from one input state: today's value equals the 'Heute' row for any entry", () => {
    for (const over of [
      {},
      { purchaseText: "40", feedInText: "12,5" },
      { purchaseText: "10", feedInText: "20", growthPct: 1 },
      { purchaseText: "32,55", feedInText: "7,77", growthPct: 3 },
    ] as Array<Partial<StoredSolarFormState>>) {
      const plain = text(view(over));
      const today = plain.match(/Zusätzlicher finanzieller Nutzen ([+−]?[\d,]+ ct)/)?.[1];
      const row = plain.match(/Heute Strompreis [\d,]+ ct\/kWh ([+−]?[\d,]+ ct)/)?.[1];
      expect(today).toBeDefined();
      expect(row).toBe(today);
    }
    // An invalid entry blanks both columns, never one of them.
    const invalid = text(view({ feedInText: "x" }));
    expect(invalid).toContain("Zusätzlicher finanzieller Nutzen —");
    expect(invalid).toMatch(/Heute Strompreis —\s+—/);
  });

  it("places the explanation slot between today's card and the time development", () => {
    const html = renderToStaticMarkup(
      <StoredSolarView state={STORED_SOLAR_INITIAL_STATE} onChange={vi.fn()} explanation={<p>EXPLANATION-SLOT</p>} />,
    );
    const today = html.indexOf('id="stored-solar-title"');
    const slot = html.indexOf("EXPLANATION-SLOT");
    const timeline = html.indexOf('id="stored-solar-timeline-title"');
    expect(today).toBeLessThan(slot);
    expect(slot).toBeLessThan(timeline);
  });
});
