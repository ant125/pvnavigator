import { describe, expect, it } from "vitest";
import { EV_METHODOLOGY_SOURCE_IDS } from "@ev-profile/loader";
import {
  getMethodologySourceById,
  getPublicMethodologySections,
  METHODOLOGY_CHAPTERS,
} from "@pv-methodology/registry";
import {
  PUBLIC_EV_REPORT_SOURCE_ID,
  getReportDurationInclusions,
  getReportMethodologySources,
} from "./reportMethodologySources";

const THERMBUILD_CITATION = {
  methodologySourceId: "thermbuild-fordatis-486",
} as const;

const WPUQ_HEATPUMP_CITATION = {
  methodologySourceId: "wpuq-wasserwasser-heatpump",
} as const;

describe("getReportMethodologySources", () => {
  it("cites WPuQ via the Scientific Data publication, not Zenodo", () => {
    const wpuq = getReportMethodologySources().find(
      (source) => source.id === "wpuq-scientific-data"
    );

    expect(wpuq).toMatchObject({
      title: "WPuQ Smart-Meter-Datensatz",
      organization: "Schlemminger et al., Scientific Data (2022)",
      linkLabel: "WPuQ Scientific Data",
      url: "https://www.nature.com/articles/s41597-022-01156-1",
    });
    expect(wpuq?.url).not.toMatch(/zenodo/i);
    expect(wpuq?.detail).toContain("NO_PV");
  });

  it("omits ThermBuild when no heat-pump profile was used", () => {
    const without = getReportMethodologySources();
    const absent = getReportMethodologySources(null);
    expect(without.map((source) => source.id)).not.toContain(
      "thermbuild-fordatis-486"
    );
    expect(absent.map((source) => source.id)).not.toContain(
      "thermbuild-fordatis-486"
    );
    expect(JSON.stringify(without)).not.toMatch(/ThermBuild/i);
    expect(JSON.stringify(without)).not.toMatch(/fordatis/i);
  });

  it("includes the registry ThermBuild source when that profile was used", () => {
    const registry = getMethodologySourceById("thermbuild-fordatis-486");
    expect(registry?.url).toBeTruthy();

    const sources = getReportMethodologySources(THERMBUILD_CITATION);
    const thermbuild = sources.find(
      (source) => source.id === "thermbuild-fordatis-486"
    );

    expect(thermbuild).toMatchObject({
      title: "ThermBuild Wärmepumpen-Messdaten",
      organization: "Fraunhofer / ThermBuild",
      linkLabel: "ThermBuild (Fordatis)",
    });
    expect(thermbuild?.url).toBe(registry?.url);
    expect(thermbuild?.url).toBeTruthy();
  });

  it("does not treat heatPumpEnabled-style flags as a ThermBuild citation", () => {
    const sources = getReportMethodologySources({
      methodologySourceId: null,
    });
    expect(sources.map((source) => source.id)).not.toContain(
      "thermbuild-fordatis-486"
    );
  });

  it("includes the WPuQ Wasser/Wasser source only when that profile was used", () => {
    const without = getReportMethodologySources();
    const luftwasser = getReportMethodologySources(THERMBUILD_CITATION);
    const wasserwasser = getReportMethodologySources(WPUQ_HEATPUMP_CITATION);
    const registry = getMethodologySourceById("wpuq-wasserwasser-heatpump");

    expect(without.map((source) => source.id)).not.toContain(
      "wpuq-wasserwasser-heatpump"
    );
    expect(luftwasser.map((source) => source.id)).not.toContain(
      "wpuq-wasserwasser-heatpump"
    );
    const ww = wasserwasser.find(
      (source) => source.id === "wpuq-wasserwasser-heatpump"
    );
    expect(ww).toBeDefined();
    expect(ww?.url).toBe(registry?.url);
    expect(JSON.stringify(ww)).not.toMatch(/SFH38/i);
    expect(JSON.stringify(ww)).not.toMatch(/laboratory/i);
  });
});

