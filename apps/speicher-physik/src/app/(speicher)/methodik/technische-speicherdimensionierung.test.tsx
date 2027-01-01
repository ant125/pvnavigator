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
import {
  DIMENSIONIERUNG_ROADMAP,
  illustrativeCapacitySeries,
} from "@/lib/methodik/speicherdimensionierung";
import {
  DIMENSIONIERUNG_BACKLINKS,
  DIMENSIONIERUNG_SOURCES,
} from "@/lib/methodik/speicherdimensionierungSources";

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

  it("renders the model metadata", () => {
    for (const [label, value] of [
      ["Batteriemodell", "1.3.1"],
      ["Physikalisches Berechnungsschema", "1.2.0"],
      ["Kapazitätsbereich", "3–30 kWh"],
      ["Kapazitätsschrittweite", "1 kWh"],
      ["Technisches Auslastungskriterium", "250 DC-Vollzyklen pro Jahr"],
      ["Planerischer Betrachtungszeitraum", "10 Jahre"],
    ]) {
      expect(spaced, label).toMatch(new RegExp(`${label}\\s+${value}`));
    }
  });

  it("renders exactly the published sections and no planned one", () => {
    const h2 = [...html.matchAll(/<h2[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    expect(h2).toEqual(
      DIMENSIONIERUNG_ROADMAP.filter((s) => s.status === "veröffentlicht").map(
        (s) => slugifyHeading(s.title)
      )
    );
    for (const s of DIMENSIONIERUNG_ROADMAP.filter((s) => s.status === "geplant")) {
      expect(ids(html)).not.toContain(slugifyHeading(s.title));
    }
  });

  it("has unique ids, and every in-page and cross-article anchor exists", () => {
    const all = ids(html);
    expect(new Set(all).size).toBe(all.length);
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
      expect(all, target).toContain(target);
    }
    const cross = [...html.matchAll(/href="(\/methodik\/[^"#]+)#([^"]+)"/g)];
    expect(cross.map((m) => m[2])).toEqual([
      "aequivalente-dc-vollzyklen",
      "f-09-1",
      "sensitivitaetsanalyse",
      "numerische-validierung",
      "studie-v1",
      "f-09-2",
      "f-09-3",
    ]);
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
    expect(pages(2)).toEqual(["#page=4", "#page=5"]);
  });

  it("keeps the three evidence categories distinct", () => {
    const boxes = [...html.matchAll(/<aside class="my-6[^"]*?(bg-\S+) px-4[^"]*"><p[^>]*>([^<]+)<\/p>/g)];
    expect(boxes.map((m) => m[2])).toEqual([
      "Wissenschaftliche Grundlage",
      "Fachlicher Orientierungswert",
      "Eigene methodische Festlegung",
    ]);
    const classes = [...html.matchAll(/<aside class="(my-6[^"]*)"/g)].map((m) => m[1]);
    expect(new Set(classes).size).toBe(3);
  });

  it("states definition and simulation scope", () => {
    const source = decode(html);
    for (const formula of [
      String.raw`n_{\mathrm{DC}}(C)=\frac{\overline{E_{\mathrm{dis,DC}}}(C)}{C}`,
      String.raw`\mathcal{C}=\{3,4,\ldots,30\}\,\mathrm{kWh}`,
      String.raw`15\cdot35040=525600`,
      String.raw`28\cdot15\cdot35040=14716800`,
      String.raw`\mathcal{C}_{250}=\{C\in\mathcal{C}:n_{\mathrm{DC}}(C)\geq250\}`,
      String.raw`C_{\mathrm{tech}}=\max(\mathcal{C}_{250})`,
      String.raw`C_{\mathrm{tech}}=7\,\mathrm{kWh}`,
    ]) {
      expect(source, formula).toContain(formula);
    }
    for (const value of ["525.600", "14.716.800"]) expect(text).toContain(value);
  });

  it("figure 1 names seven stages and the independence of the weather years", () => {
    const figure = html.slice(html.indexOf('id="abbildung-1"'));
    const body = textOf(figure.slice(0, figure.indexOf("</figure>")), " ");
    for (let n = 1; n <= 7; n++) expect(body).toContain(`Schritt ${n}:`);
    expect(body).toContain("15 unabhängige Wetterjahre in 15-Minuten-Auflösung");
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
});
