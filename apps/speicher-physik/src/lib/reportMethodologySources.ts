import { getMethodologySourceById } from "@pv-methodology/registry";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID,
  readHouseholdLoadPipeline,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";

export type ReportSourceItem = {
  id: string;
  title: string;
  organization: string | null;
  url: string | null;
  linkLabel: string | null;
  detail: string | null;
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

type ReportSourceId =
  | (typeof BASE_REPORT_SOURCE_IDS)[number]
  | typeof THERMBUILD_SOURCE_ID
  | typeof WPUQ_HEATPUMP_SOURCE_ID
  | typeof UNDYNAMIZED_H25_SOURCE_ID
  | typeof DYNAMIZED_H25_SOURCE_ID;

const REPORT_LINK_LABEL: Record<ReportSourceId, string> = {
  "pvgis-jrc": "PVGIS (EU JRC)",
  "pvgis-sarah2": "SARAH2 Strahlungsdaten",
  "wpuq-scientific-data": "WPuQ Scientific Data",
  "thermbuild-fordatis-486": "ThermBuild (Fordatis)",
  "wpuq-wasserwasser-heatpump": "WPuQ Wasser/Wasser-Wärmepumpe",
  "bdew-h25-undynamized": "BDEW Standardlastprofile Strom",
  "bdew-h25-dynamized-v1": "BDEW Standardlastprofile Strom",
};

const REPORT_TITLE: Partial<Record<ReportSourceId, string>> = {
  "thermbuild-fordatis-486": "ThermBuild Wärmepumpen-Messdaten",
};

const REPORT_ORGANIZATION: Partial<Record<ReportSourceId, string>> = {
  "thermbuild-fordatis-486": "Fraunhofer / ThermBuild",
};

const REPORT_DETAIL: Partial<Record<ReportSourceId, string>> = {
  "wpuq-scientific-data":
    "27 vollständig gemessene deutsche Einfamilienhaushalte (NO_PV, 2019).",
  "bdew-h25-undynamized":
    "H25 ohne saisonale Dynamisierung. Berichte ohne Kennung bleiben bei dieser Variante.",
  "bdew-h25-dynamized-v1":
    "H25 mit saisonaler Dynamisierung nach der BDEW-Anwendungshilfe vom 17.03.2025. Die Jahressumme bleibt der eingegebene Verbrauch.",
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
  };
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
  return sources;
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
