import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/methodik/technische-speicherdimensionierung",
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
import { slugifyHeading } from "@/lib/methodik/headings";
import {
  REFERENZ_SOURCES,
  resolveReferenzSourceLinks,
} from "@/lib/methodik/referenzSources";
import { illustrativeCapacitySeries } from "@/lib/methodik/speicherdimensionierung";
import {
  DIMENSIONIERUNG_BACKLINKS,
  DIMENSIONIERUNG_SOURCES,
} from "@/lib/methodik/speicherdimensionierungSources";
import { simulationScope } from "@/lib/methodik/timeStepEnergy";

import { DEFAULT_BATTERY_SPEC } from "../../../../../../packages/pv-core";
import { PhysikalischesSpeichermodellArticle } from "./_articles/physikalisches-speichermodell";
import { TechnischeSpeicherdimensionierungArticle } from "./_articles/technische-speicherdimensionierung";
import ReferenzPage from "./referenz/page";

const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const textOf = (html: string, gap = "") =>
  decode(html.replace(/<[^>]*>/g, gap).replace(/\s+/g, " "));
const ids = (html: string) =>
  [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

describe("Methodik article: Technische Speicherdimensionierung", () => {
  let html = "";
  let text = "";
  let spaced = "";
  const targets: Record<string, string> = {};

  beforeAll(() => {
    const article = getMethodikArticle("technische-speicherdimensionierung");
    const model = getMethodikArticle("physikalisches-speichermodell");
    if (!article || !model) throw new Error("catalog entry missing");
    html = renderToStaticMarkup(
      <TechnischeSpeicherdimensionierungArticle article={article} />
    );
    text = textOf(html);
    spaced = textOf(html, " ");
    targets["/methodik/physikalisches-speichermodell"] = renderToStaticMarkup(
      <PhysikalischesSpeichermodellArticle article={model} />
    );
    targets["/methodik/referenz"] = renderToStaticMarkup(<ReferenzPage />);
  });

  it("is version 1.0 in the category of the Speichermodell", () => {
    const article = getMethodikArticle("technische-speicherdimensionierung");
    expect(article?.version).toBe("1.0");
    expect(article?.groupId).toBe("storage-model");
    expect(getMethodikArticle("physikalisches-speichermodell")?.version).toBe("1.4");
  });

  it("renders the model metadata without a planning period", () => {
    for (const [label, value] of [
      ["Batteriemodell", "1.3.1"],
      ["Physikalisches Berechnungsschema", "1.3.0"],
      ["Untersuchte nutzbare Speicherkapazitäten", "3–30 kWh"],
      ["Kapazitätsschrittweite", "1 kWh"],
      ["Zeitliche Auflösung", "15 Minuten"],
      ["Historische Wetterjahre", "2006–2020"],
      ["Technisches Auslastungskriterium", "250 äquivalente DC-Vollzyklen pro Jahr"],
    ]) {
      expect(spaced, label).toMatch(new RegExp(`${label}\\s+${value}`));
    }
    expect(text).not.toMatch(/Betrachtungszeitraum\s*10|10 Jahre/);
  });

  it("renders sections 01 to 04 and the sources, and nothing of 05 to 09", () => {
    const h2 = [...html.matchAll(/<h2[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    expect(h2).toEqual(
      [
        "Zielsetzung",
        "Wissenschaftliche Grundlagen",
        "Kapazitätsabhängige Simulation",
        "Technische Speichergrenze C250",
        "Wissenschaftliche Quellen",
      ].map(slugifyHeading)
    );
    expect([...html.matchAll(/data-section-step[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual([
      "01",
      "02",
      "03",
      "04",
    ]);
    for (const title of [
      "Reserve-additive Dimensionierung",
      "Alterung und Restkapazität",
      "Empfohlene Anfangskapazität",
      "Vergleichsrechnungen",
      "Interpretation und Modellgrenzen",
    ]) {
      expect(text, title).not.toContain(title);
      expect(ids(html)).not.toContain(slugifyHeading(title));
    }
  });

  it("numbers the equations 1 to 10 in order", () => {
    expect([...html.matchAll(/id="gleichung-(\d+)"/g)].map((m) => Number(m[1]))).toEqual(
      Array.from({ length: 10 }, (_, i) => i + 1)
    );
  });

  it("has unique ids, and every in-page and cross-article anchor exists", () => {
    const all = ids(html);
    expect(new Set(all).size).toBe(all.length);
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
      expect(all, target).toContain(target);
    }
    const cross = [...html.matchAll(/href="(\/methodik\/[^"#]+)#([^"]+)"/g)];
    expect(cross.map((m) => m[2])).toEqual([
      "hilfsenergie-und-systemverbrauch",
      "aequivalente-dc-vollzyklen",
      "sensitivitaetsanalyse",
    ]);
    expect(html).not.toContain("utm_source");
    for (const [, path, anchor] of cross) {
      expect(ids(targets[path]), `${path}#${anchor}`).toContain(anchor);
    }
  });

  it("links every citation to its source and back, in reading order", () => {
    const cites = [
      ...html.matchAll(/<sup id="cite-([^"]+)"[^>]*>(.*?)<\/sup>/g),
    ];
    expect(cites.map((m) => textOf(m[2]))).toEqual([
      "[3, S. 4–5, Abb. 2–3]",
      "[2, S. 31, Gl. 4.9]",
      "[3, S. 3–5]",
      "[3, S. 4]",
      "[2, S. 31, Gl. 4.9]",
      "[3, S. 4]",
      "[1]",
    ]);
    expect(DIMENSIONIERUNG_BACKLINKS.map((b) => b.citeId)).toEqual(cites.map((m) => m[1]));
    expect(DIMENSIONIERUNG_BACKLINKS.map((b) => b.sourceNumber)).toEqual(
      cites.map((m) => Number(/href="#quelle-(\d+)"/.exec(m[2])?.[1]))
    );
    for (const b of DIMENSIONIERUNG_BACKLINKS) {
      expect(html).toContain(`href="#cite-${b.citeId}"`);
    }
  });

  it("keeps the global source numbers and links the cited pages", () => {
    expect(DIMENSIONIERUNG_SOURCES.map((s) => s.number)).toEqual([1, 2, 3]);
    for (const source of DIMENSIONIERUNG_SOURCES) {
      const ref = REFERENZ_SOURCES.find((r) => r.number === source.number);
      expect(ref?.registryId).toBe(source.registryId);
    }
    const pages = (index: number) =>
      resolveReferenzSourceLinks(
        DIMENSIONIERUNG_SOURCES[index].registryId,
        DIMENSIONIERUNG_SOURCES[index].pageRefIds
      )
        .filter((l) => l.kind === "relevantPage")
        .map((l) => new URL(l.url).hash);
    expect(pages(1)).toEqual(["#page=31"]);
    expect(pages(2)).toEqual(["#page=3", "#page=4", "#page=5"]);
  });

  it("distinguishes definition, guidance and own method", () => {
    for (const kind of [
      "Wissenschaftliche Grundlage",
      "Fachlicher Orientierungswert",
      "Eigene methodische Festlegung",
    ]) {
      expect(html).toMatch(new RegExp(`<th scope="row"[^>]*>${kind}</th>`));
    }
  });

  it("states definition and simulation scope", () => {
    const source = decode(html);
    for (const formula of [
      String.raw`\frac{ \overline{E_{\mathrm{dis,DC}}}(C) }{ C }`,
      String.raw`\{3,4,5,\ldots,30\}\ \mathrm{kWh}`,
      String.raw`n_{\mathrm{DC}}(C)\geq250\ \mathrm{a}^{-1}`,
      String.raw`\max(\mathcal{C}_{250})`,
      String.raw`C_{\mathrm{tech}}=7\ \mathrm{kWh}`,
    ]) {
      expect(source.replace(/\s+/g, ""), formula).toContain(formula.replace(/\s+/g, ""));
    }
    const scope = simulationScope();
    const de = (n: number) => n.toLocaleString("de-DE");
    for (const value of [
      scope.stepsPerYear,
      scope.stepsPerCapacity,
      scope.capacityCount * scope.stepsPerCapacity,
      96 * scope.capacityCount * scope.stepsPerCapacity,
    ]) {
      expect(text).toContain(de(value));
    }
    expect(DEFAULT_BATTERY_SPEC.batteryToAcEfficiency).toBe(0.98);
    expect(DEFAULT_BATTERY_SPEC.auxiliaryPowerW).toBe(15);
  });

  it("figure 1 names seven stages and the independence of the weather years", () => {
    const figure = html.slice(html.indexOf('id="abbildung-1"'));
    const body = textOf(figure.slice(0, figure.indexOf("</figure>")), " ");
    for (let n = 1; n <= 7; n++) expect(body).toContain(`Schritt ${n}:`);
    expect(body).toContain("15 unabhängige Wetterjahre in 15-Minuten-Auflösung");
    expect(body).toContain("28 nutzbare Speicherkapazitäten von 3 bis 30 kWh");
    expect(body).toContain("keine technische Speichergrenze");
    expect(body).toContain("Keine aufeinanderfolgenden Betriebs- oder Alterungsjahre");
  });

  it("figure 2 shows only the four example points, unconnected", () => {
    const start = html.indexOf('id="abbildung-2"');
    const figure = html.slice(start, html.indexOf("</figure>", start));
    expect(figure).not.toMatch(/<polyline|<path/);
    expect(figure.match(/r="5.5"/g)).toHaveLength(4);
    expect(textOf(figure)).toContain("8 kWh: 248 Vollzyklen pro Jahr, Kriterium nicht erfüllt");
    expect(illustrativeCapacitySeries()).toEqual({
      points: [
        { sizeKwh: 6, cyclesPerYear: 280, qualifies: true },
        { sizeKwh: 7, cyclesPerYear: 263, qualifies: true },
        { sizeKwh: 8, cyclesPerYear: 248, qualifies: false },
        { sizeKwh: 9, cyclesPerYear: 230, qualifies: false },
      ],
      thresholdCycles: 250,
      technicalLimitKwh: 7,
    });
  });

  const figureOf = (n: number) => {
    const start = html.indexOf(`id="abbildung-${n}"`);
    return html.slice(start, html.indexOf("</figure>", start));
  };

  it("carries the approved labels and captions of the four figures", () => {
    expect([...html.matchAll(/<figure id="(abbildung-\d)"/g)].map((m) => m[1])).toEqual([
      "abbildung-1",
      "abbildung-2",
      "abbildung-3",
      "abbildung-4",
    ]);
    const plain = (n: number) => textOf(figureOf(n));
    expect(plain(1)).toContain(
      "Abbildung 1 – Ablauf der kapazitätsabhängigen energetischen Untersuchung zur Bestimmung der technischen Speichergrenze."
    );
    expect(plain(2)).toContain("Schematisches Rechenbeispiel mit frei gewählten Werten.");
    expect(plain(3)).toContain(
      "Abbildung 3 – Kapazitätsabhängiger Verlauf der mittleren jährlichen äquivalenten DC-Vollzyklen für 96 untersuchte Systemkonfigurationen im Kapazitätsbereich von 3 bis 30 kWh."
    );
    expect(plain(4)).toContain(
      "Abbildung 4 – Wetterjahresabhängige Schwankungen der äquivalenten DC-Vollzyklen an der technischen Speichergrenze von 15 kWh für die untersuchte Systemkonfiguration G96."
    );
    expect(plain(4)).toContain("Die einzelnen Wetterjahre werden unabhängig simuliert.");
  });

  it("figure 3 draws 96 straight curves with 28 points each", () => {
    const figure = figureOf(3);
    const group = figure.slice(figure.indexOf("data-curves"), figure.indexOf("</g>", figure.indexOf("data-curves")));
    const curves = [...group.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1].split(" "));
    expect(curves).toHaveLength(96);
    expect(curves.every((points) => points.length === 28)).toBe(true);
    expect(textOf(figure)).toContain("Technischer Schwellenwert – 250 Vollzyklen pro Jahr");
    expect(figure.match(/<option /g)).toHaveLength(96);
  });

  it("figure 4 shows 15 unconnected years, eight of them below the threshold", () => {
    const figure = figureOf(4);
    expect(figure).not.toContain("<polyline");
    expect(figure.match(/data-below="true"/g)).toHaveLength(8);
    expect(figure.match(/data-below="false"/g)).toHaveLength(7);
    const body = textOf(figure, " ");
    for (const value of ["250,82", "250,00", "235,10", "263,60", "8 von 15"]) expect(body).toContain(value);
  });

  it("attributes the own investigation to the historical schema, apart from the literature", () => {
    const start = html.indexOf("PVNAVIGATOR_ (2027) – Erweiterte");
    const own = textOf(html.slice(start, html.indexOf("</section>", start)));
    expect(own).toContain("physikalisches Berechnungsschema 1.2.0 zum Zeitpunkt der ursprünglichen Untersuchung");
    expect(own).not.toMatch(/doi|https?:/i);
    expect(html.match(/id="quelle-\d+"/g)).toHaveLength(3);
  });
});
