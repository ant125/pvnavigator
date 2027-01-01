import { describe, expect, it } from "vitest";

import {
  REFERENZ_SOURCES,
  doiUrl,
  referenzCiteAnchor,
  referenzSourceAnchor,
  resolveReferenzSourceLinks,
  resolveReferenzSourceUrl,
} from "./referenzSources";

describe("referenzSources", () => {
  it("numbers 1–14 uniquely and maps every entry to a registry id with a URL", () => {
    expect(REFERENZ_SOURCES.map((source) => source.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ]);
    for (const source of REFERENZ_SOURCES) {
      const url = resolveReferenzSourceUrl(source.registryId);
      expect(url, source.registryId).toMatch(/^https:\/\//);
    }
  });

  it("builds stable anchors and DOI links", () => {
    expect(referenzSourceAnchor(2)).toBe("quelle-2");
    expect(referenzCiteAnchor("pv-jahresertrag")).toBe("cite-pv-jahresertrag");
    expect(doiUrl("10.1038/s41560-024-01620-9")).toBe(
      "https://doi.org/10.1038/s41560-024-01620-9"
    );
  });

  it("exposes verified registry deep links without inventing unavailable ones", () => {
    const pvgis = resolveReferenzSourceLinks("pvgis-jrc");
    expect(pvgis.map((link) => link.kind)).toEqual([
      "originalPublication",
      "relevantPage",
    ]);

    const weniger = resolveReferenzSourceLinks(
      "weniger-2013-dimensionierung-pv-speicher"
    );
    expect(weniger.map((link) => link.kind)).toEqual([
      "originalPublication",
      "pdf",
      "relevantPage",
    ]);
    expect(
      weniger.find((link) => link.kind === "relevantPage")?.url
    ).toContain("#page=31");
    expect(weniger.find((link) => link.kind === "relevantPage")?.detail).toMatch(
      /Druckseite/
    );

    const inspektion = resolveReferenzSourceLinks(
      "htw-berlin-stromspeicher-inspektion-2026"
    );
    expect(inspektion.map((link) => link.kind)).toEqual([
      "originalPublication",
      "pdf",
      "relevantPage",
    ]);
    expect(
      inspektion.find((link) => link.kind === "relevantPage")?.url
    ).toContain("#page=49");

    const figgener = resolveReferenzSourceLinks(
      "figgener-2024-nature-energy-home-storage"
    );
    expect(figgener.map((link) => link.kind)).toEqual([
      "originalPublication",
      "doi",
    ]);

    const wpuq = resolveReferenzSourceLinks("wpuq-scientific-data");
    expect(wpuq.map((link) => link.kind)).toEqual([
      "originalPublication",
      "doi",
      "dataset",
    ]);

    const vz = resolveReferenzSourceLinks(
      "verbraucherzentrale-rlp-speichergroesse-2024"
    );
    expect(vz.map((link) => link.kind)).toEqual(["originalPublication", "pdf"]);

    const bdew = resolveReferenzSourceLinks("bdew-h25-dynamized-v1");
    expect(bdew.map((link) => link.kind)).toEqual([
      "originalPublication",
      "pdf",
      "relevantPage",
    ]);
    expect(bdew.find((link) => link.kind === "relevantPage")?.url).toContain(
      "#page=4"
    );

    const wallbox = resolveReferenzSourceLinks("wallbox-inspektion-2025");
    expect(wallbox.map((link) => link.kind)).toEqual([
      "originalPublication",
      "pdf",
    ]);

    expect(resolveReferenzSourceUrl("bipm-si-brochure")).toMatch(/^https:\/\//);
    expect(
      resolveReferenzSourceUrl("pvgis-data-sources-calculation-methods")
    ).toMatch(/^https:\/\//);
    expect(resolveReferenzSourceUrl("pvmet-energy-rating")).toMatch(
      /^https:\/\//
    );
    expect(resolveReferenzSourceUrl("nist-si-appendix-b8")).toMatch(
      /^https:\/\//
    );
  });
});
