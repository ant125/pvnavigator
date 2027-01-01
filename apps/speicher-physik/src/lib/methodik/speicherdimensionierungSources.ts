/**
 * Numbered bibliography of `/methodik/technische-speicherdimensionierung`.
 *
 * Numbers and headings come from the Technische Referenz (`REFERENZ_SOURCES`);
 * only the cited places and their use are specific to this article. URLs and
 * page links resolve from `@pv-methodology/registry`.
 */
import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import {
  REFERENZ_SOURCES,
  type ReferenzSource,
} from "@/lib/methodik/referenzSources";

/** Stable cite-site ids (`cite-<id>` in the page). */
export const DIMENSIONIERUNG_CITE_IDS = {
  vzAuslastung: "td-vz-auslastung",
  wenigerZyklen: "td-weniger-zyklen",
  vzOrientierungswert: "td-vz-orientierungswert",
  wenigerEinordnung: "td-weniger-einordnung",
  vzEinordnung: "td-vz-einordnung",
  pvgisErzeugungsdaten: "td-pvgis-erzeugungsdaten",
} as const;

function fromReferenz(
  number: number,
  specific: Omit<ReferenzSource["bibliographic"], "heading">,
  pageRefIds?: readonly string[]
): ReferenzSource {
  const entry = REFERENZ_SOURCES.find((source) => source.number === number);
  if (!entry) {
    throw new Error(
      `speicherdimensionierungSources: Technische Referenz has no source [${number}]`
    );
  }
  return {
    number,
    registryId: entry.registryId,
    bibliographic: { heading: entry.bibliographic.heading, ...specific },
    pageRefIds,
  };
}

export const DIMENSIONIERUNG_SOURCES: readonly ReferenzSource[] = [
  fromReferenz(1, {
    lines: ["Abschnitt 9: Hourly solar radiation and PV power."],
    classification: "Datengrundlage.",
    usage: "Datengrundlage der historischen PV-Erzeugungszeitreihen.",
  }),
  fromReferenz(
    2,
    {
      lines: ["Relevante Stelle in diesem Dokument: Seite 31, Gleichung 4.9."],
      classification: "Wissenschaftliche Grundlage.",
      usage: "Definition der jährlichen DC-bezogenen äquivalenten Zyklenzahl.",
    },
    ["s-31-zyklen"]
  ),
  fromReferenz(
    3,
    {
      lines: [
        "Relevante Stellen in diesem Dokument: Seiten 4–5, Abbildungen 2 und 3.",
      ],
      classification:
        "Fachlicher Orientierungswert. Die konkrete C250-Definition ist eine eigene methodische Festlegung von SPEICHERGRENZE.",
      usage:
        "Fachlicher Orientierungswert zur guten Speicherauslastung und Einordnung des abnehmenden Zusatznutzens weiterer Speicherkapazität.",
    },
    ["s-4-auslastung-abb-2", "s-5-zusatznutzen-abb-3"]
  ),
];

/** Every citation of the article, in reading order. */
export const DIMENSIONIERUNG_BACKLINKS: readonly MethodikBacklink[] = [
  {
    sourceNumber: 3,
    citeId: DIMENSIONIERUNG_CITE_IDS.vzAuslastung,
    label: "01 Aufgabenstellung der technischen Speicherdimensionierung",
  },
  {
    sourceNumber: 2,
    citeId: DIMENSIONIERUNG_CITE_IDS.wenigerZyklen,
    label: "02 Energetische Auslastung eines Batteriespeichers",
  },
  {
    sourceNumber: 3,
    citeId: DIMENSIONIERUNG_CITE_IDS.vzOrientierungswert,
    label: "02 Fachliche Grundlage des Schwellenwerts von 250 Vollzyklen",
  },
  {
    sourceNumber: 2,
    citeId: DIMENSIONIERUNG_CITE_IDS.wenigerEinordnung,
    label: "02 Wissenschaftliche und methodische Einordnung (Weniger)",
  },
  {
    sourceNumber: 3,
    citeId: DIMENSIONIERUNG_CITE_IDS.vzEinordnung,
    label: "02 Wissenschaftliche und methodische Einordnung (Verbraucherzentrale)",
  },
  {
    sourceNumber: 1,
    citeId: DIMENSIONIERUNG_CITE_IDS.pvgisErzeugungsdaten,
    label: "03 Zeitaufgelöste Berechnung",
  },
];
