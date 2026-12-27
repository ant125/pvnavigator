import { getMethodologySourceById } from "@pv-methodology/registry";
import { describe, expect, it } from "vitest";

import {
  REFERENZ_SOURCES,
  resolveReferenzSourceLinks,
} from "./referenzSources";
import {
  SPEICHERMODELL_BACKLINKS,
  SPEICHERMODELL_CITE_IDS,
  SPEICHERMODELL_SOURCES,
} from "./speichermodellSources";

describe("speichermodellSources", () => {
  it("keeps the numbering of the Technische Referenz ([1] PVGIS, [2] Weniger)", () => {
    expect(SPEICHERMODELL_SOURCES.map((s) => s.number)).toEqual([1, 2]);
    for (const source of SPEICHERMODELL_SOURCES) {
      const ref = REFERENZ_SOURCES.find((r) => r.number === source.number);
      expect(ref?.registryId).toBe(source.registryId);
      expect(ref?.bibliographic.heading).toBe(source.bibliographic.heading);
    }
    expect(SPEICHERMODELL_SOURCES[0].registryId).toBe("pvgis-jrc");
    expect(SPEICHERMODELL_SOURCES[1].registryId).toBe(
      "weniger-2013-dimensionierung-pv-speicher"
    );
  });

  it("resolves every entry from the registry with original and PDF links", () => {
    for (const source of SPEICHERMODELL_SOURCES) {
      const registry = getMethodologySourceById(source.registryId);
      expect(registry, source.registryId).toBeTruthy();
      const links = resolveReferenzSourceLinks(source.registryId, source.pageRefIds);
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) expect(link.url).toMatch(/^https:\/\//);
    }
  });

  it("links the three verified Weniger places to PDF pages", () => {
    const weniger = SPEICHERMODELL_SOURCES[1];
    const links = resolveReferenzSourceLinks(weniger.registryId, weniger.pageRefIds);
    const pages = links.filter((l) => l.kind === "relevantPage");
    expect(pages.map((l) => l.label)).toEqual([
      "Relevante Seite (Kap. 2.1)",
      "Relevante Seite (S. 28)",
      "Relevante Seite (S. 53)",
    ]);
    expect(pages.map((l) => new URL(l.url).hash)).toEqual([
      "#page=9",
      "#page=28",
      "#page=53",
    ]);
    expect(links.some((l) => l.kind === "pdf")).toBe(true);
  });

  it("throws for an unknown page reference instead of dropping it", () => {
    expect(() =>
      resolveReferenzSourceLinks("weniger-2013-dimensionierung-pv-speicher", ["gibt-es-nicht"])
    ).toThrow();
  });

  it("keeps the Technische Referenz output for Weniger unchanged (page 31)", () => {
    const links = resolveReferenzSourceLinks("weniger-2013-dimensionierung-pv-speicher");
    expect(links.filter((l) => l.kind === "relevantPage")).toHaveLength(1);
    expect(links.some((l) => l.url.endsWith("#page=31"))).toBe(true);
  });

  it("gives each backlink a source and a unique cite id from the declared set", () => {
    const declared = new Set<string>(Object.values(SPEICHERMODELL_CITE_IDS));
    const used = SPEICHERMODELL_BACKLINKS.map((b) => b.citeId);
    expect(new Set(used).size).toBe(used.length);
    expect(new Set(used)).toEqual(declared);
    for (const link of SPEICHERMODELL_BACKLINKS) {
      expect(SPEICHERMODELL_SOURCES.some((s) => s.number === link.sourceNumber)).toBe(true);
    }
  });

  it("separates scientific basis from own model assumptions", () => {
    const [pvgis, weniger] = SPEICHERMODELL_SOURCES;
    expect(pvgis.bibliographic.classification).toMatch(/^Datengrundlage/);
    expect(weniger.bibliographic.classification).toMatch(/^Wissenschaftliche Grundlage/);
    expect(weniger.bibliographic.classification).toMatch(/eigene Modellannahmen/);
    expect(weniger.bibliographic.usage).toMatch(/Kein Nachweis einer externen Validierung/);
  });
});
