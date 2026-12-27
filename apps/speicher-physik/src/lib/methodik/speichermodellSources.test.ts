import {
  METHODOLOGY_SOURCES,
  getMethodologySourceById,
} from "@pv-methodology/registry";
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
  it("keeps the numbering of the Technische Referenz ([1] PVGIS, [2] Weniger, [14] Orth et al.)", () => {
    expect(SPEICHERMODELL_SOURCES.map((s) => s.number)).toEqual([1, 2, 14]);
    for (const source of SPEICHERMODELL_SOURCES) {
      const ref = REFERENZ_SOURCES.find((r) => r.number === source.number);
      expect(ref?.registryId).toBe(source.registryId);
      expect(ref?.bibliographic.heading).toBe(source.bibliographic.heading);
    }
    expect(SPEICHERMODELL_SOURCES[0].registryId).toBe("pvgis-jrc");
    expect(SPEICHERMODELL_SOURCES[1].registryId).toBe(
      "weniger-2013-dimensionierung-pv-speicher"
    );
    expect(SPEICHERMODELL_SOURCES[2].registryId).toBe(
      "orth-et-al-2023-efficiency-characterization-26-storage-systems"
    );
  });

  it("registers number 14 once and no other registry entry for the same publication", () => {
    expect(REFERENZ_SOURCES.filter((r) => r.number === 14)).toHaveLength(1);
    const registryIds = REFERENZ_SOURCES.map((r) => r.registryId);
    expect(new Set(registryIds).size).toBe(registryIds.length);
    const orth = getMethodologySourceById(
      "orth-et-al-2023-efficiency-characterization-26-storage-systems"
    );
    expect(orth?.links?.doi).toBe("10.1016/j.est.2023.107299");
    const sameDoi = METHODOLOGY_SOURCES.filter(
      (entry) => entry.links?.doi === "10.1016/j.est.2023.107299"
    );
    expect(sameDoi).toHaveLength(1);
    const sameTitle = METHODOLOGY_SOURCES.filter((entry) =>
      /Efficiency characterization of 26/i.test(entry.title)
    );
    expect(sameTitle).toHaveLength(1);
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

  it("links the six verified Weniger places to PDF pages", () => {
    const weniger = SPEICHERMODELL_SOURCES[1];
    const links = resolveReferenzSourceLinks(weniger.registryId, weniger.pageRefIds);
    const pages = links.filter((l) => l.kind === "relevantPage");
    expect(pages.map((l) => l.label)).toEqual([
      "Relevante Seite (Kap. 2.1)",
      "Relevante Seite (S. 28)",
      "Relevante Seite (S. 29)",
      "Relevante Seite (S. 40)",
      "Relevante Seite (S. 41)",
      "Relevante Seite (S. 53)",
    ]);
    expect(pages.map((l) => new URL(l.url).hash)).toEqual([
      "#page=9",
      "#page=28",
      "#page=29",
      "#page=40",
      "#page=41",
      "#page=53",
    ]);
    expect(links.some((l) => l.kind === "pdf")).toBe(true);
  });

  it("links the four verified Orth et al. pages, the PDF, the DOI and the original", () => {
    const orth = SPEICHERMODELL_SOURCES[2];
    const links = resolveReferenzSourceLinks(orth.registryId, orth.pageRefIds);
    expect(links.map((l) => l.kind)).toEqual([
      "originalPublication",
      "pdf",
      "relevantPage",
      "relevantPage",
      "relevantPage",
      "relevantPage",
      "doi",
    ]);
    expect(
      links.filter((l) => l.kind === "relevantPage").map((l) => new URL(l.url).hash)
    ).toEqual(["#page=1", "#page=9", "#page=10", "#page=14"]);
    expect(links.find((l) => l.kind === "doi")?.url).toBe(
      "https://doi.org/10.1016/j.est.2023.107299"
    );
    expect(links.find((l) => l.kind === "originalPublication")?.url).toBe(
      "https://solar.htw-berlin.de/publikationen/efficiency-characterization-26-pv-storage-systems/"
    );
    expect(links.find((l) => l.kind === "pdf")?.url).toBe(
      "https://solar.htw-berlin.de/wp-content/uploads/ORTH-2023-Efficiency-characterization-of-26-residential-photovoltaic-battery-storage-systems.pdf"
    );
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
    const [pvgis, weniger, orth] = SPEICHERMODELL_SOURCES;
    expect(pvgis.bibliographic.classification).toMatch(/^Datengrundlage/);
    expect(weniger.bibliographic.classification).toMatch(/^Wissenschaftliche Grundlage/);
    expect(weniger.bibliographic.classification).toMatch(/eigene Modellannahmen/);
    expect(weniger.bibliographic.usage).toMatch(/Kein Nachweis einer externen Validierung/);
    expect(orth.bibliographic.classification).toMatch(
      /^Wissenschaftliche Grundlage \/ messtechnische Vergleichsdaten/
    );
    expect(orth.bibliographic.classification).toMatch(/eigene Modellannahmen/);
    expect(orth.bibliographic.usage).toMatch(/nicht als Messmittelwerte/);
  });
});
