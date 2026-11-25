import { describe, expect, it } from "vitest";
import { htw2022UsableUpperBoundKwh } from "./htwPlausibility";
import { citationNumbersOf, splitCitations } from "./reportCitations";
import {
  getCitedReportSources,
  getReportMethodologySources,
  REPORT_ORTH_SOURCE_ID,
  REPORT_SIZING_SOURCE_IDS,
} from "./reportMethodologySources";
import {
  dcDataBasisSentence,
  dcPlausibilityDetail,
  dcTechnicalLead,
  technicalBoundaryCaption,
} from "./speicherSizingCopy";

describe("V3 citation order", () => {
  it("numbers sources by first appearance and leaves the legacy list unchanged", () => {
    const legacy = getReportMethodologySources();
    expect(legacy.map((source) => source.id).slice(0, 4)).toEqual([
      "pvgis-jrc",
      "pvgis-sarah2",
      "bdew-h25-undynamized",
      "wpuq-scientific-data",
    ]);
    expect(legacy.map((source) => source.id)).not.toContain(REPORT_ORTH_SOURCE_ID);

    const cited = getCitedReportSources("dc-full-cycles");
    expect(cited.map((source) => source.id)).not.toContain(REPORT_ORTH_SOURCE_ID);
    expect(cited.map((source) => source.id).slice(0, 8)).toEqual([
      REPORT_SIZING_SOURCE_IDS.cycles,
      REPORT_SIZING_SOURCE_IDS.definition,
      REPORT_SIZING_SOURCE_IDS.warranty,
      REPORT_SIZING_SOURCE_IDS.field,
      "wpuq-scientific-data",
      "pvgis-jrc",
      "pvgis-sarah2",
      "bdew-h25-undynamized",
    ]);
    expect(citationNumbersOf(cited)[REPORT_SIZING_SOURCE_IDS.cycles]).toBe(1);
    expect(citationNumbersOf(cited)["wpuq-scientific-data"]).toBe(5);
    expect(citationNumbersOf(cited)["pvgis-jrc"]).toBe(6);
    expect(citationNumbersOf(cited)["pvgis-sarah2"]).toBe(7);
    expect(citationNumbersOf(cited)["bdew-h25-undynamized"]).toBe(8);

    const withoutRecommendation = getCitedReportSources(
      "dc-full-cycles",
      null,
      null,
      null,
      { includePlanning: false },
    );
    expect(withoutRecommendation.map((source) => source.id).slice(0, 2)).toEqual([
      REPORT_SIZING_SOURCE_IDS.cycles,
      REPORT_SIZING_SOURCE_IDS.definition,
    ]);
    expect(withoutRecommendation.map((source) => source.id)).not.toContain(
      REPORT_SIZING_SOURCE_IDS.warranty,
    );

    const incomplete = getCitedReportSources("dc-full-cycles", null, null, null, {
      includeBoundary: false,
      includePlanning: false,
    });
    expect(incomplete[0]?.id).toBe("wpuq-scientific-data");

    const historical = getCitedReportSources("legacy-plateau");
    expect(historical.map((source) => source.id)).toEqual(
      legacy.map((source) => source.id),
    );
  });

  it("places the combined marks on the capacity statements", () => {
    const numbers = citationNumbersOf(
      getCitedReportSources("dc-full-cycles"),
    );
    const caption = technicalBoundaryCaption("dc-full-cycles");
    const parts = splitCitations(caption);
    const cite = parts.find((part) => part.type === "cite");
    expect(cite && cite.type === "cite" ? cite.ids.map((id) => numbers[id]) : []).toEqual([
      1, 2,
    ]);
    expect(dcTechnicalLead(6)).toContain("mindestens 250 äquivalenten DC-Vollzyklen");
    expect(technicalBoundaryCaption("legacy-plateau")).toBe("Nutzbare Kapazität heute.");
    expect(dcDataBasisSentence({ householdSourceId: "bdew-h25-dynamized-v1", ev: false })).toContain(
      "«bdew-h25-dynamized-v1»",
    );
  });
});

describe("HTW 2022 plausibility bound", () => {
  it("quotes 6 kWh for 10 kWp and 4 000 kWh and does not invent a bound below the surplus condition", () => {
    expect(htw2022UsableUpperBoundKwh(10, 4000)).toBe(6);
    expect(htw2022UsableUpperBoundKwh(5, 8000)).toBe(7.5);
    expect(htw2022UsableUpperBoundKwh(1, 4000)).toBeNull();
    expect(dcPlausibilityDetail(10, 4000, 6, false)).toContain("6\u00A0kWh");
    expect(dcPlausibilityDetail(10, 4000, 6, false)).toContain(
      "nicht die technische Speichergrenze",
    );
    expect(dcPlausibilityDetail(10, 4000, 6, true)).toContain("Elektroauto");
  });
});
