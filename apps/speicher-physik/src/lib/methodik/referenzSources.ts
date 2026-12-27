import {
  getMethodologySourceById,
  type MethodologyResourceLinks,
  type MethodologySource,
} from "@pv-methodology/registry";

/**
 * Numbered bibliography for `/methodik/referenz`.
 * Official URLs and verified deep links always resolve from the registry.
 */

export type ReferenzSource = {
  number: number;
  registryId: string;
  /** Bibliographic body shown on the page (German, fixed copy). */
  bibliographic: {
    heading: string;
    lines: readonly string[];
    usage: string;
    /**
     * Scientific classification of the use in this document, e.g.
     * "Wissenschaftliche Grundlage" or "Datengrundlage". Optional.
     */
    classification?: string;
  };
  /**
   * Ids of `links.relevantPages` registry entries cited by this document.
   * When set, these replace the registry's default `relevantPage` link in
   * this bibliography entry; absent, the default link is shown.
   */
  pageRefIds?: readonly string[];
};

export type ReferenzSourceLink = {
  kind:
    | "originalPublication"
    | "pdf"
    | "relevantPage"
    | "doi"
    | "dataset";
  label: string;
  url: string;
  detail?: string;
};

export const REFERENZ_SOURCES: readonly ReferenzSource[] = [
  {
    number: 1,
    registryId: "pvgis-jrc",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre: Photovoltaic Geographical Information System (PVGIS). PVGIS 5 User Manual.",
      lines: ["Abschnitt 9: Hourly solar radiation and PV power."],
      usage: "Datengrundlage der modellierten PV-Erzeugung.",
    },
  },
  {
    number: 2,
    registryId: "weniger-2013-dimensionierung-pv-speicher",
    bibliographic: {
      heading:
        "Weniger, J. (2013): Dimensionierung und Netzintegration von PV-Speichersystemen. Masterarbeit, Hochschule für Technik und Wirtschaft Berlin.",
      lines: [
        "Kapitel 4.1, Seiten 30–31, insbesondere Gleichungen (4.1), (4.2), (4.3) und (4.9).",
      ],
      usage:
        "energetische Bewertungsgrößen und Definition der jährlichen DC-Zyklenzahl. Abweichende Bilanzierungsgrenzen von SPEICHERGRENZE werden ausdrücklich erläutert.",
    },
  },
  {
    number: 3,
    registryId: "verbraucherzentrale-rlp-speichergroesse-2024",
    bibliographic: {
      heading:
        "Verbraucherzentrale Rheinland-Pfalz (2024): FaktenCheck Nr. 2 – Die richtige Speichergröße für Ihre Photovoltaik-Anlage.",
      lines: ["Abschnitt zur Speicherauslastung, Seite 4."],
      usage:
        "Orientierungswert für das eigene technische Auslastungskriterium von SPEICHERGRENZE.",
    },
  },
  {
    number: 4,
    registryId: "htw-berlin-stromspeicher-inspektion-2026",
    bibliographic: {
      heading:
        "Orth, N.; Meissner, L.; Weniger, J. (2026): Stromspeicher-Inspektion 2026. HTW Berlin und aquu. Version 1.0, März 2026.",
      lines: ["Seite 49: Garantiebedingungen und Restkapazität von Heimspeichern."],
      usage: "Kontext der planerischen Restkapazitätsannahme.",
    },
  },
  {
    number: 5,
    registryId: "figgener-2024-nature-energy-home-storage",
    bibliographic: {
      heading:
        "Figgener, J. et al. (2024): Multi-year field measurements of home storage systems and their use in capacity estimation. Nature Energy 9, 1438–1447.",
      lines: [],
      usage:
        "wissenschaftlicher Kontext zur Batteriealterung. Keine unmittelbare Übernahme einer empirischen Alterungsrate als Modellkonstante.",
    },
  },
  {
    number: 6,
    registryId: "wpuq-scientific-data",
    bibliographic: {
      heading:
        "Schlemminger, M.; Ohrdes, T.; Schneider, E.; Knoop, M. (2022): Dataset on electrical single-family house and heat pump load profiles in Germany. Scientific Data 9, 56.",
      lines: [],
      usage: "gemessene Referenzlastprofile für die Robustheitsanalyse.",
    },
  },
  {
    number: 7,
    registryId: "bdew-h25-dynamized-v1",
    bibliographic: {
      heading:
        "BDEW (2025): Hinweise zu den aktualisierten Standardlastprofilen Strom. Anwendungshilfe vom 17. März 2025.",
      lines: ["Abschnitt 2.1, Seiten 3–4: saisonale Dynamisierungsfunktion."],
      usage:
        "saisonale Dynamisierung des Haushaltslastprofils H25. Abweichende Modelljahreskonvention von SPEICHERGRENZE (365 Tage) wird ausdrücklich erläutert.",
    },
  },
  {
    number: 8,
    registryId: "wallbox-inspektion-2025",
    bibliographic: {
      heading:
        "Bergner, J.; Orth, N. (2025): Wallbox-Inspektion 2025. HTW Berlin, Version 1.0, Dezember 2025.",
      lines: [],
      usage:
        "Orientierung für die nominalen Mindestladeleistungen und die Phasenkonfiguration der modellierten Fahrzeugladung. Performance-Index und Wallbox-Bereitschaftsverbrauch gehen nicht in die Rechnung ein.",
    },
  },
  {
    number: 9,
    registryId: "bipm-si-brochure",
    bibliographic: {
      heading:
        "Bureau International des Poids et Mesures (BIPM): The International System of Units (SI), SI Brochure.",
      lines: [],
      usage: "physikalische Einheiten, SI-Präfixe und Schreibweisen.",
    },
  },
  {
    number: 10,
    registryId: "pvgis-data-sources-calculation-methods",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre: PVGIS – Data Sources and Calculation Methods.",
      lines: [],
      usage: "PV-Nennleistung und Standard-Testbedingungen.",
    },
  },
  {
    number: 11,
    registryId: "pvmet-energy-rating",
    bibliographic: {
      heading: "PVMet – Energy Rating.",
      lines: [],
      usage:
        "Standard-Testbedingungen einschließlich Referenzspektrum AM1.5G.",
    },
  },
  {
    number: 12,
    registryId: "nist-si-appendix-b8",
    bibliographic: {
      heading:
        "NIST Guide to the SI, Appendix B.8 – Conversion Factors.",
      lines: [],
      usage: "Umrechnung elektrischer Energieeinheiten.",
    },
  },
  {
    number: 13,
    registryId: "orth-2022-auslegung-solarstromspeicher",
    bibliographic: {
      heading:
        "Orth, N.; Weniger, J.; Meissner, L. (2022): Empfehlungen zur Auslegung von Solarstromspeichern. Sonnenenergie 02/2022, Seiten 16–17.",
      lines: [
        "Seite 17 (PDF-Viewer-Seite 2): zusätzliche Kapazitätsreserve ersatzstromfähiger PV-Speichersysteme, die im Normalbetrieb nicht genutzt wird.",
      ],
      usage:
        "begriffliche Unterscheidung zwischen täglicher Betriebskapazität und zusätzlicher Notstromreserve. Reservegröße, 250-Zyklen-Kriterium und Formel F-09.3 stammen nicht aus dieser Quelle.",
    },
  },
  {
    number: 14,
    registryId: "orth-et-al-2023-efficiency-characterization-26-storage-systems",
    bibliographic: {
      heading:
        "Orth, N.; Munzke, N.; Weniger, J.; Messner, C.; Schreier, R.; Mast, M.; Meissner, L.; Quaschning, V. (2023): Efficiency characterization of 26 residential photovoltaic battery storage systems. Journal of Energy Storage, Volume 65, Article 107299.",
      lines: [
        "Seite 1: Untersuchungsumfang und gemessene nutzbare Energiemenge; Seiten 9–10, Abb. 6: Batteriewirkungsgrad; Seite 14, Abb. 12 und Tabelle VI: Umwandlungspfade und Leistungsabhängigkeit; Seiten 17–18, Kap. 2.6 und Abb. 16: Leistungsaufnahme im Standby-Betrieb.",
      ],
      classification:
        "Wissenschaftliche Grundlage / messtechnische Vergleichsdaten. Die konstanten Wirkungsgrade und die konstante Hilfsleistung von SPEICHERGRENZE sind eigene Modellparameter.",
      usage:
        "Wissenschaftliche Einordnung der nutzbaren Speicherkapazität, der Batterie- und Umwandlungswirkungsgrade sowie des Standby-Verbrauchs. Die konstanten Wirkungsgrade und die Hilfsleistung von 15 W sind eigene Modellparameter und wurden nicht als Messmittelwerte aus dieser Untersuchung übernommen.",
    },
    pageRefIds: [
      "s-1-nutzbare-kapazitaet",
      "s-9-batteriewirkungsgrad-abb-6",
      "s-10-batteriewirkungsgrad-text",
      "s-14-umwandlungspfade-abb-12-tab-vi",
      "s-17-standby-kap-2-6",
      "s-18-standby-abb-16",
    ],
  },
] as const;

