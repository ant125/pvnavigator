import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatEurSigned } from "./format";
import { defaultScenario } from "./model";
import { loadSampleReport } from "./sample";
import { SpeicherwertReport } from "./SpeicherwertReport";

const report = loadSampleReport();
const html = renderToStaticMarkup(<SpeicherwertReport report={report} />);
const planning = defaultScenario(report).capacities.find(
  (c) => c.nominalCapacityKwh === report.source.planningCapacityKwh,
)!;

describe("SpeicherwertReport (sample data)", () => {
  it("states once that the figures belong to a reference system, not the user's", () => {
    expect(html).toContain("Referenzanlage");
    expect(html).toContain("nicht für Ihre Anlage");
    // The single "Beispieldaten" label is the page status (beispiel/page.tsx).
    expect(html).not.toContain("Beispieldaten");
    expect(html).not.toContain("Keine Berechnung");
  });

  it("leads with the 10- and 15-year benefit of the planning size at the default 2 %", () => {
    const cells = [...html.matchAll(/sw-overview-label">([^<]+)<\/p><p class="sw-overview-value[^"]*">([^<]+)</g)];
    expect(cells.map((m) => [m[1], m[2]])).toEqual([
      ["Nach 10 Jahren", formatEurSigned(planning.after10Years.benefitEur)],
      ["Nach 15 Jahren", formatEurSigned(planning.after15Years.benefitEur)],
    ]);
    expect(html).toMatch(/aria-checked="true"[^>]*>2 %</);
  });

  it("offers exactly 1 %, 2 % and 3 % price growth", () => {
    const options = [...html.matchAll(/role="radio"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(options).toEqual(["1 %", "2 %", "3 %"]);
  });

  it("names the single reference marker and the sign-aware breakdown rows", () => {
    expect(html).toContain("Planungsgröße aus SPEICHERGRENZE");
    expect(html).not.toContain("Planungsgröße ·"); // no shortened marker caption
    for (const label of [
      "Weniger Netzbezug",
      "Ersparnis beim Netzbezug",
      "Weniger Einspeisung",
      "Entgangene Einspeisevergütung",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain("Vermiedener Netzbezug");
    expect(html).not.toMatch(/Speichergrenze/); // brand spelling only in capitals
  });

  it("gives the 10- and 15-year totals the same type style, with the accent on year 15 only", () => {
    const values = [...html.matchAll(/<p class="(sw-overview-value[^"]*)">/g)].map((m) => m[1]);
    expect(values).toEqual(["sw-overview-value", "sw-overview-value text-accent-text"]);
  });

  it("marks the planning size below the capacity controls", () => {
    expect(html).toContain('<p class="sw-capacity-note">Planungsgröße aus SPEICHERGRENZE</p>');
  });

  it("separates modelled mid-year capacity (71 %) from extrapolated end-of-year capacity (70 %)", () => {
    expect(html).toContain("im 15. Jahr: im Mittel 71");
    expect(html).toContain("am Jahresende 70");
    expect(html).toContain("am Ende des 15. Jahres");
  });

  it("renders all report sections for the tab navigation", () => {
    for (const id of ["wert-overview", "wert-sizes", "wert-breakdown", "wert-basis"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });
});