describe("getReportDurationInclusions", () => {
  const base = [
    "PVGIS-Wetterdaten",
    "Batteriesimulation",
    "Validierung mit 27 Referenzhaushalten",
  ];

  it("keeps the duration list unchanged without a heat pump", () => {
    expect(
      getReportDurationInclusions({ heatPump: null, cohortSize: 27 })
    ).toEqual(base);
    expect(getReportDurationInclusions({ cohortSize: 27 })).toEqual(base);
  });

  it("adds gemessenes Wärmepumpenprofil for a ThermBuild Luft/Wasser run", () => {
    expect(
      getReportDurationInclusions({
        heatPump: THERMBUILD_CITATION,
        cohortSize: 27,
      })
    ).toEqual([
      "PVGIS-Wetterdaten",
      "Batteriesimulation",
      "gemessenes Wärmepumpenprofil",
      "Validierung mit 27 Referenzhaushalten",
    ]);
  });

  it("adds gemessenes Wärmepumpenprofil for a Wasser/Wasser run", () => {
    expect(
      getReportDurationInclusions({
        heatPump: WPUQ_HEATPUMP_CITATION,
        cohortSize: 27,
      })
    ).toEqual([
      "PVGIS-Wetterdaten",
      "Batteriesimulation",
      "gemessenes Wärmepumpenprofil",
      "Validierung mit 27 Referenzhaushalten",
    ]);
  });

  it("adds the WW profile check only when a WW cohort size is present", () => {
    expect(
      getReportDurationInclusions({
        heatPump: WPUQ_HEATPUMP_CITATION,
        cohortSize: 27,
        wwCohortSize: 24,
      })
    ).toEqual([
      "PVGIS-Wetterdaten",
      "Batteriesimulation",
      "gemessenes Wärmepumpenprofil",
      "Validierung mit 27 Referenzhaushalten",
      "Validierung mit 24 Wasser/Wasser-Profilen",
    ]);
    expect(
      getReportDurationInclusions({
        heatPump: THERMBUILD_CITATION,
        cohortSize: 27,
        wwCohortSize: null,
      })
    ).not.toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Wasser\/Wasser-Profilen/),
      ])
    );
  });

  it("adds EV-Heimladeprofil only when EV methodology ids are present", () => {
    expect(
      getReportDurationInclusions({
        heatPump: null,
        ev: { methodologySourceIds: ["ev-v1-generated-load"] },
        cohortSize: 27,
      })
    ).toEqual([
      "PVGIS-Wetterdaten",
      "Batteriesimulation",
      "EV-Heimladeprofil",
      "Validierung mit 27 Referenzhaushalten",
    ]);
    expect(
      getReportDurationInclusions({ heatPump: null, ev: null, cohortSize: 27 })
    ).not.toContain("EV-Heimladeprofil");
  });
});

