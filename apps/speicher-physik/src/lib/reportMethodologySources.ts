import { getMethodologySourceById } from "@pv-methodology/registry";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID,
  readHouseholdLoadPipeline,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";
import type { SizingMethodology } from "@/lib/speicherRecommendation";

export type ReportSourceGroup = "sizing" | "data" | "component";

export type ReportSourceItem = {
  id: string;
  title: string;
  organization: string | null;
  url: string | null;
  linkLabel: string | null;
  detail: string | null;
  year: string | null;
  locator: string | null;
  /** Short author line for the V3 bibliography. Legacy reports keep `organization`. */
  author: string | null;
  group: ReportSourceGroup;
};

/**
 * Resolved heat-pump citation from the calculation, not from form state.
 * `null` means no heat-pump component was added to the run.
 */
export type ReportHeatPumpCitation = {
  methodologySourceId: string | null;
} | null;

/** EV methodology ids from the typed calculation result. */
export type ReportEvCitation = {
  methodologySourceIds: readonly string[];
} | null;

const THERMBUILD_SOURCE_ID = "thermbuild-fordatis-486";
const WPUQ_HEATPUMP_SOURCE_ID = "wpuq-wasserwasser-heatpump";
const UNDYNAMIZED_H25_SOURCE_ID =
  HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID["h25-undynamized"];
const DYNAMIZED_H25_SOURCE_ID =
  HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID[HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1];

const BASE_REPORT_SOURCE_IDS = [
  "pvgis-jrc",
  "pvgis-sarah2",
  "wpuq-scientific-data",
] as const;

export const REPORT_SIZING_SOURCE_IDS = {
  cycles: "verbraucherzentrale-rlp-speichergroesse-2024",
  definition: "weniger-2013-dimensionierung-pv-speicher",
  warranty: "htw-berlin-stromspeicher-inspektion-2026",
  field: "figgener-2024-nature-energy-home-storage",
} as const;

export const REPORT_ORTH_SOURCE_ID = "orth-2022-auslegung-solarstromspeicher";
export const REPORT_PVGIS_SOURCE_ID = "pvgis-jrc";
export const REPORT_SARAH2_SOURCE_ID = "pvgis-sarah2";
export const REPORT_WPUQ_SOURCE_ID = "wpuq-scientific-data";

export const REPORT_SOURCE_GROUP_LABEL: Record<ReportSourceGroup, string> = {
  sizing: "Wissenschaftliche Grundlagen der Speicherdimensionierung",
  data: "Datengrundlagen und Lastprofile",
  component: "Weitere Lastprofile",
};

const SIZING_REPORT_SOURCE_IDS = [
  REPORT_SIZING_SOURCE_IDS.cycles,
  REPORT_SIZING_SOURCE_IDS.definition,
  REPORT_SIZING_SOURCE_IDS.warranty,
  REPORT_SIZING_SOURCE_IDS.field,
] as const;

type ReportSourceId =
  | (typeof BASE_REPORT_SOURCE_IDS)[number]
  | (typeof SIZING_REPORT_SOURCE_IDS)[number]
  | typeof REPORT_ORTH_SOURCE_ID
  | typeof THERMBUILD_SOURCE_ID
  | typeof WPUQ_HEATPUMP_SOURCE_ID
  | typeof UNDYNAMIZED_H25_SOURCE_ID
  | typeof DYNAMIZED_H25_SOURCE_ID
  | "wallbox-inspektion-2025";

const REPORT_LINK_LABEL: Record<ReportSourceId, string> = {
  "pvgis-jrc": "PVGIS (EU JRC)",
  "pvgis-sarah2": "SARAH2 Strahlungsdaten",
  "wpuq-scientific-data": "WPuQ Scientific Data",
  "verbraucherzentrale-rlp-speichergroesse-2024": "Verbraucherzentrale Rheinland-Pfalz",
  "weniger-2013-dimensionierung-pv-speicher": "Weniger 2013",
  "htw-berlin-stromspeicher-inspektion-2026": "Stromspeicher-Inspektion 2026",
  "figgener-2024-nature-energy-home-storage": "Nature Energy 2024",
  "orth-2022-auslegung-solarstromspeicher": "HTW Berlin, 2022",
  "thermbuild-fordatis-486": "ThermBuild (Fordatis)",
  "wpuq-wasserwasser-heatpump": "WPuQ Wasser/Wasser-Wärmepumpe",
  "bdew-h25-undynamized": "BDEW Standardlastprofile Strom",
  "bdew-h25-dynamized-v1": "BDEW Standardlastprofile Strom",
  "wallbox-inspektion-2025": "Wallbox-Inspektion 2025",
};