export function referenzSourceAnchor(number: number): string {
  return `quelle-${number}`;
}

export function referenzCiteAnchor(citeId: string): string {
  return `cite-${citeId}`;
}

export function resolveReferenzRegistrySource(
  registryId: string
): MethodologySource | undefined {
  return getMethodologySourceById(registryId);
}

export function resolveReferenzSourceUrl(registryId: string): string | null {
  return getMethodologySourceById(registryId)?.url ?? null;
}

export function doiUrl(doi: string): string {
  return `https://doi.org/${doi}`;
}

function relevantPageDetail(
  page: NonNullable<MethodologyResourceLinks["relevantPage"]>
): string | undefined {
  const parts: string[] = [];
  if (page.printPage) {
    parts.push(`Druckseite ${page.printPage}`);
  }
  if (
    typeof page.pdfPage === "number" &&
    page.printPage &&
    page.printPage !== String(page.pdfPage)
  ) {
    parts.push(`PDF-Viewer-Seite ${page.pdfPage}`);
  } else if (typeof page.pdfPage === "number" && !page.printPage) {
    parts.push(`PDF-Viewer-Seite ${page.pdfPage}`);
  }
  if (page.pageNote) {
    parts.push(page.pageNote);
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/**
 * Available, verified resource links for one bibliography entry.
 * Primary registry URL is always labeled Originalpublikation when present.
 */
export function resolveReferenzSourceLinks(
  registryId: string,
  pageRefIds?: readonly string[]
): ReferenzSourceLink[] {
  const source = getMethodologySourceById(registryId);
  if (!source) return [];

  const out: ReferenzSourceLink[] = [];
  if (source.url) {
    out.push({
      kind: "originalPublication",
      label: "Originalpublikation",
      url: source.url,
    });
  }

  const links = source.links;
  if (!links) return out;

  if (links.pdf) {
    out.push({
      kind: "pdf",
      label: "Volltext (PDF)",
      url: links.pdf,
    });
  }

  if (pageRefIds) {
    for (const id of pageRefIds) {
      const page = links.relevantPages?.find((entry) => entry.id === id);
      if (!page) {
        throw new Error(
          `referenzSources: registry source ${registryId} has no page link "${id}"`
        );
      }
      out.push({
        kind: "relevantPage",
        label: `Relevante Seite (${page.label})`,
        url: page.url,
        detail: relevantPageDetail(page),
      });
    }
  } else if (links.relevantPage?.url) {
    out.push({
      kind: "relevantPage",
      label: "Relevante Seite",
      url: links.relevantPage.url,
      detail: relevantPageDetail(links.relevantPage),
    });
  }

  if (links.doi) {
    out.push({
      kind: "doi",
      label: "DOI",
      url: doiUrl(links.doi),
      detail: links.doi,
    });
  }

  if (links.datasetUrl) {
    out.push({
      kind: "dataset",
      label: "Datensatz",
      url: links.datasetUrl,
    });
  }

  return out;
}
