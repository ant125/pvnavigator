/**
 * Numbered bibliography of `/methodik/physikalisches-speichermodell`.
 *
 * Numbering follows the Technische Referenz (`REFERENZ_SOURCES`): [1] is the
 * PVGIS user manual, [2] is Weniger (2013). Publication titles come from that
 * list; only the cited places, the use and the classification are specific to
 * this article. Official URLs and verified page links resolve from
 * `@pv-methodology/registry`.
 *
 * Rule for every section of this article: each source listed here is cited
 * at least once, each inline citation resolves to an entry, and each cited
 * place has a backlink (checked in `speichermodellSources.test.ts` and the
 * article test).
 */

import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import {
  REFERENZ_SOURCES,
  type ReferenzSource,
} from "@/lib/methodik/referenzSources";

/** Stable cite-site ids (`cite-<id>` in the page). */
export const SPEICHERMODELL_CITE_IDS = {
  pvgisErzeugungsdaten: "sm-pvgis-erzeugungsdaten",
  wenigerBilanzmodell: "sm-weniger-bilanzmodell",
  wenigerTopologie: "sm-weniger-topologie",
  wenigerZeitschritt: "sm-weniger-zeitschritt",
} as const;

function referenzEntry(number: number): ReferenzSource {
  const entry = REFERENZ_SOURCES.find((source) => source.number === number);
  if (!entry) {
    throw new Error(`speichermodellSources: Technische Referenz has no source [${number}]`);
  }
  return entry;
}

export const SPEICHERMODELL_SOURCES: readonly ReferenzSource[] = [
  {
    number: 1,
    registryId: referenzEntry(1).registryId,
    bibliographic: {
      heading: referenzEntry(1).bibliographic.heading,
      lines: ["Abschnitt 9: Hourly solar radiation and PV power."],
      classification:
        "Datengrundlage. Die zeitliche Aufbereitung der PVGIS-Zeitreihen auf das 15-Minuten-Raster ist Teil des eigenen Modells.",
      usage:
        "Datengrundlage der modellierten PV-Erzeugung, Eingangsgröße der Energieverteilung.",
    },
  },
  {
    number: 2,
    registryId: referenzEntry(2).registryId,
    bibliographic: {
      heading: referenzEntry(2).bibliographic.heading,
      lines: [
        "Relevante Stellen in diesem Dokument: Kapitel 2.1 (Systemtopologie, Seiten 9–11), Seite 28 (Abschnitt 3.3.2, Batteriespeicher) und Seite 53 (Abschnitt 4.2, Sensitivitätsanalyse).",
      ],
      classification:
        "Wissenschaftliche Grundlage. Die Zeitschrittweite von 15 Minuten, das Modelljahr von 365 Tagen, die Kapazitätsreihe und die Simulationsarchitektur sind eigene Modellannahmen von SPEICHERGRENZE und werden nicht auf diese Quelle zurückgeführt.",
      usage:
        "wissenschaftlicher Hintergrund der energetischen Simulation von PV-Batteriesystemen: Einordnung des bilanziellen Batteriemodells, AC- und DC-gekoppelte Systemtopologien und Einfluss der Simulationszeitschrittweite. Kein Nachweis einer externen Validierung des Modells von SPEICHERGRENZE oder der Zeitschrittweite von 15 Minuten.",
    },
    pageRefIds: [
      "kap-2-1-systemtopologie",
      "s-28-batteriemodelle",
      "s-53-simulationszeitschrittweite",
    ],
  },
] as const;

export const SPEICHERMODELL_BACKLINKS: readonly MethodikBacklink[] = [
  {
    sourceNumber: 1,
    citeId: SPEICHERMODELL_CITE_IDS.pvgisErzeugungsdaten,
    label: "02 Energetische Systemgrenze",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerBilanzmodell,
    label: "01 Modellbeschreibung",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerTopologie,
    label: "02 Abgrenzung gegenüber AC- und DC-gekoppelten Speichersystemen",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerZeitschritt,
    label: "03 Zeitliche Modellgrenzen",
  },
] as const;