describe("Methodik Wärmepumpe", () => {
  it("documents ThermBuild measured profiles instead of the synthetic seasonal model", () => {
    const chapter = METHODOLOGY_CHAPTERS.find(
      (entry) => entry.id === "waermepumpe"
    );
    expect(chapter).toBeDefined();
    const text = [
      ...(chapter?.paragraphs ?? []),
      ...(chapter?.bullets ?? []),
      ...(chapter?.notes ?? []),
    ].join(" ");
    expect(text).toMatch(/ThermBuild/);
    expect(text).toMatch(/Fraunhofer/);
    expect(text).toMatch(/15-Minuten/);
    expect(text).toMatch(/Referenzprofil/);
    expect(text).toMatch(/skaliert/);
    expect(text).not.toMatch(/saisonale Gewichtung/);
    expect(text).toMatch(/Wasser\/Wasser/);
    expect(text).toMatch(/WPuQ/);
    expect(text).toMatch(/bewohnten Einfamilienhäusern/);
    expect(text).toMatch(/Wärmepumpenzähler/);
    expect(text).not.toMatch(/SFH38/);
    expect(text).not.toMatch(/Robustheit/);
    expect(text).not.toMatch(/https:\/\//);
  });

  it("lists the official ThermBuild source in Quellen", () => {
    const load = getPublicMethodologySections().find(
      (section) => section.id === "load_profiles"
    );
    const thermbuild = load?.entries.find(
      (entry) => entry.id === "public-thermbuild"
    );
    expect(thermbuild).toBeDefined();
    expect(thermbuild?.organization).toMatch(/Fraunhofer/);
    expect(thermbuild?.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceId: "thermbuild-fordatis-486",
          url: "https://fordatis.fraunhofer.de/handle/fordatis/486",
        }),
      ])
    );
  });

  it("lists the official WPuQ Wasser/Wasser source in Quellen", () => {
    const load = getPublicMethodologySections().find(
      (section) => section.id === "load_profiles"
    );
    const wpuqHp = load?.entries.find(
      (entry) => entry.id === "public-wpuq-wasserwasser"
    );
    expect(wpuqHp).toBeDefined();
    expect(wpuqHp?.description).toMatch(/Wasser\/Wasser/);
    expect(wpuqHp?.description).toMatch(/WPuQ/);
    expect(wpuqHp?.description).not.toMatch(/SFH38/);
    expect(wpuqHp?.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceId: "wpuq-wasserwasser-heatpump",
          url: "https://www.nature.com/articles/s41597-022-01156-1",
        }),
      ])
    );
  });

  it("registers WPuQ heat-pump production separately from household robustness", () => {
    const household = getMethodologySourceById("wpuq-scientific-data");
    const heatPump = getMethodologySourceById("wpuq-wasserwasser-heatpump");
    expect(household?.category).toBe("research");
    expect(heatPump?.category).toBe("load_profiles");
    expect(heatPump?.sourceType).toBe("dataset");
    expect(heatPump?.url).toBe(household?.url);
    expect(heatPump?.description).toMatch(/Wasser\/Wasser/);
    expect(heatPump?.description).toMatch(/HEATPUMP/);
    expect(getReportMethodologySources().map((source) => source.id)).not.toContain(
      "wpuq-wasserwasser-heatpump"
    );
  });

  it("aggregates eight EV registry ids into one public source", () => {
    expect(EV_METHODOLOGY_SOURCE_IDS).toHaveLength(8);
    for (const id of EV_METHODOLOGY_SOURCE_IDS) {
      expect(getMethodologySourceById(id), id).toBeDefined();
    }

    const without = getReportMethodologySources();
    const withEv = getReportMethodologySources(undefined, {
      methodologySourceIds: EV_METHODOLOGY_SOURCE_IDS,
    });
    const publicIds = withEv.map((source) => source.id);
    const evEntries = withEv.filter(
      (source) => source.id === PUBLIC_EV_REPORT_SOURCE_ID
    );

    expect(without.map((source) => source.id)).not.toContain(
      PUBLIC_EV_REPORT_SOURCE_ID
    );
    expect(JSON.stringify(without)).not.toMatch(/Elektroauto-Ladeprofile/);
    expect(JSON.stringify(without)).not.toMatch(/EV v1 –/);

    expect(evEntries).toHaveLength(1);
    expect(publicIds).not.toContain("wallbox-inspektion-2025");
    expect(evEntries[0]).toMatchObject({
      id: PUBLIC_EV_REPORT_SOURCE_ID,
      title: "SPEICHERGRENZE – Methodik für Elektroauto-Ladeprofile",
      organization: "PVNAVIGATOR_",
      url: null,
      linkLabel: null,
      detail:
        "Individuelles 15-Minuten-Heimladeprofil aus Fahrleistung, Fahrverhalten, Ladefenstern, Arbeitsplatzladung und Fahrzeugbatterie.",
    });
    for (const id of EV_METHODOLOGY_SOURCE_IDS) {
      expect(publicIds).not.toContain(id);
    }
    expect(JSON.stringify(withEv)).not.toMatch(/EV v1 –/);
    expect(
      withEv.filter((source) => source.id !== PUBLIC_EV_REPORT_SOURCE_ID)
    ).toEqual(without);
  });

  it("leaves PVGIS, BDEW, ThermBuild, and WPuQ unchanged when EV is enabled", () => {
    const luftwasser = getReportMethodologySources(THERMBUILD_CITATION);
    const luftwasserEv = getReportMethodologySources(THERMBUILD_CITATION, {
      methodologySourceIds: EV_METHODOLOGY_SOURCE_IDS,
    });
    const wasserwasser = getReportMethodologySources(WPUQ_HEATPUMP_CITATION);
    const wasserwasserEv = getReportMethodologySources(WPUQ_HEATPUMP_CITATION, {
      methodologySourceIds: EV_METHODOLOGY_SOURCE_IDS,
    });

    expect(
      luftwasserEv.filter((source) => source.id !== PUBLIC_EV_REPORT_SOURCE_ID)
    ).toEqual(luftwasser);
    expect(
      wasserwasserEv.filter(
        (source) => source.id !== PUBLIC_EV_REPORT_SOURCE_ID
      )
    ).toEqual(wasserwasser);
    expect(luftwasserEv.map((source) => source.id)).toEqual([
      "pvgis-jrc",
      "pvgis-sarah2",
      "bdew-h25-undynamized",
      "wpuq-scientific-data",
      "verbraucherzentrale-rlp-speichergroesse-2024",
      "weniger-2013-dimensionierung-pv-speicher",
      "htw-berlin-stromspeicher-inspektion-2026",
      "figgener-2024-nature-energy-home-storage",
      "thermbuild-fordatis-486",
      PUBLIC_EV_REPORT_SOURCE_ID,
    ]);
    expect(wasserwasserEv.map((source) => source.id)).toEqual([
      "pvgis-jrc",
      "pvgis-sarah2",
      "bdew-h25-undynamized",
      "wpuq-scientific-data",
      "verbraucherzentrale-rlp-speichergroesse-2024",
      "weniger-2013-dimensionierung-pv-speicher",
      "htw-berlin-stromspeicher-inspektion-2026",
      "figgener-2024-nature-energy-home-storage",
      "wpuq-wasserwasser-heatpump",
      PUBLIC_EV_REPORT_SOURCE_ID,
    ]);
  });

  it("cites Wallbox-Inspektion 2025 only for the new surplus strategy", () => {
    const cited = getReportMethodologySources(undefined, {
      methodologySourceIds: [
        "ev-v1-generated-load",
        "wallbox-inspektion-2025",
      ],
    });
    const row = cited.find((source) => source.id === "wallbox-inspektion-2025");
    expect(row).toMatchObject({
      author: "Bergner, J.; Orth, N.",
      year: "2025",
      url: "https://solar.htw-berlin.de/studien/wallbox-inspektion-2025/",
    });
    expect(row?.locator).toMatch(/S\. 7/);
    expect(row?.locator).toMatch(/S\. 18/);
    expect(row?.locator).toMatch(/S\. 31/);
    expect(row?.detail).toMatch(/Performance-Index/);
    expect(row?.detail).toMatch(/kein Heimspeicher/);
  });
});
