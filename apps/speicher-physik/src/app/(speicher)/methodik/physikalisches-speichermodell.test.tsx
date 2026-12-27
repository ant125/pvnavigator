import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/methodik/physikalisches-speichermodell",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { getMethodikArticle } from "@/lib/methodik/catalog";
import { SPEICHERMODELL_ROADMAP } from "@/lib/methodik/speichermodellRoadmap";
import {
  SPEICHERMODELL_BACKLINKS,
  SPEICHERMODELL_SOURCES,
} from "@/lib/methodik/speichermodellSources";
import { slugifyHeading } from "@/lib/methodik/headings";

import { PhysikalischesSpeichermodellArticle } from "./_articles/physikalisches-speichermodell";
import ReferenzPage from "./referenz/page";

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

const textOf = (html: string) =>
  decode(html.replace(/<[^>]*>/g, "").replace(/\s+/g, " "));

/** Tags replaced by a space: block boundaries stay separated. */
const spacedTextOf = (html: string) =>
  decode(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "));

const ids = (html: string) =>
  [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

describe("Methodik article: Physikalisches Speichermodell", () => {
  let html = "";
  let text = "";
  let spaced = "";

  beforeAll(() => {
    const article = getMethodikArticle("physikalisches-speichermodell");
    if (!article) throw new Error("catalog entry missing");
    html = renderToStaticMarkup(
      <PhysikalischesSpeichermodellArticle article={article} />
    );
    text = textOf(html);
    spaced = spacedTextOf(html);
  });

  it("is registered in the catalog under its own category", () => {
    const article = getMethodikArticle("physikalisches-speichermodell");
    expect(article?.title).toBe("Physikalisches Speichermodell");
    expect(article?.groupId).toBe("storage-model");
  });

  it("renders the header with kicker, description and model metadata", () => {
    expect(html).toContain("Technische Dokumentation");
    expect(text).toContain(
      "Zeitaufgelöste Simulation von Batteriespeichern in PV-Haushaltssystemen unter Berücksichtigung von Energieflüssen, Umwandlungsverlusten, Leistungsgrenzen und Betriebsstrategien."
    );
    for (const [label, value] of [
      ["Batteriemodell", "1.3.1"],
      ["Physikalisches Berechnungsschema", "1.2.0"],
      ["Simulationsauflösung", "15 Minuten"],
      ["Historische Wetterjahre", "2006–2020"],
      ["Zeitschritte je Modelljahr", "35.040"],
      ["Untersuchte Speicherkapazitäten", "3–30 kWh"],
    ]) {
      expect(spaced, label).toMatch(new RegExp(`${label}\\s+${value}`));
    }
  });

  it("publishes exactly the roadmap sections marked as published, in order", () => {
    const published = SPEICHERMODELL_ROADMAP.filter((s) => s.status === "veröffentlicht");
    expect(published.map((s) => s.number)).toEqual(["01", "02", "03", "04", "05", "06", "07"]);
    const h2 = [...html.matchAll(/<h2[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    expect(h2).toEqual([
      ...published.map((s) => slugifyHeading(s.title)),
      "quellen-und-literatur",
    ]);
  });

  it("renders no planned section and no placeholder text", () => {
    for (const section of SPEICHERMODELL_ROADMAP.filter((s) => s.status === "geplant")) {
      const headings = [...html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map((m) =>
        textOf(m[1])
      );
      expect(headings.join("|"), section.title).not.toContain(section.title);
      expect(ids(html)).not.toContain(slugifyHeading(section.title));
    }
    expect(spaced).not.toMatch(/in Vorbereitung|Platzhalter|coming soon|TODO|lorem/i);
  });

  it("has unique ids and every in-page link resolves to an id", () => {
    const all = ids(html);
    expect(new Set(all).size).toBe(all.length);
    const idSet = new Set(all);
    const hashLinks = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(hashLinks.length).toBeGreaterThan(0);
    for (const target of hashLinks) expect(idSet.has(target), target).toBe(true);
  });

  it("shows every inline citation with the Technische Referenz numbering and resolves it", () => {
    const expected = [
      "[1, Abschn. 9]",
      "[2, S. 28]",
      "[2, Kap. 2.1]",
      "[2, S. 53]",
      "[14, S. 1]",
      "[2, S. 29, Gl. 3.12]",
      "[2, S. 29, Gl. 3.10–3.11]",
      "[14, S. 10 und 14]",
      "[14, S. 9–10, Abb. 6]",
      "[14, S. 14]",
      "[14, S. 14, Abb. 12]",
      "[2, S. 40–41, Kap. 4.2.3]",
    ];
    for (const cite of expected) expect(text, cite).toContain(cite);
    const cites = [...html.matchAll(/<sup id="cite-([^"]+)"/g)];
    expect(cites).toHaveLength(expected.length);
    for (const n of [1, 2, 14]) {
      expect(html).toContain(`href="#quelle-${n}"`);
      expect(ids(html)).toContain(`quelle-${n}`);
    }
  });

  it("cites every listed source and lists every cited source", () => {
    const cited = new Set(
      [...html.matchAll(/href="#quelle-(\d+)"/g)].map((m) => Number(m[1]))
    );
    expect([...cited].sort()).toEqual(
      SPEICHERMODELL_SOURCES.map((s) => s.number).sort()
    );
  });

  it("gives every bibliography backlink a matching cite anchor in the text", () => {
    const idSet = new Set(ids(html));
    for (const link of SPEICHERMODELL_BACKLINKS) {
      expect(idSet.has(`cite-${link.citeId}`), link.citeId).toBe(true);
      expect(html).toContain(`href="#cite-${link.citeId}"`);
    }
  });

  it("links the originals and the verified PDF pages of all sources", () => {
    for (const fragment of [
      "WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=9",
      "WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=28",
      "WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=29",
      "WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=40",
      "WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=41",
      "WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=53",
      "ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf#page=1",
      "ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf#page=9",
      "ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf#page=10",
      "ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf#page=14",
      "https://doi.org/10.1016/j.est.2023.107299",
      "https://solar.htw-berlin.de/publikationen/efficiency-characterization-26-pv-storage-systems/",
    ]) {
      expect(html, fragment).toContain(fragment);
    }
    expect(html).toContain("Einordnung:");
    expect(text).toContain("Wissenschaftliche Grundlage");
    expect(text).toContain("Datengrundlage");
    expect(text).toContain("messtechnische Vergleichsdaten");
    expect(text).toContain("Kein Nachweis einer externen Validierung");
    expect(text).toContain("nicht als Messmittelwerte");
  });

  it("links to the Technische Referenz and the PV article", () => {
    expect(html).toContain('href="/methodik/referenz"');
    expect(html).toContain('href="/methodik/pv-erzeugung"');
  });

  it("renders the energy-flow figure with an accessible name and caption", () => {
    expect(html).toContain('id="abbildung-1"');
    expect(html).toContain('role="img"');
    expect(text).toContain("Abbildung 1 – Energetisches Ersatzmodell des PV-Speichersystems");
    expect(text).toContain("Netzladung nur zur Reservenerhaltung");
    expect(text).toContain("Geschützte Reserve");
    expect(text).toContain("Intern gespeicherte Energie");
  });

  it("renders the time-step figure with default 4 kW → 1 kWh and a labelled slider", () => {
    expect(html).toContain('id="abbildung-2"');
    expect(text).toContain("Abbildung 2 – Energie innerhalb eines Zeitschritts");
    expect(html).toMatch(/type="range"[^>]*min="0"|min="0"[^>]*type="range"/);
    expect(html).toContain('max="10"');
    expect(html).toContain('step="0.5"');
    expect(html).toContain('value="4"');
    // KaTeX annotation of the default equation
    expect(decode(html)).toContain(
      String.raw`E=4\,\mathrm{kW}\cdot0{,}25\,\mathrm{h}=1\,\mathrm{kWh}`
    );
  });

  it("states the simulation scope with production numbers", () => {
    const html2 = decode(html);
    expect(html2).toContain(String.raw`N_{\mathrm{Jahr}}=\frac{8760}{0{,}25}=35040`);
    expect(html2).toContain(String.raw`N_{\mathrm{gesamt}}=15\cdot35040=525600`);
    for (const label of ["35.040", "525.600", "28"]) expect(text).toContain(label);
  });

  it("uses the Technische Referenz notation in the energy table", () => {
    const html2 = decode(html);
    for (const symbol of [
      String.raw`E_{\mathrm{PV}}`,
      String.raw`E_{\mathrm{Bat,ch}}`,
      String.raw`E_{\mathrm{Bat,dis,AC}}`,
      String.raw`E_{\mathrm{Netz,Bezug}}`,
      String.raw`E_{\mathrm{Netz,Ein}}`,
      String.raw`E_{\mathrm{Aux}}`,
      String.raw`E_{\mathrm{Verlust,Bat}}`,
    ]) {
      expect(html2, symbol).toContain(symbol);
    }
  });

  it("section 04: relations, example window and initial state", () => {
    const html2 = decode(html);
    for (const tex of [
      String.raw`s_i=\frac{E_{\mathrm{SOC},i}}{C}`,
      String.raw`E_{\mathrm{SOC},i}=C\cdot s_i`,
      String.raw`SOC_i=100\cdot s_i\,\%`,
      String.raw`s_{\max}=1`,
      String.raw`R_{\mathrm{eff}}=\min(R,C)`,
      String.raw`s_{\min}=\frac{R_{\mathrm{eff}}}{C}`,
      String.raw`C_{\mathrm{Betrieb}}=C-R_{\mathrm{eff}}`,
      String.raw`E_{\mathrm{SOC},0}=R_{\mathrm{eff}}`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    expect(html).toContain('id="abbildung-3"');
    expect(text).toContain("Abbildung 3 – Nutzbare Speicherkapazität und Betriebsfenster");
    for (const level of ["0 %", "20 %", "60 %", "100 %"]) expect(spaced).toContain(level);
    for (const row of [
      "Nutzbare Speicherkapazität 10 kWh",
      "Notstromreserve 2 kWh",
      "Regulär nutzbarer Kapazitätsbereich 8 kWh",
      "Aktueller Ladezustand 60 %",
      "Intern gespeicherte Energie 6 kWh",
      "Aktuell regulär entnehmbare interne Energie 4 kWh",
      "Freier Speicherplatz 4 kWh",
    ]) {
      expect(spaced, row).toContain(row);
    }
    expect(text).toContain("Eigenes Rechenbeispiel.");
    expect(text).toContain("Der Ladezustand von 0 % beziehungsweise 100 %");
  });

  it("section 05: formulas, worked examples and links to the Technische Referenz", () => {
    const html2 = decode(html);
    for (const tex of [
      String.raw`E_{\mathrm{frei},i}=C(s_{\max}-s_i)`,
      String.raw`E_{\mathrm{ch},i}=\min\left(E_{\mathrm{sur,rest},i},\frac{E_{\mathrm{frei},i}}{\eta_{\mathrm{ch}}},B_{\mathrm{ch,rest},i}\right)`,
      String.raw`E_{\mathrm{ch,erf}}=\frac{E_{\mathrm{frei}}}{\eta_{\mathrm{ch}}}`,
      String.raw`E_{\mathrm{ch,erf}}=\frac{1}{0{,}9702}\approx1{,}030715\;\mathrm{kWh}`,
      String.raw`B_{\mathrm{ch}}=5\cdot0{,}25=1{,}25\;\mathrm{kWh}`,
      String.raw`E_{\mathrm{verf},i}=\max(0,C(s_i-s_{\min}))`,
      String.raw`E_{\mathrm{dis,AC},i}=\min\left(E_{\mathrm{Bedarf},i},E_{\mathrm{verf},i}\eta_{\mathrm{dis}},P_{\mathrm{dis,max}}\Delta t\right)`,
      String.raw`E_{\mathrm{dis,AC}}=0{,}5\cdot0{,}9702=0{,}4851\;\mathrm{kWh}`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    for (const cell of [
      "1,030715 kWh",
      "1,000000 kWh",
      "0,030715 kWh",
      "0,469285 kWh",
      "10,000000 kWh",
      "0,4851 kWh",
      "0,0149 kWh",
      "0,5149 kWh",
      "2,0000 kWh",
    ]) {
      expect(text, cell).toContain(cell);
    }
    expect(text).toContain("Die dargestellten Werte wurden für die Ausgabe gerundet.");
    for (const href of [
      "/methodik/referenz#f-05",
      "/methodik/referenz#f-06",
      "/methodik/referenz#batterie-intervall-demo",
    ]) {
      expect(html, href).toContain(`href="${href}"`);
    }
  });

  it("section 06: parameters from the model, formulas, figure and published comparison", () => {
    const html2 = decode(html);
    for (const row of [
      "Energieumwandlung beim Laden",
      "Interner Batteriewirkungsgrad beim Laden",
      "Interner Batteriewirkungsgrad beim Entladen",
      "Energieumwandlung beim Entladen",
    ]) {
      expect(text, row).toContain(row);
    }
    expect(spaced).toMatch(/Energieumwandlung beim Laden.*98 %.*Interner Batteriewirkungsgrad beim Laden.*99 %/);
    for (const tex of [
      String.raw`\eta_{\mathrm{ch}}=0{,}98\cdot0{,}99=0{,}9702`,
      String.raw`\eta_{\mathrm{dis}}=0{,}99\cdot0{,}98=0{,}9702`,
      String.raw`\eta_{\mathrm{RT}}=0{,}9702^2=0{,}94128804`,
      String.raw`\eta_{\mathrm{chem,RT}}=0{,}99^2=0{,}9801`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    expect(text).toContain("rund 94,13 %");
    expect(html).toContain('id="abbildung-4"');
    for (const value of ["1.000,00 Wh", "980,00 Wh", "970,20 Wh", "960,50 Wh", "941,29 Wh", "58,71 Wh"]) {
      expect(spaced.replace(/\u00a0/g, " "), value).toContain(value);
    }
    expect(text).toContain("Eigene Modellrechnung mit 1.000 Wh Eingangsenergie");
    for (const published of ["87,9 % und 98,0 %", "Mittelwert beträgt 96,0 %", "94,9 %", "94,6 %", "Tabelle VI"]) {
      expect(text, published).toContain(published);
    }
    expect(text).toContain("liegen damit auf der optimistischen Seite der veröffentlichten Messwerte");
    expect(text).toContain("Sie wurden nicht als Mittelwerte aus der genannten Untersuchung übernommen.");
  });

  it("section 07: power limit from the production function, figure and example", () => {
    const html2 = decode(html);
    expect(html2).toContain(String.raw`P_{\max}(C)=`);
    expect(html2).toContain(String.raw`E_{\max}=P_{\max}\Delta t`);
    expect(html2).toContain(String.raw`E_{\mathrm{stored}}=1{,}25\cdot0{,}9702=1{,}21275\;\mathrm{kWh}`);
    expect(spaced).toMatch(/3–5 kWh\s+2,5 kW\s+0,625 kWh/);
    expect(spaced).toMatch(/Über 5 bis 30 kWh\s+5,0 kW\s+1,250 kWh/);
    expect(html).toContain('id="abbildung-5"');
    expect(text).toContain("Abbildung 5 – Kapazitätsabhängige Leistungsgrenze");
    expect(text).toContain("keine gemessene Leistungskennlinie eines kommerziellen Batteriespeichers");
    expect(text).toContain("Modellfunktion");
    // 28 simulated capacities are drawn as points
    expect(html.split('r="3.2"').length - 1).toBe(28);
    expect(text).toContain("Der verbleibende Überschuss beträgt 0,75 kWh");
    expect(html).toContain('href="/methodik/referenz#f-05-4"');
  });

  it("links every Technische Referenz target of the article to an existing anchor", () => {
    const referenz = renderToStaticMarkup(<ReferenzPage />);
    const referenzIds = new Set(ids(referenz));
    const targets = [...html.matchAll(/href="\/methodik\/referenz#([^"]+)"/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThanOrEqual(12);
    for (const anchor of targets) expect(referenzIds.has(anchor), anchor).toBe(true);
    // wanted by the owner: F-05.1, F-06.1, F-05, F-06, demo, F-05.3, F-06.2, F-08, F-05.4
    for (const anchor of [
      "f-05-1", "f-06-1", "f-05", "f-06", "batterie-intervall-demo",
      "f-05-3", "f-06-2", "f-08", "f-05-4",
    ]) {
      expect(targets, anchor).toContain(anchor);
    }
  });

  it("registers source [14] in the Technische Referenz with a backlink to F-05", () => {
    const referenz = renderToStaticMarkup(<ReferenzPage />);
    expect(ids(referenz)).toContain("quelle-14");
    expect(ids(referenz)).toContain("cite-f-05-orth-wirkungsgrade");
    expect(referenz).toContain('href="#cite-f-05-orth-wirkungsgrade"');
    expect(textOf(referenz)).toContain("Efficiency characterization of 26 residential photovoltaic battery storage systems");
    // the article links back to the heading used by the Technische Referenz
    expect(ids(html)).toContain("wirkungsgrade-und-umwandlungsverluste");
  });

  it("keeps sections 01–03 intact", () => {
    for (const id of ["modellbeschreibung", "systemgrenzen-und-energiefluesse", "zeitliche-aufloesung-und-simulationszeitraum"]) {
      expect(ids(html)).toContain(id);
    }
    expect(html).toContain('id="abbildung-1"');
    expect(html).toContain('id="abbildung-2"');
  });
});
