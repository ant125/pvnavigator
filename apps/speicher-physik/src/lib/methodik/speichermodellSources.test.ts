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
  it("keeps the numbering of the Technische Referenz ([1] PVGIS, [2] Weniger, [13] Orth 2022, [14] Orth et al. 2023)", () => {
    expect(SPEICHERMODELL_SOURCES.map((s) => s.number)).toEqual([1, 2, 13, 14]);
    for (const source of SPEICHERMODELL_SOURCES) {
      const ref = REFERENZ_SOURCES.find((r) => r.number === source.number);
      expect(ref?.registryId).toBe(source.registryId);
      expect(ref?.bibliographic.heading).toBe(source.bibliographic.heading);
    }
    expect(SPEICHERMODELL_SOURCES[0].registryId).toBe("pvgis-jrc");
    expect(SPEICHERMODELL_SOURCES[1].registryId).toBe(
      "weniger-2013-dimensionierung-pv-speicher"
    );
    expect(SPEICHERMODELL_SOURCES[2].registryId).toBe("orth-2022-auslegung-solarstromspeicher");
    expect(SPEICHERMODELL_SOURCES[3].registryId).toBe(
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

  it("links the eight verified Weniger places to PDF pages", () => {
    const weniger = SPEICHERMODELL_SOURCES[1];
    const links = resolveReferenzSourceLinks(weniger.registryId, weniger.pageRefIds);
    const pages = links.filter((l) => l.kind === "relevantPage");
    expect(pages.map((l) => l.label)).toEqual([
      "Relevante Seite (Kap. 2.1)",
      "Relevante Seite (S. 28)",
      "Relevante Seite (S. 29)",
      "Relevante Seite (S. 30)",
      "Relevante Seite (S. 31)",
      "Relevante Seite (S. 40)",
      "Relevante Seite (S. 41)",
      "Relevante Seite (S. 53)",
    ]);
    expect(pages.map((l) => new URL(l.url).hash)).toEqual([
      "#page=9",
      "#page=28",
      "#page=29",
      "#page=30",
      "#page=31",
      "#page=40",
      "#page=41",
      "#page=53",
    ]);
    expect(links.some((l) => l.kind === "pdf")).toBe(true);
  });

  it("describes the Weniger pages 29 to 31 and keeps the own-implementation boundary", () => {
    const weniger = SPEICHERMODELL_SOURCES[1];
    const lines = weniger.bibliographic.lines.join(" ");
    expect(lines).toMatch(/Seiten 30–31 \(Kapitel 4\.1/);
    expect(lines).toMatch(/Größenordnung von 1 % im Monat und vernachlässigt sie/);
    expect(lines).toMatch(/Gleichung 4\.2/);
    expect(lines).toMatch(/Gleichungen 4\.7 und 4\.8/);
    expect(lines).toMatch(/Gleichung 4\.9/);
    expect(weniger.bibliographic.classification).toMatch(/eigene Implementierungen und eigene Rechnungen/);
    expect(weniger.bibliographic.usage).toMatch(/keine Messung und keine Validierung der eigenen Umsetzung/);
    // the Technische Referenz entry of Weniger keeps its own, unchanged description
    const registryNotes = resolveReferenzSourceLinks(weniger.registryId, ["s-29-batteriemodell-gleichungen"])
      .filter((l) => l.kind === "relevantPage")
      .map((l) => l.detail ?? "")
      .join(" ");
    expect(registryNotes).toMatch(/vernachlässigt sie in seinem Simulationsmodell/);
  });

  it("links the six verified Orth et al. pages, the PDF, the DOI and the original", () => {
    const orth = SPEICHERMODELL_SOURCES[3];
    const links = resolveReferenzSourceLinks(orth.registryId, orth.pageRefIds);
    expect(links.map((l) => l.kind)).toEqual([
      "originalPublication",
      "pdf",
      "relevantPage",
      "relevantPage",
      "relevantPage",
      "relevantPage",
      "relevantPage",
      "relevantPage",
      "doi",
    ]);
    expect(
      links.filter((l) => l.kind === "relevantPage").map((l) => new URL(l.url).hash)
    ).toEqual(["#page=1", "#page=9", "#page=10", "#page=14", "#page=17", "#page=18"]);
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

  it("links Orth, Weniger and Meissner (2022) to the PDF; printed page 17 is PDF viewer page 2", () => {
    const orth2022 = SPEICHERMODELL_SOURCES[2];
    const links = resolveReferenzSourceLinks(orth2022.registryId, orth2022.pageRefIds);
    expect(links.map((l) => l.kind)).toEqual(["originalPublication", "pdf", "relevantPage"]);
    expect(links[0].url).toBe("https://solar.htw-berlin.de/publikationen/auslegung-von-solarstromspeichern/");
    expect(links[1].url).toBe(
      "https://solar.htw-berlin.de/wp-content/uploads/ORTH-2022-Empfehlungen-zur-Auslegung-von-Solarstromspeichern.pdf"
    );
    expect(new URL(links[2].url).hash).toBe("#page=2");
    // the printed page stays visible next to the viewer page
    expect(links[2].detail).toMatch(/Druckseite 17/);
    expect(links[2].detail).toMatch(/PDF-Viewer-Seite 2/);
    expect(orth2022.bibliographic.lines.join(" ")).toMatch(/gedruckte Seite 17/);
  });

  it("does not attribute reserve sizes, algorithm, 250-cycle criterion or C1 formula to Orth et al. (2022)", () => {
    const orth2022 = SPEICHERMODELL_SOURCES[2];
    const text = `${orth2022.bibliographic.classification} ${orth2022.bibliographic.usage}`;
    for (const word of ["Reservegrößen", "Algorithmus", "250-Zyklen-Kriterium", "Planungsformel"]) {
      expect(text, word).toContain(word);
    }
    expect(text).toMatch(/eigene methodische Festlegungen/);
    expect(text).toMatch(/liefert keine Herleitung/);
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
    const [pvgis, weniger, , orth] = SPEICHERMODELL_SOURCES;
    expect(pvgis.bibliographic.classification).toMatch(/^Datengrundlage/);
    expect(weniger.bibliographic.classification).toMatch(/^Wissenschaftliche Grundlage/);
    expect(weniger.bibliographic.classification).toMatch(/eigene Modellannahmen/);
    expect(weniger.bibliographic.usage).toMatch(/Kein Nachweis einer externen Validierung/);
    expect(orth.bibliographic.classification).toMatch(
      /^Wissenschaftliche Grundlage \/ messtechnische Vergleichsdaten/
    );
    expect(orth.bibliographic.classification).toMatch(/eigene Modellannahmen/);
    expect(orth.bibliographic.usage).toMatch(/nicht als Messmittelwerte/);
    // the 15 W auxiliary power is an independent assumption, not a measured annual mean
    expect(orth.bibliographic.classification).toMatch(/Hilfsleistung von 15 W/);
    expect(orth.bibliographic.usage).toMatch(/kein gemessener Jahresmittelwert/);
  });
});
