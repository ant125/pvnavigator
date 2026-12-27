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
    expect(published.map((s) => s.number)).toEqual(["01", "02", "03"]);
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

  it("cites the four places with the numbering [1]/[2] and resolves each", () => {
    for (const cite of ["[1, Abschn. 9]", "[2, S. 28]", "[2, Kap. 2.1]", "[2, S. 53]"]) {
      expect(text, cite).toContain(cite);
    }
    expect(html).toContain('href="#quelle-1"');
    expect(html).toContain('href="#quelle-2"');
    for (const source of SPEICHERMODELL_SOURCES) {
      expect(ids(html)).toContain(`quelle-${source.number}`);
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

  it("links the Weniger and PVGIS originals and the verified PDF pages", () => {
    for (const fragment of ["#page=9", "#page=28", "#page=53"]) {
      expect(html, fragment).toContain(fragment);
    }
    expect(html).toContain("Einordnung:");
    expect(text).toContain("Wissenschaftliche Grundlage");
    expect(text).toContain("Datengrundlage");
    expect(text).toContain("Kein Nachweis einer externen Validierung");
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
});
