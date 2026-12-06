import { describe, expect, it } from "vitest";
import { getMethodologySourceById } from "@pv-methodology/registry";

import {
  PV_ERZEUGUNG_BACKLINKS,
  PV_ERZEUGUNG_SOURCES,
} from "./pvErzeugungSources";
import { resolveReferenzSourceLinks } from "./referenzSources";

describe("pvErzeugungSources", () => {
  it("numbers [1]–[9] without duplicate registry ids", () => {
    expect(PV_ERZEUGUNG_SOURCES.map((source) => source.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    const ids = PV_ERZEUGUNG_SOURCES.map((source) => source.registryId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("resolves every bibliography entry from the methodology registry", () => {
    for (const source of PV_ERZEUGUNG_SOURCES) {
      const registry = getMethodologySourceById(source.registryId);
      expect(registry, source.registryId).toBeTruthy();
      expect(registry?.url).toMatch(/^https?:\/\//);
      expect(resolveReferenzSourceLinks(source.registryId).length).toBeGreaterThan(
        0
      );
    }
  });

  it("keeps cite backlinks within the numbered sources", () => {
    for (const link of PV_ERZEUGUNG_BACKLINKS) {
      expect(
        PV_ERZEUGUNG_SOURCES.some((source) => source.number === link.sourceNumber)
      ).toBe(true);
      expect(link.citeId.length).toBeGreaterThan(0);
    }
  });
});