const REPORT_TITLE: Partial<Record<ReportSourceId, string>> = {
  "thermbuild-fordatis-486": "ThermBuild Wärmepumpen-Messdaten",
};

const REPORT_ORGANIZATION: Partial<Record<ReportSourceId, string>> = {
  "thermbuild-fordatis-486": "Fraunhofer / ThermBuild",
};

const REPORT_AUTHOR: Partial<Record<ReportSourceId, string>> = {
  "figgener-2024-nature-energy-home-storage": "Figgener et al.",
  "wpuq-scientific-data": "Schlemminger et al.",
  "wpuq-wasserwasser-heatpump": "Schlemminger et al.",
  "wallbox-inspektion-2025": "Bergner, J.; Orth, N.",
};

const REPORT_DETAIL: Partial<Record<ReportSourceId, string>> = {
  "wpuq-scientific-data":
    "27 vollständig gemessene deutsche Einfamilienhaushalte (NO_PV, 2019).",
  "bdew-h25-undynamized":
    "H25 ohne saisonale Dynamisierung. Berichte ohne Kennung bleiben bei dieser Variante.",
  "bdew-h25-dynamized-v1":
    "H25 mit saisonaler Dynamisierung nach der BDEW-Anwendungshilfe vom 17.03.2025. Die Jahressumme bleibt der eingegebene Verbrauch.",
  "verbraucherzentrale-rlp-speichergroesse-2024":
    "Orientierung: mindestens 250 vollständige Lade- und Entladezyklen pro Jahr. Keine gesetzliche Grenze.",
  "weniger-2013-dimensionierung-pv-speicher":
    "Gleichung 4.9: jährliche Vollzyklen = DC-seitig entladene Batterieenergie / nutzbare Kapazität.",
  "htw-berlin-stromspeicher-inspektion-2026":
    "Herstellergarantien sichern häufig 80 % Restkapazität nach 10 Jahren zu. Garantiewert und Bezugsgröße variieren.",
  "figgener-2024-nature-energy-home-storage":
    "Feldmessungen an 21 privaten Heimspeichern. Mittlere Kapazitätsabnahme etwa 2 bis 3 Prozentpunkte pro Jahr, mit deutlicher Streuung. Keine garantierte Alterungsrate.",
  "orth-2022-auslegung-solarstromspeicher":
    "Unabhängige Plausibilitätsprüfung. Die veröffentlichte Obergrenze ersetzt die simulierte technische Speichergrenze nicht.",
  "wallbox-inspektion-2025":
    "Laborergebnis: Mindeststrom 6 A und Phasenumschaltung. Der Wallbox-Performance-Index wird nicht übernommen. Die Reihenfolge Heimspeicher vor Elektroauto ist eine Annahme von SPEICHERGRENZE; im Prüfaufbau war kein Heimspeicher enthalten.",
};

const REPORT_YEAR: Partial<Record<ReportSourceId, string>> = {
  "verbraucherzentrale-rlp-speichergroesse-2024": "2024",
  "weniger-2013-dimensionierung-pv-speicher": "2013",
  "htw-berlin-stromspeicher-inspektion-2026": "2026",
  "figgener-2024-nature-energy-home-storage": "2024",
  "orth-2022-auslegung-solarstromspeicher": "2022",
  "bdew-h25-undynamized": "2025",
  "bdew-h25-dynamized-v1": "2025",
  "wpuq-scientific-data": "2022",
  "wpuq-wasserwasser-heatpump": "2022",
  "wallbox-inspektion-2025": "2025",
};

const REPORT_LOCATOR: Partial<Record<ReportSourceId, string>> = {
  "weniger-2013-dimensionierung-pv-speicher": "Gleichung 4.9, Seite 31",
  "htw-berlin-stromspeicher-inspektion-2026": "Seite 49",
  "figgener-2024-nature-energy-home-storage": "Nature Energy",
  "orth-2022-auslegung-solarstromspeicher": "Sonnenenergie 02/2022, S. 16–17",
  "bdew-h25-dynamized-v1": "Anwendungshilfe vom 17.03.2025, Abschnitt 2.1",
  "wpuq-scientific-data": "Scientific Data 9, 56",
  "wpuq-wasserwasser-heatpump": "Scientific Data 9, 56",
  "pvgis-jrc": "PVGIS 5.2",
  "pvgis-sarah2": "SARAH-2",
  "wallbox-inspektion-2025":
    "Kap. 1 Exkurs S. 7; Abschnitt 2.2 S. 18; Abschnitt 3.1–3.2 S. 31–32",
};

