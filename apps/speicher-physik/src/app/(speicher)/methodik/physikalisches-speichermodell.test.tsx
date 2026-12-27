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
    expect(published.map((s) => s.number)).toEqual([
      "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
    ]);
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
      "[14, S. 17–18, Kap. 2.6]",
      "[14, S. 17–18, Abb. 16]",
      "[13, S. 17]",
    ];
    for (const cite of expected) expect(text, cite).toContain(cite);
    const cites = [...html.matchAll(/<sup id="cite-([^"]+)"/g)];
    // the caption of Abbildung 6 carries one more, unlocated citation: [14]
    expect(cites).toHaveLength(expected.length + 1);
    expect(text).not.toContain("[13, S. 2]");
    for (const n of [1, 2, 13, 14]) {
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
    // no external citation for the 1 % parameter
    expect(sectionHtml("selbstentladung")).not.toContain('<sup id="cite-');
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
    expect(text).toContain("jedoch keine unmittelbare wissenschaftliche Herleitung unseres konkreten Ladealgorithmus");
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

  it("keeps sections 01–03 intact", () => {
    for (const id of ["modellbeschreibung", "systemgrenzen-und-energiefluesse", "zeitliche-aufloesung-und-simulationszeitraum"]) {
      expect(ids(html)).toContain(id);
    }
    expect(html).toContain('id="abbildung-1"');
    expect(html).toContain('id="abbildung-2"');
  });
});
