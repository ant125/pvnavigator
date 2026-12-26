import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { EXAMPLE_ROWS, exampleMarginalBenefit } from "./example";
import { ExampleResult, ExampleResultView } from "./ExampleResult";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/[  ]/g, " ");
const view = (capacityKwh: number) => renderToStaticMarkup(<ExampleResultView capacityKwh={capacityKwh} onChange={vi.fn()} />);
const eur = (n: number) => n.toLocaleString("de-DE").replace(/\./g, " ");

describe("ExampleResult", () => {
  it("starts at 8 kWh", () => {
    const html = renderToStaticMarkup(<ExampleResult />);
    expect(html).toMatch(/<input[^>]*type="range"[^>]*value="8"/);
    expect(text(html)).toContain("In 10 Jahren 4 800 €");
  });

  it("shows both horizons and both marginal values consistently for every capacity", () => {
    for (const row of EXAMPLE_ROWS) {
      const plain = text(view(row.capacityKwh));
      expect(plain).toContain(`In 10 Jahren ${eur(row.benefit10Eur)} €`);
      expect(plain).toContain(`In 15 Jahren ${eur(row.benefit15Eur)} €`);
      const marginal = exampleMarginalBenefit(row.capacityKwh);
      if (marginal) {
        expect(plain).toContain(`${row.capacityKwh} kWh → auf ${marginal.toKwh} kWh`);
        expect(plain).toContain(`Zusätzlich in 10 Jahren +${eur(marginal.extra10Eur)} €`);
        expect(plain).toContain(`Zusätzlich in 15 Jahren +${eur(marginal.extra15Eur)} €`);
        expect(plain).toContain("Vergleichen Sie diesen zusätzlichen Nutzen mit dem Aufpreis für einen größeren Batteriespeicher.");
      }
    }
    const plain = text(view(8));
    expect(plain).toContain("8 kWh → auf 9 kWh");
    expect(plain).toContain("Zusätzlich in 10 Jahren +300 €");
    expect(plain).toContain("Zusätzlich in 15 Jahren +450 €");
  });

  it("keeps the marginal section at the upper boundary and shows dashes, never zero", () => {
    const html = view(12);
    const plain = text(html);
    expect(html).toContain("data-boundary");
    expect(plain).toContain("Was bringt 1 kWh mehr?");
    expect(plain).toContain("12 kWh – Ende des Beispiels");
    expect(plain).toContain("Zusätzlich in 10 Jahren");
    expect(plain).toContain("Zusätzlich in 15 Jahren");
    expect(html.match(/<dd[^>]*>.*?<\/dd>/g)?.map((d) => text(d).trim())).toEqual(["— nicht verfügbar", "— nicht verfügbar"]);
    expect(plain).toContain("Vergleichen Sie diesen zusätzlichen Nutzen mit dem Aufpreis für einen größeren Batteriespeicher.");
    expect(plain).not.toContain("→");
    expect(plain).toContain("In 10 Jahren 5 550 €");
    expect(html).toMatch(/aria-label="Größere Speichergröße"[^>]*aria-disabled="true"/);
    expect(html).toMatch(/aria-label="Kleinere Speichergröße"[^>]*aria-disabled="false"/);
  });

  it("renders the same element structure at every capacity (stable card height)", () => {
    const shape = (html: string) => html.replace(/>[^<]*</g, "><").replace(/ (class|aria-[a-z]+|data-[a-z]+|value|id)="[^"]*"/g, "").replace(/ data-boundary=""/g, "");
    const shapes = new Set(EXAMPLE_ROWS.map((r) => shape(view(r.capacityKwh).replace(/<span aria-hidden="true">→<\/span>/, ""))));
    // Boundary and regular states differ only by the arrow/“auf” spans inside the transition line.
    expect(shapes.size).toBeLessThanOrEqual(2);
  });

  it("disables the smaller step at the lower boundary only", () => {
    const html = view(6);
    expect(html).toMatch(/aria-label="Kleinere Speichergröße"[^>]*aria-disabled="true"/);
    expect(html).toMatch(/aria-label="Größere Speichergröße"[^>]*aria-disabled="false"/);
    expect(text(html)).toContain("6 kWh → auf 7 kWh");
  });

  it("is operable by keyboard and assistive technology", () => {
    const html = view(8).replace(/[\u00a0\u202f]/g, " ");
    // Native range input (arrow keys), named, with a spoken value and the full range.
    expect(html).toMatch(/<input[^>]*type="range"/);
    expect(html).toContain('aria-label="Nutzbare Kapazität in Kilowattstunden"');
    expect(html).toContain('aria-valuetext="8 kWh"');
    expect(html).toMatch(/min="6"/);
    expect(html).toMatch(/max="12"/);
    expect(html).toMatch(/step="1"/);
    // Native buttons stay focusable at the boundary (aria-disabled, not disabled), results are announced.
    expect(html).toMatch(/<button type="button"[^>]*aria-label="Kleinere Speichergröße"/);
    expect(html).not.toMatch(/\sdisabled(=|\s|>)/);
    expect(html).toContain('aria-live="polite"');
    // The big visual figure is hidden from screen readers; the slider carries the value.
    expect(html).toMatch(/aria-hidden="true"[^>]*>8 kWh</);
  });

  it("discloses the illustrative data and the limitation", () => {
    const plain = text(view(8));
    expect(plain).toContain("Illustrativ");
    expect(plain).toContain("Illustrative Beispielwerte. Keine individuelle Berechnung.");
    expect(plain).toContain("Ohne Abzinsung und ohne Abzug der Anschaffungs-, Installations- und Wartungskosten.");
  });
});