export function usedThermBuildHeatPumpProfile(
  heatPump: ReportHeatPumpCitation | undefined
): boolean {
  return heatPump?.methodologySourceId === THERMBUILD_SOURCE_ID;
}

export function usedWasserWasserHeatPumpProfile(
  heatPump: ReportHeatPumpCitation | undefined
): boolean {
  return heatPump?.methodologySourceId === WPUQ_HEATPUMP_SOURCE_ID;
}

function usedMeasuredHeatPumpProfile(
  heatPump: ReportHeatPumpCitation | undefined
): boolean {
  return (
    usedThermBuildHeatPumpProfile(heatPump) ||
    usedWasserWasserHeatPumpProfile(heatPump)
  );
}

function toRegistrySource(id: string): ReportSourceItem {
  const source = getMethodologySourceById(id);
  if (!source) {
    throw new Error(`Missing methodology source for report: ${id}`);
  }
  const known = id as ReportSourceId;
  return {
    id: source.id,
    title: REPORT_TITLE[known] ?? source.title,
    organization: REPORT_ORGANIZATION[known] ?? source.organization,
    url: source.url,
    linkLabel: source.url
      ? (REPORT_LINK_LABEL[known] ?? source.title)
      : null,
    detail: REPORT_DETAIL[known] ?? null,
    year: REPORT_YEAR[known] ?? null,
    locator: REPORT_LOCATOR[known] ?? null,
    author: REPORT_AUTHOR[known] ?? null,
    group: reportSourceGroup(source.id),
  };
}

export function reportSourceGroup(id: string): ReportSourceGroup {
  if (
    (SIZING_REPORT_SOURCE_IDS as readonly string[]).includes(id) ||
    id === REPORT_ORTH_SOURCE_ID
  ) {
    return "sizing";
  }
  if (
    id === REPORT_PVGIS_SOURCE_ID ||
    id === REPORT_SARAH2_SOURCE_ID ||
    id === REPORT_WPUQ_SOURCE_ID ||
    id.startsWith("bdew-h25")
  ) {
    return "data";
  }
  return "component";
}

function toReportSource(id: ReportSourceId): ReportSourceItem {
  return toRegistrySource(id);
}

/** Presentation-only id. Internal EV registry ids stay on the calculation result. */
export const PUBLIC_EV_REPORT_SOURCE_ID = "public-ev-charging-profiles";

/**
 * One customer-facing EV citation. Internal registry ids remain unchanged
 * and are only used as the enablement signal / traceability check.
 * No public article yet — URL stays null and is never hardcoded.
 */
function toPublicEvReportSource(
  internalIds: readonly string[]
): ReportSourceItem {
  for (const id of internalIds) {
    if (!getMethodologySourceById(id)) {
      throw new Error(`Missing methodology source for report: ${id}`);
    }
  }
  return {
    id: PUBLIC_EV_REPORT_SOURCE_ID,
    title: "SPEICHERGRENZE – Methodik für Elektroauto-Ladeprofile",
    organization: "PVNAVIGATOR_",
    url: null,
    linkLabel: null,
    detail:
      "Individuelles 15-Minuten-Heimladeprofil aus Fahrleistung, Fahrverhalten, Ladefenstern, Arbeitsplatzladung und Fahrzeugbatterie.",
    year: null,
    locator: null,
    author: null,
    group: "component",
  };
}

/**
 * Compact report citations. URLs come only from the methodology registry.
 * A missing pipeline is the historical undynamized H25 series.
 * Heat-pump sources are included only when the calculation resolved that id.
 * EV registry ids are aggregated into one public source when present.
 */
export function getReportMethodologySources(
  heatPump?: ReportHeatPumpCitation,
  ev?: ReportEvCitation,
  householdLoadPipeline?: HouseholdLoadPipeline | null
): ReportSourceItem[] {
  const householdSourceId =
    readHouseholdLoadPipeline(householdLoadPipeline) ===
    HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
      ? DYNAMIZED_H25_SOURCE_ID
      : UNDYNAMIZED_H25_SOURCE_ID;
  const sources = [
    toReportSource("pvgis-jrc"),
    toReportSource("pvgis-sarah2"),
    toReportSource(householdSourceId),
    toReportSource("wpuq-scientific-data"),
    ...SIZING_REPORT_SOURCE_IDS.map((id) => toReportSource(id)),
  ];
  if (usedThermBuildHeatPumpProfile(heatPump)) {
    sources.push(toReportSource(THERMBUILD_SOURCE_ID));
  }
  if (usedWasserWasserHeatPumpProfile(heatPump)) {
    sources.push(toReportSource(WPUQ_HEATPUMP_SOURCE_ID));
  }
  const evIds = ev?.methodologySourceIds ?? [];
  if (evIds.length > 0) {
    sources.push(toPublicEvReportSource(evIds));
  }
  if (evIds.includes("wallbox-inspektion-2025")) {
    sources.push(toReportSource("wallbox-inspektion-2025"));
  }
  return sources;
}

