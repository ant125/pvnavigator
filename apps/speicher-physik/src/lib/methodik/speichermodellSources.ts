/**
 * Numbered bibliography of `/methodik/physikalisches-speichermodell`.
 *
 * Numbering follows the Technische Referenz (`REFERENZ_SOURCES`): [1] is the
 * PVGIS user manual, [2] is Weniger (2013), [13] is Orth, Weniger and
 * Meissner (2022) and [14] is Orth et al. (2023). Publication titles come from that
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
  orthKapazitaet: "sm-orth-kapazitaet",
  wenigerLadezustand: "sm-weniger-ladezustand",
  wenigerEnergiebilanz: "sm-weniger-energiebilanz",
  orthVerlustmechanismen: "sm-orth-verlustmechanismen",
  orthBatteriewirkungsgrad: "sm-orth-batteriewirkungsgrad",
  orthUmwandlungspfade: "sm-orth-umwandlungspfade",
  orthTeillast: "sm-orth-teillast",
  wenigerSpeicherleistung: "sm-weniger-speicherleistung",
  orthSystemverbrauch: "sm-orth-systemverbrauch",
  orthStandbyMesswerte: "sm-orth-standby-messwerte",
  orthStandbyAbbildung: "sm-orth-standby-abbildung",
  wenigerSelbstentladung: "sm-weniger-selbstentladung",
  orthReserveKontext: "sm-orth-reserve-kontext",
  orthReserveAbgrenzung: "sm-orth-reserve-abgrenzung",
  wenigerBilanzierung: "sm-weniger-bilanzierung",
  wenigerEigenverbrauchsanteil: "sm-weniger-eigenverbrauchsanteil",
  wenigerZyklenAuslastung: "sm-weniger-zyklen-auslastung",
  wenigerZyklenDefinition: "sm-weniger-zyklen-definition",
  wenigerAbbildung10: "sm-weniger-abbildung-10",
  wenigerLebensdauer: "sm-weniger-lebensdauer",
  pvgisUntersuchungsdaten: "sm-pvgis-untersuchungsdaten",
  orthWirkungsgradeSensitivitaet: "sm-orth-wirkungsgrade-sensitivitaet",
  wenigerLeistungSensitivitaet: "sm-weniger-leistung-sensitivitaet",
  orthReserveDimensionierung: "sm-orth-reserve-dimensionierung",
  orthModellgrenzen: "sm-orth-modellgrenzen",
  pvgisParameterTabelle: "sm-pvgis-parameter-tabelle",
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
        "Datengrundlage der modellierten PV-Erzeugung, Eingangsgröße der Energieverteilung, sowie der historischen PV-Erzeugungsdaten (PVGIS-SARAH2, 2006–2020) der eigenen numerischen Untersuchungen (Abschnitte 13 bis 15).",
    },
  },
  {
    number: 2,
    registryId: referenzEntry(2).registryId,
    bibliographic: {
      heading: referenzEntry(2).bibliographic.heading,
      lines: [
        "Relevante Stellen in diesem Dokument: Kapitel 2.1 (Systemtopologie, Seiten 9–11), Seiten 28–29 (Abschnitt 3.3.2, Batteriespeicher, Gleichungen 3.10–3.13), Seiten 30–31 (Kapitel 4.1, energetische Bewertungsgrößen, Gleichungen 4.1–4.9), Seiten 40–41 (Kapitel 4.2.3, Speicherleistung) und Seite 53 (Abschnitt 4.2, Sensitivitätsanalyse).",
        "Weniger bezieht den Ladezustand auf die Nennkapazität (SOC_MIN = 20 %, SOC_MAX = 80 %), begrenzt die Lade- und Entladeleistung auf 1 kW je kWh und setzt Wirkungsgrade von 94 % und 95 % an. SPEICHERGRENZE bezieht den Ladezustand auf die nutzbare Kapazität und verwendet eigene Wirkungsgrade und Leistungsgrenzen.",
        "Weniger nennt auf Seite 29 für Lithium-Ionen-Batterien unter Verweis auf eine frühere Veröffentlichung eine Selbstentladung in der Größenordnung von 1 % im Monat und vernachlässigt sie in seinem Simulationsmodell. Die Seiten 30 und 31 beschreiben die Energieflüsse und Bewertungsgrößen (Gleichungen 4.1–4.6), definieren den Eigenverbrauchsanteil aus der direkt verbrauchten PV-Energie und der Energie zur Batterieladung (Gleichung 4.2), unterscheiden zyklische und kalendarische Lebensdauer (Gleichungen 4.7 und 4.8) und bestimmen die jährliche Zyklenanzahl aus der DC-seitig entladenen Energie (Gleichung 4.9).",
      ],
      classification:
        "Wissenschaftliche Grundlage. Die Zeitschrittweite von 15 Minuten, das Modelljahr von 365 Tagen, die Kapazitätsreihe und die Simulationsarchitektur sind eigene Modellannahmen von SPEICHERGRENZE und werden nicht auf diese Quelle zurückgeführt. Die erweiterten Energiebilanzgleichungen von SPEICHERGRENZE (Abschnitt 11: Hilfsenergie, Selbstentladung, Reservenerhaltung, Netzbezugsaufteilung), die Beispielrechnungen sowie die Umsetzung der DC-Zyklenzahl im Batteriemodell (Abschnitt 12) sind eigene Implementierungen und eigene Rechnungen. Aus der Quelle stammen das energetische Modellierungsprinzip und das Definitionsprinzip der Zyklenzahl.",
      usage:
        "wissenschaftlicher Hintergrund der energetischen Simulation von PV-Batteriesystemen: Einordnung des bilanziellen Batteriemodells, AC- und DC-gekoppelte Systemtopologien, bilanzielle Fortschreibung des Energieinhalts und Ladezustand, Einfluss der Speicherleistung und Einfluss der Simulationszeitschrittweite, Hinweis auf die im Simulationsmodell vernachlässigte Selbstentladung (Abschnitt 09, Sekundärliteratur-Kontext, keine Messung und keine Validierung der eigenen Umsetzung), energetische Bilanzierung und Bewertungsgrößen (Abschnitt 11) sowie Definitionsprinzip der äquivalenten DC-Vollzyklen und Unterscheidung von Zyklen- und kalendarischer Lebensdauer (Abschnitt 12). Einordnung der Leistungsabhängigkeit der Speicherauslastung in der eigenen Sensitivitätsanalyse (Abschnitt 14, Speicherleistung, Kapitel 4.2.3). Kein Nachweis einer externen Validierung des Modells von SPEICHERGRENZE oder der Zeitschrittweite von 15 Minuten.",
    },
    pageRefIds: [
      "kap-2-1-systemtopologie",
      "s-28-batteriemodelle",
      "s-29-batteriemodell-gleichungen",
      "s-30-bewertungsgroessen",
      "s-31-zyklen",
      "s-40-speicherleistung",
      "s-41-speicherleistung",
      "s-53-simulationszeitschrittweite",
    ],
  },
  {
    number: 13,
    registryId: referenzEntry(13).registryId,
    bibliographic: {
      heading: referenzEntry(13).bibliographic.heading,
      lines: [
        "Relevante Stelle in diesem Dokument: gedruckte Seite 17, im zweiseitigen PDF die PDF-Viewer-Seite 2. Dort wird die zusätzliche Kapazitätsreserve ersatzstromfähiger PV-Speichersysteme beschrieben, die im Normalbetrieb nicht genutzt wird.",
      ],
      classification:
        "Wissenschaftlicher Kontext. Die angebotenen Reservegrößen, der Algorithmus der automatischen Reservenerhaltung, das 250-Zyklen-Kriterium und die Planungsformel für die empfohlene Anfangskapazität sind eigene methodische Festlegungen von SPEICHERGRENZE und werden nicht auf diese Quelle zurückgeführt.",
      usage:
        "Wissenschaftlicher Kontext zur zusätzlichen Kapazitätsreserve ersatzstromfähiger PV-Speichersysteme (Abschnitt 10) und zur fachlichen Einordnung der Reserve als zusätzlicher Kapazitätsbedarf in der reserve-additiven Dimensionierung (Abschnitt 14). Die Quelle liefert keine Herleitung der Reservegröße, des Ladealgorithmus zur Reservenerhaltung, des 250-Zyklen-Kriteriums oder der Planungsformel.",
    },
  },
  {
    number: 14,
    registryId: referenzEntry(14).registryId,
    bibliographic: {
      heading: referenzEntry(14).bibliographic.heading,
      lines: [
        "Relevante Stellen in diesem Dokument: Seite 1 (Untersuchungsumfang, gemessene nutzbare Energiemenge), Seiten 9–10 mit Abbildung 6 (Batteriewirkungsgrad), Seite 14 mit Abbildung 12 und Tabelle VI (Umwandlungspfade, Leistungsabhängigkeit) sowie Seiten 17–18 mit Kapitel 2.6 sowie den Abbildungen 15 und 16 (Leistungsaufnahme im Standby-Betrieb).",
        "Die Veröffentlichung enthält Messdaten. Die Zahlen in den Abschnitten „Einordnung anhand veröffentlichter Messdaten“ (Abschnitte 06 und 08) stammen daraus. Die Rechenbeispiele und die Abbildungen 3 bis 5 sind eigene Rechnungen beziehungsweise Darstellungen der Modellfunktionen, keine Messdaten. Abbildung 6 stellt die veröffentlichten Messwerte der Modellannahme gegenüber.",
      ],
      classification:
        "Wissenschaftliche Grundlage / messtechnische Vergleichsdaten. Die konstanten Wirkungsgrade, die Leistungsgrenzen und die konstante Hilfsleistung von 15 W sind eigene Modellannahmen von SPEICHERGRENZE und werden nicht auf diese Quelle zurückgeführt.",
      usage:
        "Wissenschaftliche Einordnung der nutzbaren Speicherkapazität, der Batterie- und Umwandlungswirkungsgrade sowie des Standby-Verbrauchs kommerzieller PV-Batteriesysteme (Abschnitt 08). Die konstanten Wirkungsgrade und die konstante Hilfsleistung von 15 W sind eigene Modellparameter. Sie wurden nicht als Messmittelwerte aus dieser Untersuchung übernommen. Die 15 W sind insbesondere kein gemessener Jahresmittelwert der Veröffentlichung. Die Messdaten dienen außerdem der Einordnung der Wirkungsgrade in der Sensitivitätsanalyse (Abschnitt 14) und der Modellgrenzen (Abschnitt 15). Sie sind keine Validierung der eigenen numerischen Untersuchungen.",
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

export const SPEICHERMODELL_BACKLINKS: readonly MethodikBacklink[] = [
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerBilanzmodell,
    label: "01 Modellbeschreibung",
  },
  {
    sourceNumber: 1,
    citeId: SPEICHERMODELL_CITE_IDS.pvgisErzeugungsdaten,
    label: "02 Energetische Systemgrenze",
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
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthKapazitaet,
    label: "04 Definition der nutzbaren Speicherkapazität",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerLadezustand,
    label: "04 Relativer Ladezustand",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerEnergiebilanz,
    label: "05 Energetisches Grundprinzip",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthVerlustmechanismen,
    label: "06 Abbildung energetischer Verlustmechanismen",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthBatteriewirkungsgrad,
    label: "06 Einordnung anhand veröffentlichter Messdaten (Batteriewirkungsgrad)",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthUmwandlungspfade,
    label: "06 Einordnung anhand veröffentlichter Messdaten (Tabelle VI)",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthTeillast,
    label: "06 Grenzen der Wirkungsgradmodellierung",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerSpeicherleistung,
    label: "07 Unterschied zwischen Speicherkapazität und Speicherleistung",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthSystemverbrauch,
    label: "08 Elektrischer Eigenbedarf des Speichersystems",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthStandbyMesswerte,
    label: "08 Einordnung anhand veröffentlichter Messdaten",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthStandbyAbbildung,
    label: "08 Abbildung 6",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerSelbstentladung,
    label: "09 Modellannahme zur monatlichen Selbstentladung",
  },
  {
    sourceNumber: 13,
    citeId: SPEICHERMODELL_CITE_IDS.orthReserveKontext,
    label: "10 Zweck einer zusätzlichen Notstromreserve",
  },
  {
    sourceNumber: 13,
    citeId: SPEICHERMODELL_CITE_IDS.orthReserveAbgrenzung,
    label: "10 Abgrenzung gegenüber tatsächlicher Notstromfähigkeit",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerBilanzierung,
    label: "11 Grundlagen der energetischen Bilanzierung",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerEigenverbrauchsanteil,
    label: "11 Abgrenzung energetischer Kennzahlen",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerZyklenAuslastung,
    label: "12 Energetische Beschreibung der Speicherauslastung",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerZyklenDefinition,
    label: "12 Wissenschaftliche Definition nach Weniger",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerAbbildung10,
    label: "12 Abbildung 10",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerLebensdauer,
    label: "12 Aussagekraft und Grenzen der Zyklenkennzahl",
  },
  {
    sourceNumber: 1,
    citeId: SPEICHERMODELL_CITE_IDS.pvgisUntersuchungsdaten,
    label: "13 Datengrundlage der Untersuchungen",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthWirkungsgradeSensitivitaet,
    label: "14 Einfluss der Wirkungsgrade",
  },
  {
    sourceNumber: 2,
    citeId: SPEICHERMODELL_CITE_IDS.wenigerLeistungSensitivitaet,
    label: "14 Einfluss der Lade- und Entladeleistung",
  },
  {
    sourceNumber: 13,
    citeId: SPEICHERMODELL_CITE_IDS.orthReserveDimensionierung,
    label: "14 Notstromreserve als eigenständiger Kapazitätsbedarf",
  },
  {
    sourceNumber: 1,
    citeId: SPEICHERMODELL_CITE_IDS.pvgisParameterTabelle,
    label: "15 Zusammenfassung der Modellparameter",
  },
  {
    sourceNumber: 14,
    citeId: SPEICHERMODELL_CITE_IDS.orthModellgrenzen,
    label: "15 Elektrische und elektrochemische Modellgrenzen",
  },
] as const;
