import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  getMethodologySourceById,
  getPublicHiddenSourceIds,
  getPublicMethodologySections,
} from "@pv-methodology/registry";
import { getReportMethodologySources } from "./reportMethodologySources";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID,
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  buildHouseholdLoadForPipeline,
  householdLoadPipelineFromOption,
  readHouseholdLoadPipeline,
  requireHouseholdLoadPipeline,
} from "./householdLoadPipeline";

describe("household load pipeline identity", () => {
  it("treats a missing snapshot field as the historical undynamized series", () => {
    expect(readHouseholdLoadPipeline(undefined)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
    expect(readHouseholdLoadPipeline(null)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
    expect(readHouseholdLoadPipeline("something-else")).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
  });

  it("recognises only the explicit dynamized token", () => {
    expect(readHouseholdLoadPipeline(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(householdLoadPipelineFromOption(undefined)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(householdLoadPipelineFromOption(false)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
    expect(householdLoadPipelineFromOption(true)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(
      requireHouseholdLoadPipeline(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1)
    ).toBe(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1);
    expect(() => requireHouseholdLoadPipeline(undefined)).toThrow(
      /householdLoadPipeline/
    );
  });
});

describe("H25 variant metadata", () => {
  it("registers both variants against the BDEW Anwendungshilfe", () => {
    const current = getMethodologySourceById("bdew-h25");
    const undynamized = getMethodologySourceById(
      HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID[HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED]
    );
    const dynamized = getMethodologySourceById(
      HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID[HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1]
    );
    expect(current?.url).toBe(
      "https://www.bdew.de/energie/standardlastprofile-strom/"
    );
    expect(undynamized?.url).toBe(current?.url);
    expect(dynamized?.url).toBe(current?.url);
    expect(undynamized?.description).toContain("Anwendungshilfe");
    expect(undynamized?.description).toContain("17.03.2025");
    expect(undynamized?.description).toContain("fehlende Kennung");
    expect(dynamized?.description).toContain("Anwendungshilfe");
    expect(dynamized?.description).toContain("Abschnitt 2.1");
    expect(dynamized?.description).toContain("neuer SPEICHERGRENZE-Berechnungen");
    expect(dynamized?.description).toContain("Keine vollständige BDEW-Konformität");
    expect(current?.description).toContain("bdew-h25-dynamized-v1");
    expect(getPublicHiddenSourceIds()).toContain("bdew-h25-undynamized");
    expect(getPublicHiddenSourceIds()).not.toContain("bdew-h25-dynamized-v1");
  });

  it("documents the dynamized profile publicly and cites the stored variant in reports", () => {
    const load = getPublicMethodologySections().find(
      (section) => section.id === "load_profiles"
    );
    const h25 = load?.entries.find((entry) => entry.id === "public-bdew-h25");
    expect(h25?.description).toContain("verwende ich");
    expect(h25?.description).toContain("saisonale Dynamisierung");
    expect(h25?.description).toContain("Jahresverbrauch");
    expect(h25?.description).not.toContain("wir");
    expect(h25?.links.map((link) => link.sourceId)).toEqual([
      "bdew-h25-dynamized-v1",
    ]);
    const legacyIds = getReportMethodologySources().map((source) => source.id);
    expect(legacyIds).toContain("bdew-h25-undynamized");
    expect(legacyIds).not.toContain("bdew-h25-dynamized-v1");
    const currentIds = getReportMethodologySources(
      undefined,
      undefined,
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    ).map((source) => source.id);
    expect(currentIds).toContain("bdew-h25-dynamized-v1");
    expect(currentIds).not.toContain("bdew-h25-undynamized");
  });

  it("builds H25 years from the pipeline token without inventing Dynamisierung", () => {
    const dyn = buildHouseholdLoadForPipeline({
      annualConsumptionKWh: 5000,
      year: 2019,
      pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    });
    const undyn = buildHouseholdLoadForPipeline({
      annualConsumptionKWh: 5000,
      year: 2019,
      pipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
    });
    expect(dyn).toEqual(
      createUserLoadProfile15MinForYear(5000, 2019, {
        dynamisierungApplied: true,
      })
    );
    expect(undyn).toEqual(createUserLoadProfile15MinForYear(5000, 2019));
    expect(dyn).not.toEqual(undyn);
  });

  it("keeps the public calculation on the product default inside calculateSpeicherResult", () => {
    const source = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "../app/(speicher)/calculate/runHouseholdCalculation.ts"
      ),
      "utf8"
    );
    expect(source).not.toMatch(/dynamisierungApplied\s*:/);
    expect(source).toContain("householdLoadPipeline");
  });
});