/**
 * V3 bibliography in order of first appearance in the report.
 * Legacy reports keep the historical list and numbering.
 * The Orth rule of thumb is not a report source.
 */
export function getCitedReportSources(
  methodology: SizingMethodology,
  heatPump?: ReportHeatPumpCitation,
  ev?: ReportEvCitation,
  householdLoadPipeline?: HouseholdLoadPipeline | null,
  options?: {
    includeBoundary?: boolean;
    includePlanning?: boolean;
  },
): ReportSourceItem[] {
  const sources = getReportMethodologySources(
    heatPump,
    ev,
    householdLoadPipeline,
  );
  if (methodology !== "dc-full-cycles") return sources;

  const includeBoundary = options?.includeBoundary !== false;
  const includePlanning = options?.includePlanning !== false;
  const household = sources.find((source) => source.id.startsWith("bdew-h25"));
  const omitted = [
    ...(includeBoundary
      ? []
      : [REPORT_SIZING_SOURCE_IDS.cycles, REPORT_SIZING_SOURCE_IDS.definition]),
    ...(includePlanning
      ? []
      : [REPORT_SIZING_SOURCE_IDS.warranty, REPORT_SIZING_SOURCE_IDS.field]),
  ];
  const order = [
    ...(includeBoundary
      ? [REPORT_SIZING_SOURCE_IDS.cycles, REPORT_SIZING_SOURCE_IDS.definition]
      : []),
    ...(includePlanning
      ? [REPORT_SIZING_SOURCE_IDS.warranty, REPORT_SIZING_SOURCE_IDS.field]
      : []),
    REPORT_WPUQ_SOURCE_ID,
    REPORT_PVGIS_SOURCE_ID,
    REPORT_SARAH2_SOURCE_ID,
    household?.id,
    THERMBUILD_SOURCE_ID,
    WPUQ_HEATPUMP_SOURCE_ID,
    PUBLIC_EV_REPORT_SOURCE_ID,
    "wallbox-inspektion-2025",
  ].filter((id): id is string => typeof id === "string");

  const byId = new Map(sources.map((source) => [source.id, source]));
  const ordered: ReportSourceItem[] = [];
  for (const id of omitted) byId.delete(id);
  for (const id of order) {
    const source = byId.get(id);
    if (!source) continue;
    ordered.push(source);
    byId.delete(id);
  }
  for (const source of sources) {
    if (byId.has(source.id)) ordered.push(source);
  }
  return ordered;
}

export function reportSizingSourceNumbers(
  sources: readonly { id: string }[]
): { cycles: number; definition: number; warranty: number; field: number } {
  const numberOf = (id: string) => {
    const index = sources.findIndex((source) => source.id === id);
    if (index < 0) {
      throw new Error(`Missing report source number for ${id}`);
    }
    return index + 1;
  };
  return {
    cycles: numberOf(REPORT_SIZING_SOURCE_IDS.cycles),
    definition: numberOf(REPORT_SIZING_SOURCE_IDS.definition),
    warranty: numberOf(REPORT_SIZING_SOURCE_IDS.warranty),
    field: numberOf(REPORT_SIZING_SOURCE_IDS.field),
  };
}

/**
 * Footer "inkl." lines. Heat-pump wording is omitted unless a heat-pump
 * component was part of the calculation.
 */
export function getReportDurationInclusions(params: {
  heatPump?: ReportHeatPumpCitation;
  ev?: ReportEvCitation;
  cohortSize: number;
  wwCohortSize?: number | null;
}): string[] {
  const items = ["PVGIS-Wetterdaten", "Batteriesimulation"];
  if (params.heatPump != null) {
    items.push(
      usedMeasuredHeatPumpProfile(params.heatPump)
        ? "gemessenes Wärmepumpenprofil"
        : "Wärmepumpenprofil"
    );
  }
  if ((params.ev?.methodologySourceIds?.length ?? 0) > 0) {
    items.push("EV-Heimladeprofil");
  }
  items.push(`Validierung mit ${params.cohortSize} Referenzhaushalten`);
  if (typeof params.wwCohortSize === "number" && params.wwCohortSize > 0) {
    items.push(
      `Validierung mit ${params.wwCohortSize} Wasser/Wasser-Profilen`
    );
  }
  return items;
}
