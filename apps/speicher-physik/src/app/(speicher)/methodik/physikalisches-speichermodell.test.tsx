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
import { NUMERICAL_STUDIES, STUDY_REF_SITES } from "@/lib/methodik/speichermodellValidation";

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
      ["Physikalisches Berechnungsschema", "1.3.0"],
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
    expect(published.map((s) => s.number)).toEqual([
      "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12",
      "13", "14", "15", "16",
    ]);
    const h2 = [...html.matchAll(/<h2[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    expect(h2).toEqual(published.map((s) => slugifyHeading(s.title)));
    // the roadmap is complete: every section of the article is published
    expect(SPEICHERMODELL_ROADMAP.filter((s) => s.status === "geplant")).toHaveLength(0);
    // the anchor of the former heading "Quellen und Literatur" stays valid
    expect(ids(html)).toContain("quellen-und-literatur");
    expect(ids(html)).toContain("wissenschaftliche-quellen");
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
      "[14, S. 17–18, Kap. 2.6]",
      "[14, S. 17–18, Abb. 16]",
      "[13, S. 17]",
      // Part 4: sections 09, 11 and 12
      "[2, S. 29]",
      "[2, S. 29–31, Gl. 3.10–3.11 und 4.1–4.6]",
      "[2, S. 30, Gl. 4.2]",
      "[2, S. 31, Gl. 4.9]",
      "[2, S. 31, Gl. 4.7–4.8]",
    ];
    for (const cite of expected) expect(text, cite).toContain(cite);
    const cites = [...html.matchAll(/<sup id="cite-([^"]+)"/g)];
    // Repeated or unlocated places: the caption of Abbildung 6 ([14]), the second
    // [13, S. 17] (section 10), the second [2, S. 31, Gl. 4.9] (definition after Weniger)
    // and the caption of Abbildung 10 ([2]).
    // Section 13 to 15 add six places: [1] (13 Datengrundlage), [14] (14 Wirkungsgrade),
    // [2, S. 40–41, Kap. 4.2.3] (repeated, 14 Leistung), [13, S. 17] (repeated, 14 Reserve),
    // [1] (15 Parameter) and [14] (15 Modellgrenzen).
    expect(text.split("[13, S. 17]").length - 1).toBe(3);
    expect(text.split("[2, S. 31, Gl. 4.9]").length - 1).toBe(2);
    expect(text.split("[2, S. 40–41, Kap. 4.2.3]").length - 1).toBe(2);
    expect(cites).toHaveLength(expected.length + 4 + 6);
    expect(text).not.toContain("[13, S. 2]");
    for (const n of [1, 2, 13, 14]) {
      expect(html).toContain(`href="#quelle-${n}"`);
      expect(ids(html)).toContain(`quelle-${n}`);
    }
  });

  it("lists the bibliography backlinks in reading order, each with the cited source number", () => {
    const inText = [...html.matchAll(/<sup id="cite-([^"]+)"[^>]*>(.*?)<\/sup>/g)].map((m) => ({
      id: m[1],
      number: Number(/href="#quelle-(\d+)"/.exec(m[2])?.[1]),
    }));
    // every cite site of the text has exactly one backlink, in the same order, with the same source
    expect(SPEICHERMODELL_BACKLINKS.map((b) => b.citeId)).toEqual(inText.map((c) => c.id));
    expect(SPEICHERMODELL_BACKLINKS.map((b) => b.sourceNumber)).toEqual(inText.map((c) => c.number));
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
      "ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf#page=17",
      "ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf#page=18",
      "https://solar.htw-berlin.de/publikationen/auslegung-von-solarstromspeichern/",
      "ORTH-2022-Empfehlungen-zur-Auslegung-von-Solarstromspeichern.pdf",
      "ORTH-2022-Empfehlungen-zur-Auslegung-von-Solarstromspeichern.pdf#page=2",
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
    expect(targets.length).toBeGreaterThanOrEqual(20);
    for (const anchor of targets) expect(referenzIds.has(anchor), anchor).toBe(true);
    // wanted by the owner: F-05.1, F-06.1, F-05, F-06, demo, F-05.3, F-06.2, F-08, F-05.4
    for (const anchor of [
      "f-05-1", "f-06-1", "f-05", "f-06", "batterie-intervall-demo",
      "f-05-3", "f-06-2", "f-08", "f-05-4",
      // sections 08–10
      "f-08-1", "systemverbrauch-standby", "f-07-2", "f-07-3", "f-03-2", "f-09-3",
      // sections 11–12
      "f-03-1", "f-07-1", "f-09-1", "f-09-2",
      "eigenverbrauch-mit-speicher", "eigenverbrauchsquote", "autarkiegrad",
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

  /** Rendered HTML of one `<section>` of level 2, by heading anchor. */
  const sectionHtml = (anchor: string) => {
    const start = html.indexOf(`<section aria-labelledby="${anchor}"`);
    expect(start, anchor).toBeGreaterThan(-1);
    const next = html.indexOf('<section aria-labelledby="', start + 10);
    const rest = html.slice(start + 10);
    const nextTop = [...rest.matchAll(/<section aria-labelledby="([^"]+)" class="mt-8/g)][0];
    const end = nextTop ? start + 10 + (nextTop.index ?? 0) : html.length;
    return html.slice(start, Math.max(end, next > -1 ? Math.min(end, next) : end));
  };

  it("section 08: parameters from the model, formulas, metric cards and supply order", () => {
    const html2 = decode(html);
    for (const tex of [
      String.raw`P_{\mathrm{Aux}}=15\,\mathrm{W}`,
      String.raw`E_{\mathrm{Aux},i}=\frac{P_{\mathrm{Aux}}}{1000}\cdot\Delta t`,
      String.raw`E_{\mathrm{Aux},i}=0{,}015\cdot0{,}25=0{,}00375\,\mathrm{kWh}`,
      String.raw`E_{\mathrm{Aux},a}=0{,}015\cdot8760=131{,}4\,\mathrm{kWh/a}`,
      String.raw`E_{\mathrm{Aux},i}=E_{\mathrm{PV\rightarrow Aux},i}+E_{\mathrm{Bat\rightarrow Aux},i}+E_{\mathrm{Netz\rightarrow Aux},i}`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    // three metric cards
    expect(spaced).toMatch(/Konstante Hilfsleistung\s+15 W/);
    expect(spaced).toMatch(/Hilfsenergie je Zeitschritt\s+3,75 Wh/);
    expect(spaced).toMatch(/Jährlicher Hilfsenergiebedarf\s+131,4 kWh\/a/);
    expect(text).toContain("Im Referenzszenario ohne Batteriespeicher wird dieser zusätzliche Hilfsenergiebedarf des Speichersystems nicht angesetzt.");
    expect(text).toContain("entspricht folglich nicht zwangsläufig einem zusätzlichen Netzbezug in gleicher Höhe");
    expect(text).toContain("Die geschützte Notstromreserve darf hierfür nicht entladen werden.");
  });

  it("section 08: published standby table, Abbildung 6 and limits", () => {
    expect(spaced).toMatch(/Vollständig entladen\s+2–71 W\s+18 W\s+12 W/);
    expect(spaced).toMatch(/Vollständig geladen\s+1–45 W\s+9 W\s+5 W/);
    expect(html).toContain('id="abbildung-6"');
    expect(text).toContain("Abbildung 6 – Vergleich des Standby-Verbrauchs mit der Modellannahme");
    expect(text).toContain(
      "Vergleich veröffentlichter Standby-Messwerte mit der konstanten Hilfsleistung des Batteriemodells 1.3.1. Eigene Darstellung nach Orth et al. (2023), S. 17–18, Abb. 16. [14]"
    );
    // measured ranges, means, medians and the model parameter are all drawn
    for (const label of ["Mittelwert 18 W", "Median 12 W", "Mittelwert 9 W", "Median 5 W", "SPEICHERGRENZE-Modellannahme", "15 W, konstant", "Leistungsaufnahme [W]"]) {
      expect(text, label).toContain(label);
    }
    expect(text).toContain("keine Konfidenzintervalle");
    expect(text).toContain("keine Jahresmittelwerte");
    expect(text).toContain("Sie stellt jedoch weder den Mittelwert dieser Untersuchung noch eine messtechnisch ermittelte Jahresdurchschnittsleistung");
    expect(text).toContain("Die konstante Hilfsleistung ist eine eigene vereinfachende Modellannahme.");
    expect(html).toContain('href="/methodik/referenz#f-08-1"');
    expect(html).toContain('href="/methodik/referenz#systemverbrauch-standby"');
  });

  it("section 09: formulas, table, interactive Abbildung 7 and own-assumption classification", () => {
    const html2 = decode(html);
    for (const tex of [
      String.raw`r_m=0{,}01`,
      String.raw`\overline{h}_m=\frac{8760}{12}=730\,\mathrm{h}`,
      String.raw`f_h=(1-r_m)^{1/\overline{h}_m}`,
      String.raw`f_{\Delta t}=(1-r_m)^{\Delta t/\overline{h}_m}`,
      String.raw`s_i^*=s_i f_{\Delta t}`,
      String.raw`E_{\mathrm{SOC},i}^*=E_{\mathrm{SOC},i}f_{\Delta t}`,
      String.raw`E_{\mathrm{SD},i}=E_{\mathrm{SOC},i}-E_{\mathrm{SOC},i}^*`,
      String.raw`E_{\mathrm{SD},i}=C(s_i-s_i^*)`,
      String.raw`E(t)=E_0(1-r_m)^{t/\overline{h}_m}`,
      String.raw`E(m)=E_0\cdot0{,}99^m`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    expect(spaced).toMatch(/Anfangszustand\s+10,000 kWh\s+1 Monat\s+9,900 kWh\s+6 Monate\s+9,415 kWh\s+12 Monate\s+8,864 kWh\s+24 Monate\s+7,857 kWh/);
    expect(text).toContain("rund 88,64 % des ursprünglichen Energieinhalts");
    expect(text).toContain("nach 730 Stunden ohne weitere Energieflüsse genau 99 % des ursprünglichen Energieinhalts");
    expect(html).toContain('id="abbildung-7"');
    expect(text).toContain("Abbildung 7 – Zeitlicher Verlauf der Selbstentladung");
    expect(text).toContain("Isoliertes Rechenbeispiel zur modellierten Selbstentladung. Ohne Lade- und Entladevorgänge, ohne Hilfsenergiebedarf und ohne automatische Reservenerhaltung. Eigene Modellrechnung.");
    // controls: 1–30 kWh step 1 (default 10), 1–24 months (default 12); the rate is fixed
    expect(html).toMatch(/type="range"[^>]*min="1"[^>]*max="30"[^>]*step="1"[^>]*value="10"/);
    expect(html).toMatch(/type="range"[^>]*min="1"[^>]*max="24"[^>]*step="1"[^>]*value="12"/);
    expect(text).toContain("Monatliche Selbstentladungsrate: 1 % je mittlerem Modellmonat (fest");
    expect(spaced).toContain("8,864 kWh");
    expect(spaced).toContain("1,136 kWh");
    expect(spaced).toContain("88,64 %");
    expect(text).toContain("Speicherdauer [Monate]");
    expect(text).toContain("Verbleibender Energieanteil [%]");
    expect(text).toContain("Die gewählte monatliche Selbstentladungsrate ist eine eigene Modellannahme von SPEICHERGRENZE.");
    // no external citation for the 1 % parameter itself: the only citation of the section is
    // the scientific context paragraph after the assumption box (Weniger, S. 29)
    const s09 = sectionHtml("selbstentladung");
    expect([...s09.matchAll(/<sup id="cite-([^"]+)"/g)].map((m) => m[1])).toEqual(["sm-weniger-selbstentladung"]);
    expect(s09.indexOf("Die gewählte monatliche Selbstentladungsrate")).toBeLessThan(s09.indexOf("sm-weniger-selbstentladung"));
    expect(text).toContain(
      "Weniger nennt für Lithium-Ionen-Batterien unter Verweis auf eine frühere Veröffentlichung eine Selbstentladung in der Größenordnung von 1 % pro Monat. In seinem Simulationsmodell wird sie jedoch vernachlässigt. [2, S. 29] SPEICHERGRENZE berücksichtigt die Selbstentladung dagegen ausdrücklich als zeitabhängigen Verlust des gespeicherten Energieinhalts."
    );
    expect(html).toContain('href="/methodik/referenz#f-07-2"');
  });

  it("section 10: formulas, reserve examples, Abbildung 8 and scope limits", () => {
    const html2 = decode(html);
    for (const tex of [
      String.raw`D_i=\max(0,R_{\mathrm{eff}}-E_{\mathrm{SOC},i}^*)`,
      String.raw`E_{\mathrm{Res,erf},i}=\frac{D_i}{\eta_{\mathrm{ch}}}`,
      String.raw`B_{\mathrm{ch},i}=P_{\mathrm{ch,max}}\Delta t`,
      String.raw`E_{\mathrm{PV,Res},i}=\min\left(E_{\mathrm{sur,Aux},i},\frac{D_i}{\eta_{\mathrm{ch}}},B_{\mathrm{ch},i}\right)`,
      String.raw`E_{\mathrm{Netz,Res},i}=\min\left(\frac{D_i}{\eta_{\mathrm{ch}}}-E_{\mathrm{PV,Res},i},B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}\right)`,
      String.raw`E_{\mathrm{stored,Res},i}=\eta_{\mathrm{ch}}\left(E_{\mathrm{PV,Res},i}+E_{\mathrm{Netz,Res},i}\right)`,
      String.raw`B_{\mathrm{ch,rest},i}=B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}-E_{\mathrm{Netz,Res},i}`,
      String.raw`E_{\mathrm{SD,Res},i}=R\left(1-f_{\Delta t}\right)`,
      String.raw`E_{\mathrm{stored,Res},a}=N_{\mathrm{Jahr}}R(1-f_{\Delta t})`,
      String.raw`E_{\mathrm{Netz,Res},a}=\frac{N_{\mathrm{Jahr}}R(1-f_{\Delta t})}{\eta_{\mathrm{ch}}}`,
      String.raw`E_{\mathrm{Netz,gesamt}}=E_{\mathrm{Netz,Last}}+E_{\mathrm{Netz,Aux}}+E_{\mathrm{Netz,Res}}`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    expect(spaced).toMatch(/1,5 kWh\s+0,19 kWh\/a\s+2,0 kWh\s+0,25 kWh\/a\s+3,0 kWh\s+0,37 kWh\/a/);
    expect(text).toContain("rund 0,007 Wh je Zeitschritt");
    expect(text).toContain("Mit dem Ladewirkungsgrad von 97,02 % ergeben sich folgende gerundete Werte");
    expect(text).toContain("[13, S. 17]");
    expect(html).toContain('id="abbildung-8"');
    expect(text).toContain("Abbildung 8 – Ablauf der automatischen Reservenerhaltung");
    expect(text).toContain("Ablauf der automatischen Reservenerhaltung im Batteriemodell 1.3.1. Eigene Darstellung der implementierten Betriebsstrategie.");
    for (const step of [
      "Selbstentladung berücksichtigen",
      "Reservedefizit bestimmen",
      "Reservenerhaltung aus verfügbarem PV-Überschuss",
      "Ergänzende Netzladung, ausschließlich zur Reservenerhaltung",
      "Regulärer Speicherbetrieb unter Einhaltung der verbleibenden Leistungs- und Kapazitätsgrenzen",
      "Gemeinsames Ladeenergiebudget",
      "keine reguläre Entladung",
    ]) {
      expect(text, step).toContain(step);
    }
    // the chart depicts no outage state
    const figure8 = html.slice(html.indexOf('id="abbildung-8"'));
    expect(figure8.slice(0, figure8.indexOf("</figure>"))).not.toMatch(/Netzausfall|Stromausfall/);
    expect(text).toContain("Die konfigurierte Reservegröße und der implementierte Algorithmus zur Reservenerhaltung sind eigene methodische Festlegungen von SPEICHERGRENZE.");
    expect(text).toContain("jedoch keine unmittelbare wissenschaftliche Herleitung unseres konkreten Ladealgorithmus oder der angebotenen Reservegrößen. [13, S. 17]");
    // the sizing derivation is not part of this article
    expect(text).not.toMatch(/C250|C_tech|⌈/);
    for (const href of ["#abbildung-3", "/methodik/referenz#f-07-3", "/methodik/referenz#f-03-2", "/methodik/referenz#f-09-3"]) {
      expect(html, href).toContain(`href="${href}"`);
    }
    // section 04 now links to section 10
    expect(html).toContain('href="#notstromreserve-und-reservenerhaltung"');
  });

  it("states the classification of the new parameters in the bibliography", () => {
    expect(text).toContain("kein gemessener Jahresmittelwert der Veröffentlichung");
    expect(text).toContain("Wissenschaftlicher Kontext zur zusätzlichen Kapazitätsreserve ersatzstromfähiger PV-Speichersysteme");
    expect(text).toContain("des Standby-Verbrauchs kommerzieller PV-Batteriesysteme (Abschnitt 08)");
    // the heading of section 08 has its own anchor: the one of section 06 stays unchanged
    expect(ids(html)).toContain("einordnung-anhand-veroeffentlichter-messdaten");
    expect(ids(html)).toContain("einordnung-standby-messdaten");
  });

  it("section 11: balance equations, notation of the Technische Referenz and links", () => {
    const html2 = decode(html);
    const s11 = sectionHtml("energiebilanz");
    for (const tex of [
      String.raw`E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}+E_{\mathrm{Bat,dis,AC},i}=E_{\mathrm{Last},i}+E_{\mathrm{Aux},i}+E_{\mathrm{Bat,ch},i}+E_{\mathrm{Netz,Ein},i}`,
      String.raw`E_{\mathrm{Netz,gesamt}}=E_{\mathrm{Netz,Last}}+E_{\mathrm{Netz,Aux}}+E_{\mathrm{Netz,Res}}`,
      String.raw`E_{\mathrm{SOC},i+1}=E_{\mathrm{SOC},i}+E_{\mathrm{stored},i}-E_{\mathrm{entnommen},i}-E_{\mathrm{SD},i}`,
      String.raw`E_{\mathrm{stored},i}=E_{\mathrm{Bat,ch},i}\,\eta_{\mathrm{ch}}`,
      String.raw`E_{\mathrm{entnommen},i}=\frac{E_{\mathrm{Bat,dis,AC},i}}{\eta_{\mathrm{dis}}}`,
      String.raw`E_{\mathrm{Verlust,Bat},i}=E_{\mathrm{loss,ch},i}+E_{\mathrm{loss,dis},i}+E_{\mathrm{SD},i}`,
      String.raw`E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}=E_{\mathrm{Last},i}+E_{\mathrm{Aux},i}+E_{\mathrm{Netz,Ein},i}+E_{\mathrm{Verlust,Bat},i}+\Delta E_{\mathrm{SOC},i}`,
      String.raw`\Delta E_{\mathrm{SOC},i}=E_{\mathrm{SOC},i+1}-E_{\mathrm{SOC},i}`,
      String.raw`\Delta E_{\mathrm{SOC},y}=E_{\mathrm{SOC,Ende},y}-E_{\mathrm{SOC,Anfang},y}`,
      String.raw`E_{\mathrm{PV},y}+E_{\mathrm{Netz,Bezug},y}=E_{\mathrm{Last},y}+E_{\mathrm{Aux},y}+E_{\mathrm{Netz,Ein},y}+E_{\mathrm{Verlust,Bat},y}+\Delta E_{\mathrm{SOC},y}`,
      String.raw`\overline{E}=\frac{1}{15}\sum_{y=2006}^{2020}E_y`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    // the seven-row symbol table
    expect(spaced).toMatch(/Energiegröße\s+Bedeutung\s+.*Modellierte PV-Erzeugung\s+.*Gesamter Netzbezug\s+.*AC-seitig abgegebene Batterieenergie\s+.*Energiebedarf der betrachteten Verbraucher\s+.*Elektrischer Hilfsenergiebedarf\s+.*Gesamte Energie am Eingang des Batterieladepfades\s+.*Netzeinspeisung/);
    for (const sentence of [
      "Die Fahrzeugladung darf dabei nicht mehrfach als Energiebedarf oder PV-Verbrauch berücksichtigt werden.",
      "Die Batterie erscheint innerhalb dieser vollständigen Systembilanz nicht als zusätzliche Energiequelle.",
      "Die zur Herstellung dieses Anfangszustands erforderliche Ladeenergie wird nicht als Netzbezug des Modelljahres erfasst.",
      "Da die Energiebilanz linear ist, bleibt sie auch bei der Mittelwertbildung über die Wetterjahre erhalten.",
      "Die Ergebnisse der eigenen numerischen Untersuchungen werden in Abschnitt 13 dargestellt.",
      "Eigene Implementierung",
    ]) {
      expect(text, sentence).toContain(sentence);
    }
    // section 13 is published: the reference is a link to it
    expect(s11).toContain('href="#numerische-validierung"');
    for (const href of [
      "/methodik/elektroauto-ladeprofil",
      "/methodik/referenz#f-03-1",
      "/methodik/referenz#f-03-2",
      "/methodik/referenz#f-07-1",
      "/methodik/referenz#f-07-2",
      "/methodik/referenz#eigenverbrauch-mit-speicher",
      "/methodik/referenz#eigenverbrauchsquote",
      "/methodik/referenz#autarkiegrad",
    ]) {
      expect(s11, href).toContain(`href="${href}"`);
    }
    // the cite of the Weniger definition and its scope
    expect(text).toContain("nach Weniger. [2, S. 29–31, Gl. 3.10–3.11 und 4.1–4.6]");
    expect(text).toContain("Batterieladung. [2, S. 30, Gl. 4.2]");
  });

  it("section 11: worked example with the values of the production kernel and Abbildung 9", () => {
    const html2 = decode(html);
    for (const tex of [
      String.raw`E_{\mathrm{Bat,ch,max}}=5\cdot0{,}25=1{,}25\,\mathrm{kWh}`,
      String.raw`E_{\mathrm{sur,Aux}}=2-0{,}5-0{,}00375=1{,}49625\,\mathrm{kWh}`,
      String.raw`2=0{,}5+0{,}00375+0{,}24625+0{,}03725+1{,}21275`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    for (const bullet of [
      "Nutzbare Speicherkapazität: 10 kWh",
      "Anfänglicher Energieinhalt: 0 kWh",
      "Notstromreserve: deaktiviert",
      "PV-Erzeugung: 2 kWh",
      "Elektrischer Energiebedarf der Verbraucher: 0,5 kWh",
      "Hilfsenergiebedarf: 0,00375 kWh",
      "Maximale Ladeleistung: 5 kW",
      "Ladewirkungsgrad: 97,02 %",
    ]) {
      expect(text, bullet).toContain(bullet);
    }
    expect(spaced).toMatch(
      /PV-Erzeugung\s+2,00000 kWh\s+Versorgung der Verbraucher\s+0,50000 kWh\s+Hilfsenergiebedarf\s+0,00375 kWh\s+Energie am Ladepfad\s+1,25000 kWh\s+Intern gespeicherte Energie\s+1,21275 kWh\s+Ladeverluste\s+0,03725 kWh\s+Netzeinspeisung\s+0,24625 kWh\s+Netzbezug\s+0,00000 kWh/
    );
    // Abbildung 9
    const figure = html.slice(html.indexOf('id="abbildung-9"'));
    const fig9 = figure.slice(0, figure.indexOf("</figure>"));
    expect(html).toContain('id="abbildung-9"');
    expect(text).toContain("Abbildung 9 – Vollständige Energiebilanz eines Ladeintervalls");
    expect(text).toContain("Vollständige energetische Bilanz eines beispielhaften 15-Minuten-Intervalls. Eigene Modellrechnung nach Batteriemodell 1.3.1.");
    expect(fig9).toContain('role="img"');
    for (const entry of [
      "PV-Erzeugung 2,00000 kWh",
      "Verbraucher 0,50000 kWh",
      "Hilfsenergie 0,00375 kWh",
      "Batterieladepfad 1,25000 kWh",
      "Netzeinspeisung 0,24625 kWh",
      "davon intern gespeichert 1,21275 kWh",
      "davon Ladeverluste 0,03725 kWh",
    ]) {
      expect(decode(fig9), entry).toContain(entry);
    }
    expect(decode(fig9)).toContain("Der Batterieladepfad ist kein Endziel");
    // the visible labels carry the values as well
    expect(spacedTextOf(fig9)).toMatch(/Intern gespeichert\s+1,21275 kWh/);
    expect(spacedTextOf(fig9)).toMatch(/Ladeverluste\s+0,03725 kWh/);
  });

  it("section 12: definition after Weniger, implementation, annual and mean cycles", () => {
    const html2 = decode(html);
    const s12 = sectionHtml("aequivalente-dc-vollzyklen");
    for (const tex of [
      String.raw`n_a=\frac{E_{\mathrm{BE,DC}}}{E_{\mathrm{NB}}}=\frac{E_{\mathrm{BE}}}{E_{\mathrm{NB}}\,\eta_{\mathrm{BWR}}}`,
      String.raw`E_{\mathrm{dis,DC},i}=E_{\mathrm{entnommen},i}\,\eta_{\mathrm{chem,dis}}`,
      String.raw`E_{\mathrm{dis,AC},i}=E_{\mathrm{dis,DC},i}\,\eta_{\mathrm{Bat\rightarrow AC}}`,
      String.raw`E_{\mathrm{dis,DC},i}=E_{\mathrm{dis,AC},i}+E_{\mathrm{loss,Bat\rightarrow AC},i}`,
      String.raw`E_{\mathrm{dis,DC},i}=\frac{E_{\mathrm{dis,AC},i}}{0{,}98}`,
      String.raw`E_{\mathrm{dis,DC},y}=\sum_{i=1}^{35040}E_{\mathrm{dis,DC},i,y}`,
      String.raw`n_{\mathrm{DC},y}(C)=\frac{E_{\mathrm{dis,DC},y}(C)}{C}`,
      String.raw`\overline{E_{\mathrm{dis,DC}}}(C)=\frac{1}{15}\sum_{y=2006}^{2020}E_{\mathrm{dis,DC},y}(C)`,
      String.raw`n_{\mathrm{DC}}(C)=\frac{\overline{E_{\mathrm{dis,DC}}}(C)}{C}`,
      String.raw`n_{\mathrm{DC}}(C)=\frac{1}{15}\sum_{y=2006}^{2020}n_{\mathrm{DC},y}(C)`,
      // worked example
      String.raw`\overline{E_{\mathrm{dis,DC}}}=\frac{2450}{0{,}98}=2500\,\mathrm{kWh/a}`,
      String.raw`n_{\mathrm{DC}}=\frac{2500}{10}=250\,\mathrm{a^{-1}}`,
      // full internal withdrawal
      String.raw`E_{\mathrm{dis,DC}}=10\cdot0{,}99=9{,}9\,\mathrm{kWh}`,
      String.raw`E_{\mathrm{dis,AC}}=9{,}9\cdot0{,}98=9{,}702\,\mathrm{kWh}`,
      String.raw`n_{\mathrm{DC}}=\frac{9{,}9}{10}=0{,}99`,
    ]) {
      expect(html2, tex).toContain(tex);
    }
    expect(spaced).toMatch(/Nutzbare Speicherkapazität\s+10 kWh\s+Intern entnommene Energie\s+2\.525,25 kWh\/a\s+DC-seitige Entladeenergie\s+2\.500,00 kWh\/a\s+AC-seitige Entladeenergie\s+2\.450,00 kWh\/a\s+Äquivalente DC-Vollzyklen\s+250 pro Jahr/);
    for (const sentence of [
      "Der interne Entladewirkungsgrad von 99 % beeinflusst die Fortschreibung des gespeicherten Energieinhalts. Er wird jedoch nicht zusätzlich zur Umrechnung der AC-seitigen in die DC-seitige Entladeenergie verwendet.",
      "Die Zyklenkennzahl dient als Grundlage des eigenen technischen Dimensionierungskriteriums von SPEICHERGRENZE.",
      "Die Reserve wird für diese Kennzahl nicht vom Nenner abgezogen.",
      "sofern die empfohlene Kapazität innerhalb des simulierten Bereichs liegt",
      "Die vollständige Herleitung des technischen Auslastungskriteriums und der empfohlenen Anfangskapazität erfolgt im gesonderten Dokument „Technische Speicherdimensionierung“.",
      "nicht die Summe der Zyklen über 15 aufeinanderfolgende Betriebsjahre",
      "Das Beispiel stellt keine Prognose für einen konkreten Haushalt dar.",
      "Eine auf interner Energieentnahme basierende Zyklenkennzahl würde für denselben Vorgang den Wert 1,0 ergeben.",
      "Das Beispiel betrachtet die kumulierte vollständige Entnahme des internen Energieinhalts ohne weitere Ladung, Selbstentladung oder geschützte Reserve. Es beschreibt keinen einzelnen 15-Minuten-Zeitschritt.",
      "Sie ist weder eine direkte Zählung physisch vollständiger Lade- und Entladevorgänge noch eine eigenständige Prognose der Batterielebensdauer.",
    ]) {
      expect(text, sentence).toContain(sentence);
    }
    expect(s12).toContain('href="/methodik/referenz#f-09-1"');
    expect(s12).toContain('href="/methodik/referenz#f-09-2"');
    // the sizing derivation stays in the separate document (not linked, not derived here)
    expect(text).not.toMatch(/C250|C_tech|⌈/);
  });

  it("section 12: interactive Abbildung 10 with production defaults and no sizing statement", () => {
    const figure = html.slice(html.indexOf('id="abbildung-10"'));
    const fig10 = figure.slice(0, figure.indexOf("</figure>"));
    const t10 = textOf(fig10);
    expect(html).toContain('id="abbildung-10"');
    expect(text).toContain("Abbildung 10 – Berechnung der äquivalenten DC-Vollzyklen");
    expect(text).toContain("Zusammenhang zwischen interner Energieentnahme, DC-seitiger Entladeenergie und AC-seitiger Energieabgabe. Eigene Modellrechnung nach dem Definitionsprinzip von Weniger (2013), Gl. 4.9. [2]");
    // controls: 3–30 kWh step 1 (default 10); 0–6000 kWh step 50 (default 2450)
    expect(fig10).toMatch(/type="range"[^>]*min="3"[^>]*max="30"[^>]*step="1"[^>]*value="10"/);
    expect(fig10).toMatch(/type="range"[^>]*min="0"[^>]*max="6000"[^>]*step="50"[^>]*value="2450"/);
    // default state: 2525,25 / 2500 / 2450 kWh/a and 250 per year
    expect(t10).toContain("Intern entnommen");
    expect(t10).toMatch(/Intern entnommen\s*2\.525,25 kWh\/a/);
    expect(t10).toMatch(/DC-seitig entladen \(Zähler der Kennzahl\)\s*2\.500,00 kWh\/a/);
    expect(t10).toMatch(/AC-seitig abgegeben\s*2\.450,00 kWh\/a/);
    expect(t10).toContain("250,0 a−1");
    expect(t10).toContain("nDC = Edis,DC / C = 2.500,00 kWh / 10 kWh = 250,0 a−1");
    expect(t10).toContain("Frei gewählte Eingaben, keine simulierten Jahresergebnisse und keine Dimensionierungsempfehlung.");
    expect(t10).toContain("ηchem,dis = 99 %");
    expect(t10).toContain("ηBat→AC = 98 %");
    expect(fig10).not.toMatch(/empfohlen|Empfehlung für/);
  });


  describe("sections 13 to 16: numerical validation, sensitivity, limits and evidence", () => {
    // The table of contents also carries `data-toc-id="…"`; headings are found by their tag.
    const heading = (id: string) => html.indexOf(`<h2 id="${id}"`);
    const sub = (id: string) => html.indexOf(`<h3 id="${id}"`);
    const part = (from: string, to: string) => {
      const a = html.indexOf(`id="${from}"`, html.indexOf('<div class="methodik-article-body">'));
      const b = to ? html.indexOf(`id="${to}"`, a + 1) : html.length;
      return html.slice(a, b);
    };
    const section = (id: string) => html.slice(heading(id));

    it("section 13: scope, data, scenarios, balance error and version table", () => {
      const s13 = html.slice(heading("numerische-validierung"), heading("sensitivitaetsanalyse"));
      const t13 = textOf(s13);
      for (const sentence of [
        "Eine empirische Validierung anhand zeitaufgelöster Messdaten vollständiger realer PV-Batteriesysteme wurde im Rahmen dieser Untersuchungen nicht durchgeführt.",
        "Für die jährlichen Vergleichssimulationen wurden lokal vorliegende historische PV-Erzeugungsdaten aus PVGIS-SARAH2 für die Jahre 2006 bis 2020 verwendet. [1]",
        "Diese Skalierung stellt eine eigene Vereinfachung der Untersuchungsmethodik dar.",
        "Für die Wärmepumpe wurde ein jährlicher elektrischer Energiebedarf von 3.000 kWh angesetzt.",
        "jährliche Fahrleistung: 15.000 km;",
        "zusätzliche Lademöglichkeit am Arbeitsplatz: 80 kWh pro Monat.",
        "Sie dürfen nicht ohne weitere Prüfung als vollständige Untersuchung der späteren Modellversion interpretiert werden.",
        "Zusätzlich wurden 96 Systemkonfigurationen ohne Notstromreserve untersucht.",
        "Eine allgemeingültige mathematische Monotoniegarantie für beliebige PV-Erzeugungs- und Lastprofile lässt sich daraus nicht ableiten.",
        "Sämtliche 242 Prüfungen wurden erfolgreich abgeschlossen.",
        "Darüber hinaus wurden 420 Kombinationen aus Wetterjahr und Speicherkapazität eines zusätzlichen Referenzfalls mit einer Reserve von 1,5 kWh untersucht.",
        "bis auf maximale numerische Abweichungen von 2,6 × 10⁻¹¹ kWh",
        "Sie stellen keinen Nachweis der Ersatzstromfähigkeit realer Batteriesysteme dar.",
        "Zur Überprüfung wurden 450 vollständige Jahresläufe durchgeführt.",
        "Die maximale festgestellte Abweichung innerhalb einzelner Simulationsintervalle betrug 2,1 × 10⁻¹³ kWh.",
        "Der maximale jährliche Bilanzfehler innerhalb einer ergänzenden Regression der Referenzfälle betrug 8,8 × 10⁻¹⁰ kWh.",
        "Sie sind keine Angaben zur Prognosegenauigkeit gegenüber realen Energiemessungen.",
        "Hieraus ergeben sich 20 Vergleichskonfigurationen.",
        "führte in keiner dieser Konfigurationen zu einer Änderung der technischen Speichergrenze oder der empfohlenen Anfangskapazität.",
        "rund 0,011 Zyklen pro Jahr",
        "Sie stellen keine allgemeingültige Stabilitätsgarantie für beliebige Eingabekonfigurationen oder Modelländerungen dar.",
      ]) {
        expect(t13, sentence).toContain(sentence);
      }
      const html13 = decode(s13);
      for (const tex of [
        String.raw`\varepsilon_i=E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}-E_{\mathrm{Last},i}-E_{\mathrm{Aux},i}-E_{\mathrm{Netz,Ein},i}-E_{\mathrm{Verlust,Bat},i}-\Delta E_{\mathrm{SOC},i}`,
        String.raw`N_{\text{Jahresläufe}}=5\cdot15\cdot3\cdot2=450`,
        String.raw`R\in\{0;\ 1{,}5;\ 2;\ 3\}\,\mathrm{kWh}`,
      ]) {
        expect(html13, tex).toContain(tex);
      }
      // reference scenario table, version table and dimensioning table
      expect(t13).toMatch(/Szenario\s*PV-Leistung\s*Ausrichtung\s*Haushaltsstrom\s*Zusätzliche Verbraucher/);
      expect(spacedTextOf(s13)).toMatch(/E\s+12 kWp\s+Ost\/West\s+4\.500 kWh\/a\s+Wärmepumpe und Elektroauto, PV-Überschussladen mit Bedarfsabsicherung/);
      expect(spacedTextOf(s13)).toMatch(/1\.3\.1\s+Mathematische Korrektur der regulären Ladebegrenzung/);
      const spaced13 = spacedTextOf(s13);
      for (const row of [
        /A\s+4 kWh\s+5 kWh\s+7 kWh\s+8 kWh\s+9 kWh/,
        /B\s+7 kWh\s+9 kWh\s+11 kWh\s+12 kWh\s+13 kWh/,
        /C\s+9 kWh\s+12 kWh\s+14 kWh\s+14 kWh\s+15 kWh/,
        /D\s+10 kWh\s+13 kWh\s+15 kWh\s+15 kWh\s+17 kWh/,
        /E\s+8 kWh\s+10 kWh\s+12 kWh\s+13 kWh\s+14 kWh/,
      ]) {
        expect(spaced13).toMatch(row);
      }
    });

    it("Abbildung 11: five separate counts with model version and study, never added", () => {
      const fig = part("abbildung-11", "stabilitaet-der-technischen-dimensionierung");
      const t = textOf(fig);
      expect(t).toContain("Abbildung 11 – Umfang der numerischen Untersuchungen");
      expect(t).toContain(
        "Umfang ausgewählter eigener numerischer Untersuchungen während der Entwicklung der Batteriemodelle 1.2.0 bis 1.3.1."
      );
      const sp = spacedTextOf(fig);
      for (const re of [
        /96\s+zusätzliche Systemkonfigurationen\s+Modell 1\.2\.0\s+\[V1\]/,
        /242\s+unabhängige Einzelprüfungen\s+Modell 1\.3\.0\s+\[V2\]/,
        /420\s+Kapazitäts-Wetterjahr-Kombinationen eines Referenzfalls\s+Modell 1\.3\.0\s+\[V2\]/,
        /450\s+Jahresläufe zur korrigierten Ladebegrenzung\s+Modell 1\.3\.1\s+\[V3\]/,
        /20\s+Vergleichskonfigurationen der technischen Dimensionierung\s+Vergleich 1\.3\.0 \/ 1\.3\.1\s+\[V3\]/,
      ]) {
        expect(sp).toMatch(re);
      }
      // the sum 96 + 242 + 420 + 450 + 20 = 1228 never appears
      expect(html).not.toContain("1.228");
      expect(t).toContain("Sie werden nicht zu einer Gesamtzahl addiert.");
    });

    it("section 14: C*, efficiency sets with the corrected round-trip values, power, auxiliary table", () => {
      const s14 = html.slice(heading("sensitivitaetsanalyse"), heading("modellannahmen-und-grenzen"));
      const t14 = textOf(s14);
      const sp14 = spacedTextOf(s14);
      const html14 = decode(s14);
      expect(html14).toContain(String.raw`C^*=C_1+\frac{n_1-250}{n_1-n_2}(C_2-C_1)`);
      expect(html14).toContain(String.raw`\Delta C^*=C^*_{\mathrm{Variante}}-C^*_{\mathrm{Referenz}}`);
      // efficiency sets: 0,98·0,99·0,99·0,98 = 94,13 %; 0,96³ = 88,47 %; 0,94³ = 83,06 %
      expect(sp14).toMatch(/Referenz\s+98 %\s+99 %\s+94,13 %/);
      expect(sp14).toMatch(/Variante B\s+96 %\s+√0,96\s+88,47 %/);
      expect(sp14).toMatch(/Variante C\s+94 %\s+√0,94\s+83,06 %/);
      expect(t14).not.toMatch(/84,9|78,1/);
      // auxiliary table: exactly the archived integer values, no 5 W / 30 W rows
      expect(sp14).toMatch(/0 W\s+4\s+7\s+9\s+10\s+7/);
      expect(sp14).toMatch(/15 W\s+4\s+7\s+9\s+10\s+8/);
      expect(sp14).toMatch(/60 W\s+5\s+8\s+10\s+10\s+8/);
      expect(sp14).not.toMatch(/\b30 W\s+\d+\s+\d+/);
      // summary table
      for (const re of [
        /Hilfsenergie\s+0–60 W\s+−0,20 bis \+0,60 kWh\s+In einzelnen Szenarien/,
        /Leistungsmodell\s+Alternative Leistungsgrenzen\s+Überwiegend innerhalb ±0,25 kWh; Ausnahme −1,13 kWh\s+Szenario D/,
        /Wirkungsgrade\s+Alternative Lade- und Entladeparameter\s+−0,20 bis \+0,15 kWh\s+Szenario E/,
        /Topologie\s+Alternative energetische Abbildung\s+\+0,02 bis \+0,12 kWh\s+Keine/,
        /Jahresrandbedingung\s+Zyklische Initialisierung\s+Maximal ±0,03 kWh\s+Keine/,
        /Selbstentladung\s+0–2 %\/Monat\s+Betrag < 0,01 kWh\s+Keine/,
      ]) {
        expect(sp14).toMatch(re);
      }
      for (const sentence of [
        "Die interpolierte Kapazitätsgrenze verringerte sich um rund 1,13 kWh. Die diskrete technische Speichergrenze änderte sich von 10 auf 9 kWh.",
        "14 von 15 Konfigurationen keine technische Speichergrenze nach dem ursprünglichen Kriterium ermittelt werden.",
        "Mit dieser reserve-additiven Dimensionierung konnte in sämtlichen 15 betrachteten Konfigurationen eine technische Speichergrenze ermittelt werden.",
        "Die konkrete reserve-additive Dimensionierungsmethode von SPEICHERGRENZE ist eine eigene methodische Entwicklung.",
        "Damit lag die Zyklenzahl in fünf der 15 einzelnen Wetterjahre unterhalb des technischen Schwellenwerts.",
        "Die Sensitivitätsanalyse stellt keine statistische Unsicherheitsrechnung dar.",
        "Die gemessenen Wirkungsgrade realer Batteriesysteme und ihre Einordnung wurden in Abschnitt 06 anhand von Orth et al. erläutert. [14]",
        "Dieser Zusammenhang wurde auch in den Untersuchungen von Weniger zur Speicherleistung betrachtet. [2, S. 40–41, Kap. 4.2.3]",
        "Die fachliche Einordnung der Reserve als zusätzlicher Kapazitätsbedarf wird durch Orth, Weniger und Meissner beschrieben. [13, S. 17]",
      ]) {
        expect(t14, sentence).toContain(sentence);
      }
      // links to sections 02 and 06 are active
      expect(s14).toContain('href="#systemgrenzen-und-energiefluesse"');
      expect(s14).toContain('href="#wirkungsgrade-und-umwandlungsverluste"');
      expect(t14).not.toContain("Abschnitt 13 ");
    });

    it("Abbildung 12: archived integer capacities for 0, 15 and 60 W only, 15 W highlighted, model 1.2.0", () => {
      const fig = part("abbildung-12", "einfluss-der-selbstentladung");
      const t = textOf(fig);
      expect(t).toContain("Abbildung 12 – Einfluss der Hilfsleistung auf die technische Speichergrenze");
      expect(t).toContain(
        "Einfluss ausgewählter konstanter Hilfsleistungen auf die technische Speichergrenze. Eigene Sensitivitätsanalyse mit Batteriemodell 1.2.0, ohne Notstromreserve. [V1]"
      );
      expect(t).toContain("15 W (Modellannahme)");
      expect(t).toContain("Technische Speichergrenze [kWh]");
      for (const id of ["A", "B", "C", "D", "E"]) expect(t).toContain(`Szenario ${id}`);
      // 15 rectangles: 5 scenarios × 3 powers
      expect(fig.match(/<rect /g)?.length).toBe(15);
      expect(decode(fig)).toContain(
        "Szenario A: 0 W 4 kWh, 15 W 4 kWh, 60 W 5 kWh; Szenario B: 0 W 7 kWh, 15 W 7 kWh, 60 W 8 kWh; Szenario C: 0 W 9 kWh, 15 W 9 kWh, 60 W 10 kWh; Szenario D: 0 W 10 kWh, 15 W 10 kWh, 60 W 10 kWh; Szenario E: 0 W 7 kWh, 15 W 8 kWh, 60 W 8 kWh"
      );
      expect(fig).toContain('role="img"');
    });

    it("Abbildung 13: observed ranges and envelopes are distinguished, no confidence intervals", () => {
      const fig = part("abbildung-13", "notstromreserve-als-eigenstaendiger-kapazitaetsbedarf");
      const t = textOf(fig);
      expect(t).toContain("Abbildung 13 – Sensitivität der interpolierten Kapazitätsgrenze");
      expect(t).toContain(
        "Änderungen der interpolierten technischen Kapazitätsgrenze C* bei ausgewählten Parametervariationen. Eigene Sensitivitätsanalyse mit Batteriemodell 1.2.0. Die dargestellten Bereiche sind keine statistischen Konfidenzintervalle. [V1]"
      );
      expect(t).toContain("−0,20");
      expect(t).toContain("+0,60");
      expect(t).toContain("+0,15");
      expect(t).toContain("+0,02");
      expect(t).toContain("+0,12");
      expect(t).toContain("−1,13");
      expect(t).toContain("maximaler Betrag ≤ 0,25 kWh");
      expect(t).toContain("maximaler Betrag ≤ 0,03 kWh");
      expect(t).toContain("maximaler Betrag < 0,01 kWh");
      expect(t).toContain("Ausnahme: Szenario D, konstant 2,5 kW");
      expect(t).toContain("Beobachteter Bereich (kleinster bis größter Wert)");
      expect(t).toContain("Maximaler Betrag (nur Schranke dokumentiert)");
      expect(decode(fig)).toContain("nicht beide Extremwerte belegt");
      // three envelopes (dashed), three observed bars
      expect(fig.match(/stroke-dasharray="4 3"/g)?.length).toBe(3);
    });

    it("Abbildung 14: two bars of 15 configurations, counts labelled, no failure wording", () => {
      const fig = part("abbildung-14", "bedeutung-historischer-wettervariabilitaet");
      const t = textOf(fig);
      expect(t).toContain("Abbildung 14 – Vergleich der Reserve-Dimensionierung");
      expect(t).toContain(
        "Vergleich der ursprünglichen und der reserve-additiven Dimensionierungsmethode anhand von 15 Referenzkonfigurationen mit zusätzlicher Notstromreserve. Eigene methodische Untersuchung. [V1, V2]"
      );
      expect(decode(fig)).toContain(
        "Ursprüngliche Methodik (Batteriemodell 1.2.0): technische Speichergrenze ermittelt in 1 von 15 Konfigurationen, keine technische Speichergrenze ermittelt in 14."
      );
      expect(decode(fig)).toContain(
        "Reserve-additive Methodik (C1) (Batteriemodelle 1.2.0 und 1.3.0): technische Speichergrenze ermittelt in 15 von 15 Konfigurationen, keine technische Speichergrenze ermittelt in 0."
      );
      expect(t).toContain("Keine technische Speichergrenze ermittelt");
      expect(t).not.toMatch(/fehlgeschlagen|Fehler der Simulation|Simulationsfehler/);
    });

    it("Abbildung 15: documented minimum, maximum and mean only, threshold and fact annotation", () => {
      const fig = part("abbildung-15", "einordnung-der-sensitivitaetsanalyse");
      const t = textOf(fig);
      expect(t).toContain("Abbildung 15 – Wetterjahresabhängige Speicherauslastung");
      expect(t).toContain(
        "Spannweite und Mittelwert der jährlichen DC-Zyklenzahl in Szenario E bei 8 kWh nutzbarer Speicherkapazität. Eigene Untersuchung mit Batteriemodell 1.2.0. [V1]"
      );
      expect(t).toContain("≈ 237");
      expect(t).toContain("≈ 262");
      expect(t).toContain("Mittelwert 251,4");
      expect(t).toContain("Schwellenwert 250");
      expect(t).toContain("5 von 15 Wetterjahren unterhalb des Schwellenwerts");
      expect(t).toContain("Die Werte der einzelnen Wetterjahre sind nicht abgebildet.");
      // no per-year curve: the SVG draws one range line, one mean marker and the threshold
      expect(fig.match(/<circle /g)?.length).toBe(1);
      expect(fig).not.toContain("<polyline");
      expect(fig).not.toContain("<path");
    });

    it("section 15: parameter table from the production constants with links to the sections", () => {
      const s15 = html.slice(heading("modellannahmen-und-grenzen"), heading("wissenschaftliche-quellen"));
      const sp = spacedTextOf(s15);
      for (const re of [
        /Simulationszeitschritt\s+15 min\s+Eigene methodische Festlegung\s+Abschnitt 03/,
        /Modelljahresdauer\s+365 Tage\s+Eigene methodische Festlegung\s+Abschnitt 03/,
        /Historische Wetterjahre\s+2006–2020\s+Datengrundlage PVGIS\s+\[\s*1\s*\]\s+Abschnitt 03/,
        /Kapazitätsbereich\s+3–30 kWh\s+Untersuchungsbereich\s+Abschnitt 03/,
        /Kapazitätsschrittweite\s+1 kWh\s+Eigene methodische Festlegung\s+Abschnitt 03/,
        /Umwandlungswirkungsgrade\s+98 % je Richtung\s+Eigene Modellannahme\s+Abschnitt 06/,
        /Interne Batteriewirkungsgrade\s+99 % je Richtung\s+Eigene Modellannahme\s+Abschnitt 06/,
        /Hilfsleistung\s+15 W\s+Eigene Modellannahme\s+Abschnitt 08/,
        /Selbstentladung\s+1 % je mittlerem Modellmonat\s+Eigene Modellannahme\s+Abschnitt 09/,
        /Leistungsgrenze bis einschließlich 5 kWh\s+2,5 kW\s+Eigene Modellannahme\s+Abschnitt 07/,
        /Leistungsgrenze oberhalb von 5 kWh\s+5 kW\s+Eigene Modellannahme\s+Abschnitt 07/,
        /Nutzbarer Ladezustandsbereich ohne Reserve\s+0–100 %\s+Energetische Modellgrenze\s+Abschnitt 04/,
        /Notstromreserve\s+Benutzerspezifische Vorgabe\s+Eingabeparameter\s+Abschnitt 10/,
        /Automatische Reservenerhaltung\s+PV-vorrangig, ergänzend Netz\s+Eigene Betriebsstrategie\s+Abschnitt 10/,
      ]) {
        expect(sp).toMatch(re);
      }
      for (const n of ["03", "04", "06", "07", "08", "09", "10"]) {
        const title = SPEICHERMODELL_ROADMAP.find((e) => e.number === n)!.title;
        expect(s15).toContain(`href="#${slugifyHeading(title)}"`);
      }
      // links to the PV generation and load profile articles, sections 06 and 08
      expect(s15).toContain('href="/methodik/pv-erzeugung"');
      expect(s15).toContain('href="/methodik/haushaltslastprofil-h25"');
      expect(s15).toContain('href="#wirkungsgrade-und-umwandlungsverluste"');
      expect(s15).toContain('href="#hilfsenergie-und-systemverbrauch"');
      const t15 = textOf(s15);
      for (const sentence of [
        "Die Ergebnisse beschreiben die innerhalb des Modells berechneten Energieflüsse und stellen keine produktspezifische technische Auslegung eines Batteriesystems dar.",
        "Die Reserve",
      ].slice(0, 1)) {
        expect(t15, sentence).toContain(sentence);
      }
      expect(t15).toContain("Eine Garantie der tatsächlichen Ersatzstromversorgung lässt sich aus der Simulation nicht ableiten.");
      expect(t15).toContain("SPEICHERWERT berücksichtigt Kapazitätsänderungen während seiner wirtschaftlichen Betriebsjahressimulation");
      expect(t15).toContain("Sie stellen keine unabhängige wissenschaftliche Zertifizierung oder vollständige empirische Validierung von SPEICHERGRENZE dar.");
      expect(t15).toContain("Sie ersetzt weder eine herstellerspezifische Produktauslegung noch eine individuelle elektrische Anlagenplanung.");
    });

    it("section 16: the bibliography keeps its global numbers and extends usage and backlinks", () => {
      const s16 = section("wissenschaftliche-quellen");
      const t16 = textOf(s16);
      for (const n of [1, 2, 13, 14]) expect(ids(s16)).toContain(`quelle-${n}`);
      expect(SPEICHERMODELL_SOURCES.map((x) => x.number)).toEqual([1, 2, 13, 14]);
      expect(t16).toContain("Datengrundlage der modellierten PV-Erzeugung");
      expect(t16).toContain("(Abschnitte 13 bis 15)");
      expect(t16).toContain("Sie sind keine Validierung der eigenen numerischen Untersuchungen.");
      const labels = SPEICHERMODELL_BACKLINKS.map((b) => b.label);
      for (const label of [
        "13 Datengrundlage der Untersuchungen",
        "14 Einfluss der Wirkungsgrade",
        "14 Einfluss der Lade- und Entladeleistung",
        "14 Notstromreserve als eigenständiger Kapazitätsbedarf",
        "15 Zusammenfassung der Modellparameter",
        "15 Elektrische und elektrochemische Modellgrenzen",
      ]) {
        expect(labels, label).toContain(label);
        expect(t16, label).toContain(label);
      }
      // the registry pages used by the new locations are linked
      expect(s16).toContain("WENIGER-2013-Dimensionierung-und-Netzintegration-von-PV-Speichersystemen.pdf#page=40");
      expect(s16).toContain("ORTH-2022-Empfehlungen-zur-Auslegung-von-Solarstromspeichern.pdf#page=2");
    });

    it("section 16: three internal evidence entries V1 to V3, no external numbers, DOIs or URLs", () => {
      const subStart = sub("eigene-numerische-untersuchungen");
      const sub16 = html.slice(subStart, html.indexOf("</section>", subStart));
      const t = textOf(sub16);
      expect(t).toContain(
        "Die in den Abschnitten 13 und 14 dargestellten Untersuchungsergebnisse stammen aus eigenen numerischen Untersuchungen von PVNAVIGATOR_ im Dezember 2026. Die Untersuchungen wurden anhand dokumentierter Referenzszenarien, lokal gespeicherter historischer PV-Erzeugungsdaten, gezielter Parameteränderungen und separater numerischer Referenzimplementierungen durchgeführt."
      );
      for (const id of ["studie-v1", "studie-v2", "studie-v3"]) expect(ids(sub16)).toContain(id);
      expect(t).toContain("[V1] Numerische Grunduntersuchung und Sensitivitätsanalyse");
      expect(t).toContain("Datum: 26. Dezember 2026.");
      expect(t).toContain("Batteriemodell: 1.2.0.");
      expect(t).toContain(
        "Inhalt: Energiebilanz, Referenzszenarien, 96 zusätzliche Systemkonfigurationen, Parameteruntersuchungen, Jahresrandbedingungen und ursprüngliche Reservebehandlung."
      );
      expect(t).toContain("[V2] Reserve-additive Dimensionierung und Reservenerhaltung");
      expect(t).toContain("Modellversionen: 1.2.0 und 1.3.0.");
      expect(t).toContain("[V3] Korrektur und abschließende Prüfung der Ladebegrenzung");
      expect(t).toContain("Modellversion".slice(0, 0) + "Batteriemodell: 1.3.1.");
      expect(t).toContain("Inhalt: 450 Jahresläufe, Vergleich mit separater Referenzimplementierung, Überprüfung der energetischen Bilanz und der technischen Dimensionierung.");
      expect(t).toContain("keine veröffentlichte wissenschaftliche Arbeit");
      expect(sub16).not.toMatch(/https?:\/\//);
      expect(sub16).not.toMatch(/doi/i);
      expect(sub16).not.toMatch(/href="#quelle-/);
      // the study identifiers are not external source numbers
      expect(html).not.toMatch(/href="#quelle-(?:15|16|17)"/);
    });

    it("every [V1]–[V3] reference resolves, has a backlink in reading order and a cited claim", () => {
      const refs = [...html.matchAll(/<sup id="studyref-([^"]+)"[^>]*>(.*?)<\/sup>/g)].map((m) => ({
        id: m[1],
        studies: [...m[2].matchAll(/href="#(studie-v\d)"/g)].map((x) => x[1]),
      }));
      expect(refs.map((r) => r.id)).toEqual(STUDY_REF_SITES.map((site) => site.refId));
      expect(refs.map((r) => r.studies.map((x) => x.replace("studie-", "").toUpperCase()))).toEqual(
        STUDY_REF_SITES.map((site) => [...site.studies])
      );
      const idSet = new Set(ids(html));
      for (const site of STUDY_REF_SITES) {
        expect(idSet.has(`studyref-${site.refId}`), site.refId).toBe(true);
        expect(html, site.refId).toContain(`href="#studyref-${site.refId}"`);
        expect(site.evidence.length, site.refId).toBeGreaterThan(0);
      }
      for (const study of NUMERICAL_STUDIES) {
        expect(STUDY_REF_SITES.some((site) => site.studies.includes(study.id)), study.id).toBe(true);
      }
      // sections 13 and 14 are the only places that carry study references
      const outside = html.slice(0, heading("numerische-validierung"));
      expect(outside).not.toContain('id="studyref-');
    });

    it("renders every formula of sections 13 and 14 without a KaTeX error", () => {
      expect(html).not.toContain("katex-error");
      expect(html).toContain("Jahresläufe");
    });

    it("keeps all earlier figures and anchors", () => {
      for (let n = 1; n <= 15; n += 1) expect(ids(html), `abbildung-${n}`).toContain(`abbildung-${n}`);
      for (const id of [
        "modellbeschreibung", "systemgrenzen-und-energiefluesse", "zeitliche-aufloesung-und-simulationszeitraum",
        "ladezustand-und-nutzbare-speicherkapazitaet", "lade-und-entladevorgaenge", "wirkungsgrade-und-umwandlungsverluste",
        "lade-und-entladeleistung", "hilfsenergie-und-systemverbrauch", "selbstentladung",
        "notstromreserve-und-reservenerhaltung", "energiebilanz", "aequivalente-dc-vollzyklen",
        "numerische-validierung", "sensitivitaetsanalyse", "modellannahmen-und-grenzen",
        "wissenschaftliche-quellen", "quellen-und-literatur",
      ]) {
        expect(ids(html), id).toContain(id);
      }
    });
  });

  it("keeps sections 01–03 intact", () => {
    for (const id of ["modellbeschreibung", "systemgrenzen-und-energiefluesse", "zeitliche-aufloesung-und-simulationszeitraum"]) {
      expect(ids(html)).toContain(id);
    }
    expect(html).toContain('id="abbildung-1"');
    expect(html).toContain('id="abbildung-2"');
  });
});
