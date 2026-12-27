"use client";

import Link from "next/link";
import type { ReactNode, RefObject } from "react";

import type { PvSurfaceInput } from "../types/speicher";
import {
  type HouseholdCalculationPayload,
  type SpeicherGrenzPayload,
  type VerifiedResult,
  type WpuqRobustnessPayload,
  type WwRobustnessPayload,
} from "../calculate/actions";
import { deriveSpeicherBusinessMetrics } from "@/lib/deriveSpeicherBusinessMetrics";
import type { SizingMethodology } from "@/lib/speicherRecommendation";
import {
  dcAgeingParagraph,
  dcDayCapacityLabel,
  dcEnergyBasisSentence,
  dcEnergyUnavailableSentence,
  dcHouseholdSpanSentence,
  dcMeasuredProfileSentence,
  dcReportedEnergySentence,
  dcIncompleteSentence,
  dcLargestInvestigatedSentence,
  dcNoneSentence,
  dcOverviewNote,
  dcPlanningFormula,
  dcRemainingCapacitySentence,
  dcRobustnessCapacityNote,
  dcRobustnessEnergyPendingNote,
  dcSimulationNote,
  dcTechnicalLead,
  dcTechnicalReason,
  legacyAgeingParagraph,
  legacyCaveat,
  legacyPlanningFormula,
  legacyTechnicalLead,
  dcReserveAvailabilityNote,
  dcReserveRemainingSentence,
  dcReserveSizingParagraph,
  formatCapacityKwh,
  planningCapacityCaption,
  RESERVE_RESULT_TITLE,
  reserveResultCaption,
  reserveSimulationNote,
  METER_GRID_IMPORT_HELP,
  METER_GRID_IMPORT_HELP_NO_RESERVE,
  METER_GRID_IMPORT_LABEL,
  PV_CHARGE_HELP,
  PV_CHARGE_HELP_WITH_RESERVE,
  RESERVE_GRID_IMPORT_HELP,
  RESERVE_GRID_IMPORT_LABEL,
  technicalBoundaryCaption,
  type ReserveCopyContext,
} from "@/lib/speicherSizingCopy";
import { citationNumbersOf, cite } from "@/lib/reportCitations";
import { robustnessEnergyMatchesCapacity } from "@/lib/robustnessSimHelpers";
import {
  getCitedReportSources,
  getReportDurationInclusions,
  type ReportHeatPumpCitation,
} from "@/lib/reportMethodologySources";
import { CitedText } from "./CitedText";
import {
  DC_ABOVE_RECOMMENDATION_NOTE,
  afterBoundaryEigenverbrauch,
  eigenverbrauchBetweenSizes,
  formatAfterBoundaryEigenverbrauch,
  formatRecommendedCapacityStep,
  formatSimulatedRangeComparison,
} from "@/lib/speicherChartCaption";
import SpeicherChart from "@/components/SpeicherChart";
import {
  ReportQuellenSection,
  WpuqRobustnessSection,
} from "../calculate/WpuqRobustnessSection";
import {
  SMART_METER_HOUSEHOLD_COUNT,
  formatCalculationDurationDe,
} from "@/lib/calculationProgress";
import { EvResultSection } from "../calculate/EvResultSection";
import { RESULT_SECTION_IDS } from "../calculate/resultNav";
import { EV_REPORT_COPY, formatEvKwh } from "@/lib/evReportPresentation";
import {
  formatQuantityDe,
  formatQuantityWithUnit,
} from "@/lib/formatQuantityDe";
import {
  ROBUSTNESS_OVERVIEW_TITLE,
  householdOverviewSentence,
  wwOverviewSentence,
} from "@/lib/robustnessReportCopy";
import { PdfDownloadButton } from "./PdfDownloadButton";
import { SpeicherwertAction } from "./SpeicherwertAction";
import {
  RobustnessPendingPanel,
  type RobustnessPendingProgress,
} from "../calculate/RobustnessPendingPanel";
import { type ReportAccessKind } from "@pv-access/core";
import type { FrozenSpeicherPresentation } from "@/lib/persistCompletedCalculation";
import type { SpeicherwertSourceStatus } from "@/lib/speicherwertSource";
import type { TechnicalDayProfiles } from "@/lib/technicalDayProfiles";
import type { HouseholdLoadPipeline } from "@/lib/householdLoadPipeline";
import { reportConsumptionTotalKwh } from "@/lib/reportConsumptionTotal";
import EnergyDemo from "@/app/home-demo/EnergyDemo";
import { StoredYearDay } from "./StoredYearDay";
import { SpeicherBenefitComparison } from "./SpeicherBenefitComparison";
import { YearEnergyAnalysis } from "./YearEnergyAnalysis";

const PLACEHOLDER = "—";

const HEAT_PUMP_TECHNOLOGY_LABELS = {
  luftwasser: "Luft/Wasser",
  wasserwasser: "Wasser/Wasser",
} as const;

const HEAT_PUMP_DHW_LABELS = {
  space_heat_and_dhw: "Heizung und Warmwasser",
  space_heat_only: "Nur Heizung",
} as const;

const REPORT_SHEET =
  "mx-auto min-w-0 w-full max-w-sheet rounded-sm border border-line bg-surface p-5 sm:p-8 lg:p-10";

const REPORT_SHEET_WORKSPACE =
  "sg-workspace-report min-w-0 w-full bg-surface p-5 sm:p-6 lg:pb-3";

/**
 * Major section boundary inside the sheet: one rule with symmetric space above
 * and below, so every section transition carries the same weight. Section
 * headings therefore need no rule of their own.
 */
const REPORT_SECTION = "mt-8 min-w-0 max-w-full border-t border-line pt-8 lg:mt-10 lg:pt-10";

/** Report-section heading — a document chapter, not a micro label. */
const REPORT_SECTION_HEADING =
  "font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-accent-text";

const WORKSPACE_CHAPTER_RULE =
  "mt-[1.875rem] min-w-0 max-w-full border-t border-line pt-[1.875rem]";

/**
 * Same rhythm as WORKSPACE_CHAPTER_RULE, for the Anlage panel that precedes the
 * first chapter. The chapter after it renders as `first` and carries no top
 * spacing, so this gap never doubles; collapsing the panel removes it too.
 */
const WORKSPACE_CHAPTER_GAP = "mb-[1.875rem]";

const WORKSPACE_CHAPTER_EYEBROW =
  "font-mono text-[11px] font-bold uppercase leading-none tracking-[0.2em] text-accent-text";

const WORKSPACE_CHAPTER_TITLE =
  "font-sans text-[1.5rem] font-bold leading-[1.15] tracking-[-0.01em] text-ink";

function WorkspaceChapter({
  id,
  eyebrow,
  title,
  children,
  first = false,
}: {
  id: string;
  eyebrow: string;
  title?: string;
  children: ReactNode;
  first?: boolean;
}) {
  return (
    <section
      id={id}
      className={`sg-result-anchor min-w-0 max-w-full ${
        first ? "" : WORKSPACE_CHAPTER_RULE
      }`}
    >
      <p className={WORKSPACE_CHAPTER_EYEBROW}>{eyebrow}</p>
      {title ? (
        <h2 className={`mt-2 ${WORKSPACE_CHAPTER_TITLE}`}>{title}</h2>
      ) : null}
      <div className={title ? "mt-[1.125rem]" : "mt-4"}>{children}</div>
    </section>
  );
}

/** Micro label above a value or a form group. */
const REPORT_SECTION_TITLE =
  "font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-secondary";

const BTN_PRIMARY =
  "inline-flex items-center justify-center rounded-sm bg-accent px-6 py-3 font-semibold text-white transition-colors hover:bg-accent-hover";



/**
 * Two side-by-side metric/comparison tracks. Each track is an independent
 * closed table, so the report width carries two columns of metrics instead of
 * one long single-column list.
 */
const REPORT_TWO_TRACKS = "grid gap-x-12 gap-y-8 lg:grid-cols-2";

/** One metric/comparison track: a closed table of label/value rows. */
const REPORT_METRIC_LIST =
  "sg-metric-list divide-y divide-line-soft border-y border-line-soft text-sm";

/** Metric row: label left, value aligned to the right edge of its track. */
const REPORT_METRIC_ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 py-3";

const REPORT_METRIC_LABEL = "min-w-0 leading-snug text-ink-secondary";

const REPORT_METRIC_VALUE =
  "sg-metric-value shrink-0 whitespace-nowrap text-right font-mono text-sm tabular-nums font-medium text-ink";

const REPORT_METRIC_VALUE_ACCENT =
  "sg-metric-value shrink-0 whitespace-nowrap text-right font-mono text-sm tabular-nums font-semibold text-accent-text";

/**
 * Stammdaten datasheet: short label above its value, three columns on desktop,
 * so a small dataset stays horizontally compact instead of vertically long.
 */
const REPORT_DATA_GRID = "grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3";

const REPORT_DATA_ITEM = "border-t border-line-soft pt-3";

const REPORT_DATA_LABEL = "text-xs leading-snug text-ink-muted";

const REPORT_DATA_VALUE = "mt-1 font-mono text-sm font-medium tabular-nums text-ink";

/**
 * Tinted technical band for a nested energy balance inside a section: the total
 * on top, its components below, all within one boundary so the components read
 * as parts of that total rather than as separate metrics.
 */
const REPORT_BAND =
  "mt-8 rounded-sm border border-line-soft bg-surface-muted p-5 lg:p-6";

const REPORT_BAND_GRID =
  "mt-5 grid gap-x-8 gap-y-4 border-t border-line pt-5 sm:grid-cols-2 lg:grid-cols-3";

/** Methodological note — demoted footnote prose. */
const REPORT_NOTE = "text-xs leading-relaxed text-ink-muted";

const SPEICHER_REPORT_HELPER_TEXT =
  "text-xs leading-snug text-ink-muted font-normal normal-case";

function formatKwpDisplay(n: number): string {
  if (!Number.isFinite(n)) return "";
  return parseFloat((Math.round(n * 100) / 100).toFixed(2)).toString();
}

function formatStoredAngle(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value}°`
    : PLACEHOLDER;
}

function formatSavedAtDe(iso: string): string {
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export type SpeicherReportViewMode = "live" | "historical";

export type SpeicherReportViewProps = {
  mode: SpeicherReportViewMode;
  verifiedResult: VerifiedResult | null;
  speicherGrenz: SpeicherGrenzPayload | null;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
  /** Open follow-up cohort. The chapter states that it is not finished. */
  robustnessPending?: boolean;
  /**
   * Live deferred-cohort progress for the Robustheit chapter.
   * Counts must reflect persisted batch completion, not a fake animation.
   */
  robustnessProgress?: RobustnessPendingProgress | null;
  ev: HouseholdCalculationPayload["ev"];
  heatPumpCitation: ReportHeatPumpCitation;
  displayAddress: string | null;
  surfaces: PvSurfaceInput[];
  input: {
    annualConsumptionKwh: number | undefined;
    heatPumpEnabled: boolean | undefined;
    heatPumpConsumptionKwh: number | undefined;
    heatPumpTechnology?: "luftwasser" | "wasserwasser";
    heatPumpDhwService?: "space_heat_only" | "space_heat_and_dhw";
    evEnabled?: boolean;
    backupReserveKwh?: number;
  };
  totalKwPConfigured: number;
  presentationOverride?: FrozenSpeicherPresentation | null;
  /**
   * Stored v1/v2 reports pass the legacy plateau.
   * A live calculation omits this and uses the DC full-cycle rule.
   * An override without a stored energy capacity is also read as legacy.
   */
  sizingMethodology?: SizingMethodology;
  calculationDurationMs?: number | null;
  savedAt?: string | null;
  batteryModelVersion?: string | null;
  pdfCalculationId?: string | null;
  /** Whether SPEICHERWERT can use this saved calculation; a new one is `usable`. */
  speicherwertSource?: SpeicherwertSourceStatus;
  /**
   * Stored when the report was saved. It no longer changes the report:
   * every PDF is free for private and commercial use.
   */
  accessKind?: ReportAccessKind | null;
  /**
   * Live /calculate dims the finished report while inputs change. Applied to
   * the report body only, so the PDF action under the notes stays usable.
   */
  bodyClassName?: string;
  bodyHidden?: boolean;
  mastheadRef?: RefObject<HTMLDivElement | null>;
  variant?: "page" | "workspace";
  /**
   * When set, Grundlage is mounted under this scene instead of as a
   * trailing report chapter. Both /calculate and /result/[id] pass it.
   */
  anlageScene?: ReactNode;
  anlageOpen?: boolean;
  /**
   * Optional two-day slices from the calculation snapshot.
   * Absent or unavailable profiles hide the day diagram.
   */
  dayProfiles?: TechnicalDayProfiles | null;
  /**
   * H25 variant of this report. Missing means the historical undynamized series.
   */
  householdLoadPipeline?: HouseholdLoadPipeline | null;
};

export function SpeicherReportView({
  mode,
  verifiedResult,
  speicherGrenz,
  robustness,
  wasserWasserRobustness,
  robustnessPending = false,
  robustnessProgress = null,
  ev,
  heatPumpCitation,
  displayAddress,
  surfaces,
  input,
  totalKwPConfigured,
  presentationOverride = null,
  sizingMethodology: sizingMethodologyProp,
  calculationDurationMs = null,
  savedAt = null,
  batteryModelVersion = null,
  pdfCalculationId = null,
  speicherwertSource = "usable",
  bodyClassName,
  bodyHidden = false,
  mastheadRef,
  variant = "page",
  anlageScene = null,
  anlageOpen = false,
  dayProfiles = null,
  householdLoadPipeline = null,
}: SpeicherReportViewProps) {
  const sizingMethodology: SizingMethodology =
    sizingMethodologyProp ??
    (presentationOverride &&
    presentationOverride.sizingRule !== "dc-full-cycles-v1" &&
    presentationOverride.sizingRule !== "dc-full-cycles-reserve-additive-v1" &&
    typeof presentationOverride.energyKpiCapacityKwh !== "number"
      ? "legacy-plateau"
      : "dc-full-cycles");
  const dayCapacityLabel =
    sizingMethodology === "dc-full-cycles"
      ? dcDayCapacityLabel()
      : "technische Speichergrenze";
  const metrics = deriveSpeicherBusinessMetrics({
    verifiedResult,
    speicherGrenz,
    annualConsumptionKwh: input.annualConsumptionKwh,
    heatPumpEnabled: input.heatPumpEnabled,
    heatPumpConsumptionKwh: input.heatPumpConsumptionKwh,
    evEnabled: input.evEnabled === true,
    evAverageHomeChargedKwh:
      ev?.referenceStorageSimulated === false
        ? undefined
        : ev?.averageHomeChargedKwh,
    backupReserveKwh: input.backupReserveKwh,
    totalKwPConfigured,
    presentationOverride,
    sizingMethodology,
  });

  const {
    chart,
    recommendedTechnicalSize,
    recommendedPlanningSize,
    physicalKpiLookupSize,
    planningExceedsSimulatedRange,
    sizingStatus,
    reserveTreatment,
    requiredRemainingCapacityKwh,
    remainingOperatingKwh,
    remainingUsableKwh,
    energyKpiAvailable,
    batteryGeladenAvgKwh,
    batteryAnVerbrauchAvgKwh,
    batterieverlusteModellGesamtKwh,
    avgSelfDischargeLossDisplayKwh,
    avgAuxiliaryConsumptionDisplayKwh,
    eigenverbrauchOhneSpeicher,
    eigenverbrauchMitSpeicher,
    autarkieOhneUnroundedPct,
    autarkieMitUnroundedPct,
    autarkieMitPct,
    resolvedBackupReserveKwh,
    pvYieldKwhAnnual,
    specificYieldKwhPerKwp,
    netzbezugMitSpeicherKwhYear,
    reserveMaintenance,
    reserveGridImportKwhYear,
    meterGridImportKwhYear,
    einspeisungRechnerischKwhYear,
    eigenverbrauchsquoteMitSpeicherPct,
  } = metrics;
  const evChargingFiguresMissing = ev?.referenceStorageSimulated === false;
  const modelledLoadKwh =
    evChargingFiguresMissing
      ? null
      : speicherGrenz != null &&
          typeof speicherGrenz.averageLoadKwhAnnual === "number" &&
          Number.isFinite(speicherGrenz.averageLoadKwhAnnual)
        ? speicherGrenz.averageLoadKwhAnnual +
          (speicherGrenz.storageFirstEv ? ev?.averageHomeChargedKwh ?? 0 : 0)
        : null;
  // Missing required inputs are shown as unavailable, never as zero.
  // With an EV the total is the modelled load; without it, the entered inputs.
  const enteredConsumptionTotalKwh = reportConsumptionTotalKwh(input);
  const consumptionTotalLabel = evChargingFiguresMissing
    ? "nicht simuliert"
    : ev != null
      ? modelledLoadKwh != null
        ? `${formatEvKwh(modelledLoadKwh)}/Jahr`
        : PLACEHOLDER
      : enteredConsumptionTotalKwh != null
        ? formatQuantityWithUnit(enteredConsumptionTotalKwh, "kWh/Jahr")
        : PLACEHOLDER;
  const dcCopy = sizingMethodology === "dc-full-cycles";
  const reportSources = getCitedReportSources(
    sizingMethodology,
    heatPumpCitation,
    ev ? { methodologySourceIds: ev.methodologySourceIds } : null,
    householdLoadPipeline,
    {
      includeBoundary:
        recommendedTechnicalSize > 0 || sizingStatus !== "incomplete",
      includePlanning: recommendedTechnicalSize > 0,
    },
  );
  const citationNumbers = citationNumbersOf(reportSources);
  const householdSourceId =
    reportSources.find((source) => source.id.startsWith("bdew-h25"))?.id ??
    "bdew-h25-undynamized";
  const planningStep =
    dcCopy && recommendedTechnicalSize > 0
      ? eigenverbrauchBetweenSizes(
          chart.data,
          recommendedTechnicalSize,
          recommendedPlanningSize,
        )
      : null;

  const hybridChargeBreakdownAvgKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? (speicherGrenz.averageChargeLossPvToBatteryKwh[physicalKpiLookupSize] ??
          0) +
        (speicherGrenz.averageChargeLossChemicalKwh[physicalKpiLookupSize] ?? 0)
      : 0;
  const showBatterieverlusteHybridBreakdown =
    speicherGrenz != null &&
    physicalKpiLookupSize > 0 &&
    batterieverlusteModellGesamtKwh !== null &&
    hybridChargeBreakdownAvgKwh > 1e-3;

  const hasActiveBackupReserve =
    typeof resolvedBackupReserveKwh === "number" &&
    Number.isFinite(resolvedBackupReserveKwh) &&
    resolvedBackupReserveKwh > 0;
  const reserveCopy: ReserveCopyContext = hasActiveBackupReserve
    ? { reserveKwh: resolvedBackupReserveKwh, treatment: reserveTreatment }
    : null;
  // C1 with a reserve: technical limit without reserve, reserve added before
  // the planning division. Stored reports before C1 keep their own copy.
  const additiveReserveKwh =
    dcCopy && hasActiveBackupReserve && reserveTreatment === "reserve-additive"
      ? resolvedBackupReserveKwh
      : 0;

  const formatKwh = (value: number | null | undefined) =>
    typeof value === "number" && Number.isFinite(value)
      ? formatQuantityWithUnit(value, "kWh", 0)
      : PLACEHOLDER;

  const formatKwhPerYear = (value: number | null | undefined, digits = 0) =>
    typeof value === "number" && Number.isFinite(value)
      ? formatQuantityWithUnit(value, "kWh/Jahr", digits)
      : PLACEHOLDER;

  const formatRoundedKwhPerYear = (value: number | null | undefined) =>
    typeof value === "number" && Number.isFinite(value)
      ? formatQuantityWithUnit(Math.round(value), "kWh/Jahr")
      : PLACEHOLDER;

  const formatPct = (value: number | null) =>
    value !== null ? formatQuantityWithUnit(value, "%") : PLACEHOLDER;


  const isWorkspace = variant === "workspace";

  const masthead = (
            <div ref={mastheadRef} className="scroll-mt-20">
              <div className="flex items-center gap-1.5">
                <svg
                  className="h-4 w-4 shrink-0 text-accent-text"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                  aria-hidden
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-accent-text">
                  {mode === "historical"
                    ? "Gespeicherter Bericht"
                    : "Analyse abgeschlossen"}
                </span>
              </div>
              {variant === "page" ? (
                <h1 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
                  Ihre Speicher-Analyse
                </h1>
              ) : null}
              {mode === "historical" ? (
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  Gespeichert am{" "}
                  {savedAt ? formatSavedAtDe(savedAt) : PLACEHOLDER}
                  {batteryModelVersion ? (
                    <>
                      {" "}
                      · Modellversion {batteryModelVersion}
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
  );

  const householdSummary = robustness
    ? dcCopy
      ? dcHouseholdSpanSentence(
          robustness.ranges.technicalSpeichergrenzeKwh.min,
          robustness.ranges.technicalSpeichergrenzeKwh.max,
          robustness.cohortSize,
        )
      : householdOverviewSentence({
          cohortSize: robustness.cohortSize,
          technicalSizeMinKwh: robustness.ranges.technicalSpeichergrenzeKwh.min,
          technicalSizeMaxKwh: robustness.ranges.technicalSpeichergrenzeKwh.max,
        })
    : null;
  const wwSummary =
    wasserWasserRobustness != null
      ? wwOverviewSentence({
          cohortSize: wasserWasserRobustness.cohortSize,
          technicalSizeMinKwh:
            wasserWasserRobustness.aggregates.technicalSpeichergrenzeKwh.min,
          technicalSizeMaxKwh:
            wasserWasserRobustness.aggregates.technicalSpeichergrenzeKwh.max,
        })
      : null;

  const calculationBasisNote = (
    <p className="text-xs leading-relaxed text-ink-muted">
      {dcCopy ? (
        <CitedText
          text={`Berechnungsgrundlage: BDEW H25 ${cite([householdSourceId])}.`}
          numbers={citationNumbers}
        />
      ) : (
        "Berechnungsgrundlage: BDEW H25"
      )}
    </p>
  );

  const recommendationBody = (
    <>
              {recommendedTechnicalSize > 0 ? (
                <div className="sg-result-pair max-w-reading">
                  <div className="sg-result-pair-grid">
                    <div className="sg-result-col">
                      <p className="sg-result-figure">
                        <span className="sg-result-value sg-result-value-technical">
                          {formatQuantityDe(recommendedTechnicalSize)}
                        </span>
                        <span className="sg-result-unit sg-result-unit-technical">
                          kWh
                        </span>
                      </p>
                      <p className="sg-result-title">Technische Speichergrenze</p>
                      <p className="sg-result-caption">
                        {dcCopy ? (
                          <CitedText
                            text={technicalBoundaryCaption(sizingMethodology, reserveCopy)}
                            numbers={citationNumbers}
                          />
                        ) : (
                          technicalBoundaryCaption(sizingMethodology)
                        )}
                      </p>
                    </div>
                    <div className="sg-result-col sg-result-planning">
                      <p className="sg-result-figure">
                        <span className="sg-result-value sg-result-value-planning">
                          {formatQuantityDe(recommendedPlanningSize)}
                        </span>
                        <span className="sg-result-unit sg-result-unit-planning">
                          kWh
                        </span>
                      </p>
                      <p className="sg-result-title">
                        {sizingMethodology === "dc-full-cycles"
                          ? "Empfohlene Anfangskapazität"
                          : "Planerische Anfangskapazität"}
                      </p>
                      <p className="sg-result-caption">
                        {dcCopy ? (
                          <CitedText
                            text={planningCapacityCaption(sizingMethodology, reserveCopy)}
                            numbers={citationNumbers}
                          />
                        ) : (
                          planningCapacityCaption(sizingMethodology)
                        )}
                      </p>
                    </div>
                  </div>

                  {additiveReserveKwh > 0 ? (
                    <div className="mt-4 border-t border-line-soft pt-3">
                      <p className="sg-result-title">
                        {RESERVE_RESULT_TITLE}: {formatCapacityKwh(additiveReserveKwh)}
                      </p>
                      <p className="sg-result-caption">{reserveResultCaption()}</p>
                    </div>
                  ) : null}

                  {dcCopy ? (
                    <p className="mt-4 max-w-reading text-xs leading-relaxed text-ink-muted">
                      {dcSimulationNote()}
                    </p>
                  ) : null}

                  {householdSummary ? (
                    <div className="mt-5 border-t border-line-soft pt-4">
                      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                        {ROBUSTNESS_OVERVIEW_TITLE}
                      </p>
                      <div className="mt-3 space-y-3 text-sm leading-snug text-ink-secondary">
                        <p>
                          <span className="block text-xs font-medium text-ink">
                            Haushaltsprofile
                          </span>
                          <CitedText text={householdSummary} numbers={citationNumbers} />
                        </p>
                        {wwSummary ? (
                          <p>
                            <span className="block text-xs font-medium text-ink">
                              Wasser/Wasser-Wärmepumpenprofile
                            </span>
                            {wwSummary}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="max-w-reading">
                  <p className={REPORT_SECTION_TITLE}>Speicherempfehlung</p>
                  <p className="mt-2 text-lg font-semibold leading-relaxed text-ink">
                    {dcCopy ? (
                      <CitedText
                        text={
                          sizingStatus === "incomplete"
                            ? dcIncompleteSentence()
                            : dcNoneSentence()
                        }
                        numbers={citationNumbers}
                      />
                    ) : (
                      "Unter den aktuellen Annahmen ist kein Batteriespeicher technisch erforderlich."
                    )}
                  </p>
                  {dcCopy ? (
                    <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                      {dcSimulationNote()}
                    </p>
                  ) : null}
                </div>
              )}
    </>
  );

  const comparisonInner = (
    <SpeicherBenefitComparison
      eigenverbrauchOhneKwh={eigenverbrauchOhneSpeicher}
      eigenverbrauchMitKwh={
        speicherGrenz == null ? null : eigenverbrauchMitSpeicher
      }
      autarkieOhneUnroundedPct={autarkieOhneUnroundedPct}
      autarkieMitUnroundedPct={
        speicherGrenz == null ? null : autarkieMitUnroundedPct
      }
    />
  );

  const readyDayProfiles =
    dayProfiles?.status === "ready" ? dayProfiles : null;

  const dayProfileInner = readyDayProfiles ? (
    <div className="sg-result-anchor min-w-0">
      <h2 className={isWorkspace ? WORKSPACE_CHAPTER_TITLE : REPORT_SECTION_TITLE}>
        So arbeitet Ihre PV-Anlage im Tagesverlauf
      </h2>
      <p className="mt-2 max-w-reading text-sm leading-relaxed text-ink-secondary">
        Sehen Sie, wie Ihre PV-Anlage, Ihr Stromverbrauch und Ihr
        Batteriespeicher im 15-Minuten-Takt zusammenwirken.
      </p>
      <p className="mt-3 text-xs leading-relaxed text-ink-muted">
        Dargestellte Speicherkapazität:{" "}
        {formatQuantityDe(readyDayProfiles.technicalCapacityKwh)} kWh
        ({dayCapacityLabel}) · PVGIS-Wetterjahr:{" "}
        {readyDayProfiles.weatherYear} · {readyDayProfiles.note}
      </p>
      <div className="mt-5 min-w-0 border border-line-strong bg-surface">
        <EnergyDemo capacityLabel={dayCapacityLabel} dayProfiles={readyDayProfiles} />
      </div>
    </div>
  ) : null;

  const daySection = pdfCalculationId ? (
    <StoredYearDay
      calculationId={pdfCalculationId}
      capacityLabel={dayCapacityLabel}
      citationNumbers={dcCopy ? citationNumbers : null}
      headingClassName={
        isWorkspace ? WORKSPACE_CHAPTER_TITLE : REPORT_SECTION_TITLE
      }
      fallback={dayProfileInner}
    />
  ) : (
    dayProfileInner
  );

  const yearAnalysis = pdfCalculationId ? (
    <YearEnergyAnalysis
      calculationId={pdfCalculationId}
      note={
        dcCopy && recommendedTechnicalSize > 0 && energyKpiAvailable
          ? "Das Wetterjahr ist das repräsentative Klimajahr bei der empfohlenen Anfangskapazität, kein Batterie-Betriebsjahr."
          : null
      }
      missingMessage={
        dcCopy && !(recommendedTechnicalSize > 0 && energyKpiAvailable)
          ? recommendedTechnicalSize > 0
            ? dcEnergyUnavailableSentence()
            : "Es wurde keine Jahresansicht gespeichert, weil keine untersuchte Kapazität empfohlen wird."
          : null
      }
      headingClassName={
        isWorkspace ? WORKSPACE_CHAPTER_TITLE : REPORT_SECTION_TITLE
      }
    />
  ) : null;

  const foundationInner = speicherGrenz ? (
    <>
                    {/*
                      Stammdaten as a datasheet grid: label above value, so a
                      short dataset reads across the report width instead of
                      running down a long two-column table.
                    */}
                    <dl className={REPORT_DATA_GRID}>
                      <div className={`${REPORT_DATA_ITEM} sm:col-span-2`}>
                        <dt className={REPORT_DATA_LABEL}>Adresse:</dt>
                        <dd
                          className={`${REPORT_DATA_VALUE} break-words whitespace-normal`}
                        >
                          {displayAddress ?? PLACEHOLDER}
                        </dd>
                      </div>

                      <div className={REPORT_DATA_ITEM}>
                        <dt className={REPORT_DATA_LABEL}>PV-Anlage:</dt>
                        <dd className={REPORT_DATA_VALUE}>
                          <span>
                            {Number.isFinite(totalKwPConfigured)
                              ? formatKwpDisplay(totalKwPConfigured)
                              : PLACEHOLDER}{" "}
                            kWp
                          </span>
                          {surfaces.length > 1 && (
                            <span className="text-ink-secondary font-normal">{` auf ${surfaces.length} Dachflächen`}</span>
                          )}
                          {surfaces.length > 1 && (
                            <div className={`mt-2 ${SPEICHER_REPORT_HELPER_TEXT} space-y-1`}>
                              {surfaces.map((s, i) => (
                                <div key={i}>
                                  Dachfläche {i + 1}: {Number.isFinite(s.systemSizeKwP) ? formatKwpDisplay(s.systemSizeKwP) : PLACEHOLDER} kWp,
                                  {" "}{formatStoredAngle(s.tiltDeg)}, {formatStoredAngle(s.azimuthDeg)}
                                </div>
                              ))}
                            </div>
                          )}
                        </dd>
                      </div>

                      {surfaces.length === 1 && (
                        <>
                          <div className={REPORT_DATA_ITEM}>
                            <dt className={REPORT_DATA_LABEL}>Neigung:</dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {formatStoredAngle(surfaces[0]?.tiltDeg)}
                            </dd>
                          </div>

                          <div className={REPORT_DATA_ITEM}>
                            <dt className={REPORT_DATA_LABEL}>
                              Ausrichtung:
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {formatStoredAngle(surfaces[0]?.azimuthDeg)}
                            </dd>
                          </div>
                        </>
                      )}

                      {hasActiveBackupReserve && (
                        <div className={REPORT_DATA_ITEM}>
                          <dt className={REPORT_DATA_LABEL}>
                            Notstromreserve:
                          </dt>
                          <dd className={REPORT_DATA_VALUE}>
                            {formatQuantityWithUnit(resolvedBackupReserveKwh, "kWh")}
                          </dd>
                        </div>
                      )}

                      <div className={REPORT_DATA_ITEM}>
                        <dt className={REPORT_DATA_LABEL}>
                          {ev != null
                            ? `${EV_REPORT_COPY.householdLoad}:`
                            : "Hausverbrauch (ohne Wärmepumpe):"}
                        </dt>
                        <dd className={REPORT_DATA_VALUE}>
                          {typeof input.annualConsumptionKwh === "number"
                            ? formatQuantityWithUnit(
                                input.annualConsumptionKwh,
                                "kWh/Jahr"
                              )
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      {input.heatPumpEnabled === true && (
                        <>
                          <div className={REPORT_DATA_ITEM}>
                            <dt className={REPORT_DATA_LABEL}>
                              {EV_REPORT_COPY.heatPumpLoad}:
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {typeof input.heatPumpConsumptionKwh === "number"
                                ? formatQuantityWithUnit(
                                    input.heatPumpConsumptionKwh,
                                    "kWh/Jahr"
                                  )
                                : PLACEHOLDER}
                            </dd>
                          </div>
                          {(input.heatPumpTechnology === "luftwasser" ||
                            input.heatPumpTechnology === "wasserwasser") && (
                            <div className={REPORT_DATA_ITEM}>
                              <dt className={REPORT_DATA_LABEL}>
                                Typ:
                              </dt>
                              <dd className={REPORT_DATA_VALUE}>
                                {
                                  HEAT_PUMP_TECHNOLOGY_LABELS[
                                    input.heatPumpTechnology
                                  ]
                                }
                              </dd>
                            </div>
                          )}
                          {input.heatPumpDhwService && (
                            <div className={REPORT_DATA_ITEM}>
                              <dt className={REPORT_DATA_LABEL}>
                                Verwendung:
                              </dt>
                              <dd className={REPORT_DATA_VALUE}>
                                {
                                  HEAT_PUMP_DHW_LABELS[
                                    input.heatPumpDhwService
                                  ]
                                }
                              </dd>
                            </div>
                          )}
                        </>
                      )}

                      {ev != null && (
                        <div className={REPORT_DATA_ITEM}>
                          <dt className={REPORT_DATA_LABEL}>
                            {EV_REPORT_COPY.evHomeLoad}:
                          </dt>
                          <dd className={REPORT_DATA_VALUE}>
                            {evChargingFiguresMissing
                              ? "nicht simuliert"
                              : `${formatEvKwh(ev.averageHomeChargedKwh)}/Jahr`}
                          </dd>
                        </div>
                      )}

                      <div className={REPORT_DATA_ITEM}>
                        <dt className={REPORT_DATA_LABEL}>
                          {ev != null
                            ? `${EV_REPORT_COPY.modelledLoadTotal}:`
                            : "Gesamtverbrauch:"}
                        </dt>
                        <dd className={REPORT_DATA_VALUE}>
                          <div>
                            {consumptionTotalLabel}
                          </div>
                          {input.heatPumpEnabled === true && ev == null && (
                            <div className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-1`}>
                              davon Wärmepumpe:{" "}
                              {typeof input.heatPumpConsumptionKwh === "number"
                                ? formatQuantityWithUnit(
                                    input.heatPumpConsumptionKwh,
                                    "kWh"
                                  )
                                : PLACEHOLDER}
                            </div>
                          )}
                        </dd>
                      </div>
                    </dl>

                    {ev != null && <EvResultSection ev={ev} />}
    </>
  ) : null;

  const roofCountLabel =
    surfaces.length === 1
      ? " auf 1 Dachfläche"
      : surfaces.length > 1
        ? ` auf ${surfaces.length} Dachflächen`
        : "";

  const anlageBasis = speicherGrenz ? (
    <div className="min-w-0 space-y-6">
      <div className={REPORT_DATA_ITEM}>
        <p className={REPORT_DATA_LABEL}>Standort</p>
        <p className={`${REPORT_DATA_VALUE} break-words whitespace-normal`}>
          {displayAddress ?? PLACEHOLDER}
        </p>
      </div>

      <div className={REPORT_DATA_ITEM}>
        <p className={REPORT_DATA_LABEL}>PV-Anlage</p>
        <p className={REPORT_DATA_VALUE}>
          <span>
            {Number.isFinite(totalKwPConfigured)
              ? formatKwpDisplay(totalKwPConfigured)
              : PLACEHOLDER}{" "}
            kWp
          </span>
          {roofCountLabel ? (
            <span className="font-normal text-ink-secondary">{roofCountLabel}</span>
          ) : null}
        </p>
        {surfaces.length > 0 ? (
          <div className="mt-3 min-w-0 max-w-full overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[25%]" />
                <col className="w-[25%]" />
                <col className="w-[25%]" />
                <col className="w-[25%]" />
              </colgroup>
              <caption className="sr-only">Dachflächen</caption>
              <thead>
                <tr className="border-b border-line">
                  <th
                    scope="col"
                    className="whitespace-nowrap py-2 pr-3 text-left text-xs font-normal text-ink-muted"
                  >
                    Dachfläche
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap py-2 pr-3 text-left text-xs font-normal text-ink-muted"
                  >
                    Leistung
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap py-2 pr-3 text-left text-xs font-normal text-ink-muted"
                  >
                    Azimut
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap py-2 text-left text-xs font-normal text-ink-muted"
                  >
                    Neigung
                  </th>
                </tr>
              </thead>
              <tbody>
                {surfaces.map((surface, index) => (
                  <tr
                    key={`${surface.azimuthDeg}-${surface.tiltDeg}-${index}`}
                    className="border-b border-line-soft"
                  >
                    <th
                      scope="row"
                      className="whitespace-nowrap py-2 pr-3 text-left font-mono text-sm font-medium tabular-nums text-ink"
                    >
                      {index + 1}
                    </th>
                    <td className="whitespace-nowrap py-2 pr-3 text-left font-mono text-sm tabular-nums text-ink">
                      {Number.isFinite(surface.systemSizeKwP)
                        ? formatKwpDisplay(surface.systemSizeKwP)
                        : PLACEHOLDER}{" "}
                      kWp
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 font-mono text-sm tabular-nums text-ink">
                      {formatStoredAngle(surface.azimuthDeg)}
                    </td>
                    <td className="whitespace-nowrap py-2 font-mono text-sm tabular-nums text-ink">
                      {formatStoredAngle(surface.tiltDeg)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div className={REPORT_DATA_ITEM}>
        <p className={REPORT_DATA_LABEL}>
          {input.heatPumpEnabled === true ? "Verbrauch & Wärmepumpe" : "Verbrauch"}
        </p>
        <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          {hasActiveBackupReserve ? (
            <div>
              <dt className={REPORT_DATA_LABEL}>Notstromreserve</dt>
              <dd className={REPORT_DATA_VALUE}>
                {formatQuantityWithUnit(resolvedBackupReserveKwh, "kWh")}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className={REPORT_DATA_LABEL}>
              {ev != null
                ? EV_REPORT_COPY.householdLoad
                : "Hausverbrauch (ohne Wärmepumpe)"}
            </dt>
            <dd className={REPORT_DATA_VALUE}>
              {typeof input.annualConsumptionKwh === "number"
                ? formatQuantityWithUnit(input.annualConsumptionKwh, "kWh/Jahr")
                : PLACEHOLDER}
            </dd>
          </div>
          {input.heatPumpEnabled === true ? (
            <div>
              <dt className={REPORT_DATA_LABEL}>{EV_REPORT_COPY.heatPumpLoad}</dt>
              <dd className={REPORT_DATA_VALUE}>
                {typeof input.heatPumpConsumptionKwh === "number"
                  ? formatQuantityWithUnit(
                      input.heatPumpConsumptionKwh,
                      "kWh/Jahr"
                    )
                  : PLACEHOLDER}
              </dd>
            </div>
          ) : null}
          {input.heatPumpEnabled === true &&
          (input.heatPumpTechnology === "luftwasser" ||
            input.heatPumpTechnology === "wasserwasser") ? (
            <div>
              <dt className={REPORT_DATA_LABEL}>Typ</dt>
              <dd className={REPORT_DATA_VALUE}>
                {HEAT_PUMP_TECHNOLOGY_LABELS[input.heatPumpTechnology]}
              </dd>
            </div>
          ) : null}
          {input.heatPumpEnabled === true && input.heatPumpDhwService ? (
            <div>
              <dt className={REPORT_DATA_LABEL}>Verwendung</dt>
              <dd className={REPORT_DATA_VALUE}>
                {HEAT_PUMP_DHW_LABELS[input.heatPumpDhwService]}
              </dd>
            </div>
          ) : null}
          {ev != null ? (
            <div>
              <dt className={REPORT_DATA_LABEL}>{EV_REPORT_COPY.evHomeLoad}</dt>
              <dd className={REPORT_DATA_VALUE}>
                {evChargingFiguresMissing
                  ? "nicht simuliert"
                  : `${formatEvKwh(ev.averageHomeChargedKwh)}/Jahr`}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className={REPORT_DATA_LABEL}>
              {ev != null ? EV_REPORT_COPY.modelledLoadTotal : "Gesamtverbrauch"}
            </dt>
            <dd className={REPORT_DATA_VALUE}>
              <div>
                {consumptionTotalLabel}
              </div>
              {input.heatPumpEnabled === true && ev == null ? (
                <div className={`mt-1 block ${SPEICHER_REPORT_HELPER_TEXT}`}>
                  davon Wärmepumpe:{" "}
                  {typeof input.heatPumpConsumptionKwh === "number"
                    ? formatQuantityWithUnit(input.heatPumpConsumptionKwh, "kWh")
                    : PLACEHOLDER}
                </div>
              ) : null}
            </dd>
          </div>
        </dl>
      </div>

      {ev != null ? <EvResultSection ev={ev} /> : null}
    </div>
  ) : null;

  const kennzahlenHelper = (
                      <p className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
                        {dcCopy
                          ? dcReportedEnergySentence(
                              recommendedTechnicalSize,
                              recommendedPlanningSize,
                              energyKpiAvailable,
                              sizingStatus === "incomplete",
                            )
                          : `Alle technischen Kennzahlen beziehen sich auf die technische Speichergrenze von ${recommendedTechnicalSize} kWh und nicht auf die planerische Kaufempfehlung.`}
                      </p>
  );

  const balanceRest = (
    <>
                    {/*
                      Two metric tracks: energy flow on the left, system, grid
                      and autarky on the right. The nested battery-loss balance
                      follows below as its own full-width band.
                    */}
                    <div className={REPORT_TWO_TRACKS}>
                    <dl className={REPORT_METRIC_LIST}>
                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          Jahresertrag PV
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {typeof pvYieldKwhAnnual === "number" &&
                          Number.isFinite(pvYieldKwhAnnual)
                            ? formatKwhPerYear(pvYieldKwhAnnual, 0)
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          Spezifischer Ertrag
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {specificYieldKwhPerKwp !== null
                            ? formatQuantityWithUnit(
                                specificYieldKwhPerKwp,
                                "kWh/kWp",
                                1
                              )
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          Direktverbrauch ohne Speicher
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {formatKwh(
                            verifiedResult?.energy.year.selfConsumptionWithoutStorage
                          )}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          Eigenverbrauch mit Speicher
                        </dt>
                        <dd className={REPORT_METRIC_VALUE_ACCENT}>
                          {formatKwh(eigenverbrauchMitSpeicher)}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          <span className="block leading-snug">
                            PV-Energie zur Batterieladung
                          </span>
                          <span
                            className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                          >
                            {reserveGridImportKwhYear !== null
                              ? PV_CHARGE_HELP_WITH_RESERVE
                              : PV_CHARGE_HELP}
                          </span>
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {typeof batteryGeladenAvgKwh === "number" &&
                          Number.isFinite(batteryGeladenAvgKwh)
                            ? formatRoundedKwhPerYear(batteryGeladenAvgKwh)
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          <span className="block leading-snug">
                            Batterie → Haushalt (AC)
                          </span>
                          <span
                            className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                          >
                            An den Haushalt gelieferte Energie nach den
                            modellierten Entladeverlusten.
                          </span>
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {typeof batteryAnVerbrauchAvgKwh === "number" &&
                          Number.isFinite(batteryAnVerbrauchAvgKwh)
                            ? formatRoundedKwhPerYear(batteryAnVerbrauchAvgKwh)
                            : PLACEHOLDER}
                        </dd>
                      </div>
                    </dl>

                    <dl className={REPORT_METRIC_LIST}>
                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          <span className="block leading-snug">
                            Systemverbrauch Standby
                          </span>
                          <span
                            className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                          >
                            Gesamter Eigenbedarf des Speichersystems; kann durch
                            PV, Batterie oder Netz gedeckt werden. Separat
                            bilanziert; nicht im Haushaltsverbrauch,
                            Eigenverbrauch oder Autarkiegrad enthalten.
                          </span>
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {typeof avgAuxiliaryConsumptionDisplayKwh ===
                            "number" &&
                          Number.isFinite(avgAuxiliaryConsumptionDisplayKwh)
                            ? formatRoundedKwhPerYear(avgAuxiliaryConsumptionDisplayKwh)
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          <span className="block leading-snug">
                            Netzbezug Haushalt mit Speicher
                          </span>
                          <span
                            className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                          >
                            Nur Netzbezug des Haushalts
                            {input.heatPumpEnabled === true
                              ? " einschließlich Wärmepumpe"
                              : ""}
                            ; Netzbezug des Speichersystems ist nicht enthalten.
                          </span>
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {typeof netzbezugMitSpeicherKwhYear === "number" &&
                          Number.isFinite(netzbezugMitSpeicherKwhYear)
                            ? formatKwhPerYear(netzbezugMitSpeicherKwhYear, 0)
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      {reserveGridImportKwhYear !== null ? (
                        <div className={REPORT_METRIC_ROW}>
                          <dt className={REPORT_METRIC_LABEL}>
                            <span className="block leading-snug">
                              {RESERVE_GRID_IMPORT_LABEL}
                            </span>
                            <span
                              className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                            >
                              {RESERVE_GRID_IMPORT_HELP}
                            </span>
                          </dt>
                          <dd className={REPORT_METRIC_VALUE}>
                            {formatKwhPerYear(reserveGridImportKwhYear, 2)}
                          </dd>
                        </div>
                      ) : null}

                      {meterGridImportKwhYear !== null ? (
                        <div className={REPORT_METRIC_ROW}>
                          <dt className={REPORT_METRIC_LABEL}>
                            <span className="block leading-snug">
                              {METER_GRID_IMPORT_LABEL}
                            </span>
                            <span
                              className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                            >
                              {reserveGridImportKwhYear !== null
                                ? METER_GRID_IMPORT_HELP
                                : METER_GRID_IMPORT_HELP_NO_RESERVE}
                            </span>
                          </dt>
                          <dd className={REPORT_METRIC_VALUE}>
                            {formatKwhPerYear(meterGridImportKwhYear, 0)}
                          </dd>
                        </div>
                      ) : null}

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          <span className="block leading-snug">
                            Modellierte Netzeinspeisung
                          </span>
                          <span className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}>
                            Verbleibender PV-Überschuss am AC-Bus nach
                            Haushaltsverbrauch, Systemverbrauch und
                            Batterieladung. Keine Abbildung von EEG-Abrechnung
                            oder realem Zählerverhalten.
                          </span>
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {typeof einspeisungRechnerischKwhYear === "number" &&
                          Number.isFinite(einspeisungRechnerischKwhYear)
                            ? formatKwhPerYear(einspeisungRechnerischKwhYear, 0)
                            : PLACEHOLDER}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          Autarkiegrad mit Speicher
                        </dt>
                        <dd className={REPORT_METRIC_VALUE_ACCENT}>
                          {formatPct(autarkieMitPct)}
                        </dd>
                      </div>

                      <div className={REPORT_METRIC_ROW}>
                        <dt className={REPORT_METRIC_LABEL}>
                          Eigenverbrauchsquote
                        </dt>
                        <dd className={REPORT_METRIC_VALUE}>
                          {formatPct(eigenverbrauchsquoteMitSpeicherPct)}
                        </dd>
                      </div>
                    </dl>
                    </div>

                    {/*
                      Battery losses are a nested energy balance, not a single
                      metric: the total sits on top of the band and its
                      components fill a mini-grid inside the same boundary, so
                      they read as parts of that total.
                    */}
                    {speicherGrenz && showBatterieverlusteHybridBreakdown ? (
                      <div className={REPORT_BAND}>
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6">
                          <div>
                            <span className="block text-sm font-semibold leading-snug text-ink">
                              Batterieverluste gesamt
                            </span>
                            <span
                              className={`mt-1 block max-w-reading ${SPEICHER_REPORT_HELPER_TEXT}`}
                            >
                              Summe aus Lade-, Entladeverlusten und
                              Selbstentladung (Mehrjahresmittel). Einzelne
                              gerundete Komponenten können vom gerundeten
                              Gesamtwert um 1&nbsp;kWh abweichen.
                            </span>
                          </div>
                          <div className="sg-loss-total shrink-0 text-right font-mono text-lg font-semibold tabular-nums text-ink">
                            {formatRoundedKwhPerYear(batterieverlusteModellGesamtKwh)}
                          </div>
                        </div>

                        <dl className={REPORT_BAND_GRID}>
                          <div>
                            <dt className={REPORT_DATA_LABEL}>
                              PV → Speicher
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {formatRoundedKwhPerYear(
                                speicherGrenz.averageChargeLossPvToBatteryKwh[
                                  physicalKpiLookupSize
                                ] ?? 0
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt className={REPORT_DATA_LABEL}>
                              Zellverluste beim Laden
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {formatRoundedKwhPerYear(
                                speicherGrenz.averageChargeLossChemicalKwh[
                                  physicalKpiLookupSize
                                ] ?? 0
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt className={REPORT_DATA_LABEL}>
                              Zellverluste beim Entladen
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {formatRoundedKwhPerYear(
                                speicherGrenz.averageDischargeLossChemicalKwh[
                                  physicalKpiLookupSize
                                ] ?? 0
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt className={REPORT_DATA_LABEL}>
                              Speicher → AC-Bus
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {formatRoundedKwhPerYear(
                                speicherGrenz
                                  .averageDischargeLossBatteryToAcKwh[
                                  physicalKpiLookupSize
                                ] ?? 0
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt className={REPORT_DATA_LABEL}>
                              Selbstentladung
                            </dt>
                            <dd className={REPORT_DATA_VALUE}>
                              {typeof avgSelfDischargeLossDisplayKwh ===
                                "number" &&
                              Number.isFinite(avgSelfDischargeLossDisplayKwh)
                                ? formatRoundedKwhPerYear(
                                    avgSelfDischargeLossDisplayKwh
                                  )
                                : PLACEHOLDER}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    ) : (
                      <div className="mt-8 border-t border-line-soft pt-4">
                        <div className={REPORT_METRIC_ROW}>
                          <div className={REPORT_METRIC_LABEL}>
                            <span className="block leading-snug">
                              Batterieverluste
                            </span>
                            <span
                              className={`block ${SPEICHER_REPORT_HELPER_TEXT} mt-0.5`}
                            >
                              Für dieses Ergebnis liegt keine aufgeschlüsselte
                              Verlustbilanz vor.
                            </span>
                          </div>
                          <div className={REPORT_METRIC_VALUE}>
                            {PLACEHOLDER}
                          </div>
                        </div>
                      </div>
                    )}
    </>
  );

  const afterBoundaryGain = afterBoundaryEigenverbrauch(
    chart.data,
    recommendedTechnicalSize,
  );
  const afterBoundaryText = afterBoundaryGain
    ? formatAfterBoundaryEigenverbrauch(afterBoundaryGain)
    : null;
  const dcFormula = dcPlanningFormula(
    recommendedTechnicalSize,
    recommendedPlanningSize,
    additiveReserveKwh,
  );
  const largestInvestigated =
    dcCopy &&
    sizingStatus === "selected" &&
    recommendedTechnicalSize > 0 &&
    speicherGrenz !== null &&
    recommendedTechnicalSize === Math.max(...speicherGrenz.batterySizes, 0);
  const chartInner = (
    <>
                  <SpeicherChart
                    data={chart.data}
                    recommendedTechnicalSize={recommendedTechnicalSize}
                    recommendedPlanningSize={
                      dcCopy ? recommendedPlanningSize : null
                    }
                  />

                  {recommendedTechnicalSize > 0 ? (
                    <div className="mt-4 max-w-reading space-y-4 text-sm leading-relaxed text-ink-secondary">
                      {dcCopy && planningStep ? (
                        <p className="text-ink">
                          {formatRecommendedCapacityStep(planningStep)}
                        </p>
                      ) : null}
                      {dcCopy ? (
                        <p className="text-xs leading-relaxed text-ink-muted">
                          {DC_ABOVE_RECOMMENDATION_NOTE}
                        </p>
                      ) : null}
                      {afterBoundaryGain ? (
                        <p className={dcCopy ? "text-xs leading-relaxed text-ink-muted" : "text-ink"}>
                          {dcCopy
                            ? formatSimulatedRangeComparison(afterBoundaryGain)
                            : afterBoundaryText}
                        </p>
                      ) : null}
                      <p className="text-ink">
                        {dcCopy ? (
                          <CitedText
                            text={dcTechnicalLead(recommendedTechnicalSize)}
                            numbers={citationNumbers}
                          />
                        ) : (
                          legacyTechnicalLead(recommendedTechnicalSize)
                        )}
                      </p>
                      {dcCopy ? (
                        <p>
                          <CitedText
                            text={dcTechnicalReason()}
                            numbers={citationNumbers}
                          />
                        </p>
                      ) : null}
                      {largestInvestigated ? (
                        <p>{dcLargestInvestigatedSentence(recommendedTechnicalSize)}</p>
                      ) : null}
                      <p>
                        {dcCopy ? (
                          <CitedText
                            text={dcAgeingParagraph()}
                            numbers={citationNumbers}
                          />
                        ) : (
                          legacyAgeingParagraph()
                        )}
                      </p>
                      {additiveReserveKwh > 0 &&
                      requiredRemainingCapacityKwh !== null ? (
                        <p>
                          {dcReserveSizingParagraph(
                            recommendedTechnicalSize,
                            additiveReserveKwh,
                            requiredRemainingCapacityKwh,
                          )}
                        </p>
                      ) : null}
                      <p className="rounded-sm border border-line-soft bg-surface-muted px-4 py-3 font-mono font-medium tabular-nums text-ink">
                        {dcCopy
                          ? `Empfohlene Anfangskapazität = ${dcFormula.expression}`
                          : legacyPlanningFormula(
                              recommendedTechnicalSize,
                              recommendedPlanningSize,
                            )}
                        {dcCopy ? (
                          <>
                            <br />
                            {dcFormula.rounding}
                          </>
                        ) : null}
                      </p>
                      {dcCopy && remainingUsableKwh !== null ? (
                        <p>
                          {additiveReserveKwh > 0 && remainingOperatingKwh !== null
                            ? dcReserveRemainingSentence({
                                planningKwh: recommendedPlanningSize,
                                remainingKwh: remainingUsableKwh,
                                reserveKwh: additiveReserveKwh,
                                operatingKwh: remainingOperatingKwh,
                                technicalKwh: recommendedTechnicalSize,
                              })
                            : dcRemainingCapacitySentence(
                                recommendedPlanningSize,
                                remainingUsableKwh,
                              )}
                        </p>
                      ) : null}
                      <p className="text-xs italic leading-relaxed text-ink-muted">
                        {dcCopy
                          ? energyKpiAvailable
                            ? dcEnergyBasisSentence(
                                recommendedPlanningSize,
                                recommendedTechnicalSize,
                                hasActiveBackupReserve ? resolvedBackupReserveKwh : 0,
                              )
                            : dcEnergyUnavailableSentence()
                          : legacyCaveat(recommendedTechnicalSize)}
                      </p>
                      {planningExceedsSimulatedRange && (
                        <p className="rounded-sm border border-warning/40 bg-warning-soft px-4 py-3 text-sm leading-relaxed text-warning">
                          {dcCopy
                            ? dcEnergyUnavailableSentence()
                            : "Die planerische Anfangskapazität liegt außerhalb des simulierten Speicherbereichs von 5–30 kWh."}
                        </p>
                      )}
                      {hasActiveBackupReserve && (
                        <>
                          <p className="text-xs leading-relaxed text-ink-muted">
                            {reserveSimulationNote(
                              resolvedBackupReserveKwh,
                              reserveCopy?.treatment ?? "reserve-in-sweep",
                              reserveMaintenance,
                            )}
                          </p>
                          {dcCopy ? (
                            <p className="text-xs leading-relaxed text-ink-muted">
                              {dcReserveAvailabilityNote(reserveMaintenance)}
                            </p>
                          ) : null}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 max-w-reading text-sm leading-relaxed text-ink-secondary">
                      {dcCopy ? (
                        <CitedText
                          text={
                            sizingStatus === "incomplete"
                              ? dcIncompleteSentence()
                              : dcNoneSentence()
                          }
                          numbers={citationNumbers}
                        />
                      ) : (
                        "Der zusätzliche Eigenverbrauch nimmt mit wachsender Speichergröße deutlich ab. Ab einem bestimmten Punkt bringt mehr Speicher nur noch geringen Mehrwert."
                      )}
                    </div>
                  )}
    </>
  );

  const overviewClosing = (
    <div className="mt-6 max-w-reading space-y-2">
      {recommendedTechnicalSize > 0 ? (
        <p className="text-sm leading-relaxed text-ink-secondary">
          {dcCopy
            ? energyKpiAvailable
              ? dcOverviewNote(
                  recommendedPlanningSize,
                  hasActiveBackupReserve ? resolvedBackupReserveKwh : 0,
                )
              : dcEnergyUnavailableSentence()
            : `Eigenverbrauch und Autarkie beziehen sich auf die technische Speichergrenze${
                hasActiveBackupReserve
                  ? ` und berücksichtigen eine Notstromreserve von ${formatQuantityWithUnit(resolvedBackupReserveKwh, "kWh")}`
                  : ""
              }.`}
          {dcCopy && hasActiveBackupReserve && !energyKpiAvailable
            ? ` Die Notstromreserve von ${formatQuantityWithUnit(resolvedBackupReserveKwh, "kWh")} bleibt in der Simulation berücksichtigt.`
            : null}
        </p>
      ) : null}
      {calculationBasisNote}
    </div>
  );

  const profileEnergyAtPlanning =
    robustness != null &&
    robustnessEnergyMatchesCapacity(
      robustness.energyCapacityKwh,
      recommendedPlanningSize,
    );
  const wwEnergyAtPlanning =
    wasserWasserRobustness != null &&
    robustnessEnergyMatchesCapacity(
      wasserWasserRobustness.energyCapacityKwh,
      recommendedPlanningSize,
    );
  const robustnessBlock = robustness ? (
              <WpuqRobustnessSection
                robustness={robustness}
                wasserWasserRobustness={wasserWasserRobustness}
                measuredProfileCitation={
                  dcCopy ? dcMeasuredProfileSentence(robustness.cohortSize) : null
                }
                citationNumbers={dcCopy ? citationNumbers : null}
                capacityNote={
                  dcCopy && recommendedPlanningSize > 0
                    ? profileEnergyAtPlanning
                      ? dcRobustnessCapacityNote(recommendedPlanningSize)
                      : dcRobustnessEnergyPendingNote(recommendedPlanningSize)
                    : null
                }
                profileEnergyAvailable={!dcCopy || profileEnergyAtPlanning}
                wwEnergyAvailable={!dcCopy || wwEnergyAtPlanning}
                bdew={{
                  technicalSpeichergrenzeKwh: recommendedTechnicalSize,
                  eigenverbrauchsquotePct: eigenverbrauchsquoteMitSpeicherPct,
                  autarkiePct: autarkieMitPct,
                }}
              />
            ) : robustnessPending ? (
              robustnessProgress ? (
                <RobustnessPendingPanel progress={robustnessProgress} />
              ) : (
                <RobustnessPendingPanel
                  progress={{
                    householdCompleted: 0,
                    householdTotal: SMART_METER_HOUSEHOLD_COUNT,
                    wwCompleted: 0,
                    wwTotal: 0,
                    running: false,
                    failed: false,
                  }}
                />
              )
            ) : null;

  const assessmentBody = (
    <>
              {recommendedTechnicalSize > 0 ? (
                <div className="max-w-reading space-y-2.5">
                  <p className={REPORT_NOTE}>
                    {dcCopy ? (
                      <CitedText
                        text={dcTechnicalReason()}
                        numbers={citationNumbers}
                      />
                    ) : (
                      "Die technische Speichergrenze wird ausschließlich anhand der physikalischen Simulation berechnet."
                    )}
                  </p>
                  <p className={REPORT_NOTE}>
                    {dcCopy ? (
                      <CitedText
                        text={dcAgeingParagraph()}
                        numbers={citationNumbers}
                      />
                    ) : (
                      "Die planerische Kaufempfehlung berücksichtigt zusätzlich eine einheitliche Alterungsreserve. Sie ist keine Prognose der tatsächlichen Batteriealterung und keine Herstellergarantie."
                    )}
                  </p>
                  {additiveReserveKwh > 0 &&
                  requiredRemainingCapacityKwh !== null ? (
                    <p className={REPORT_NOTE}>
                      {dcReserveSizingParagraph(
                        recommendedTechnicalSize,
                        additiveReserveKwh,
                        requiredRemainingCapacityKwh,
                      )}{" "}
                      {dcReserveAvailabilityNote()}
                    </p>
                  ) : null}
                  <p className={REPORT_NOTE}>
                    {dcCopy
                      ? `Die Berechnung basiert auf einer Simulation in 15-Minuten-Schritten (${formatQuantityDe(35040)} Zeitschritte pro Jahr). Die 15 Wetterjahre sind ein Klimamittel und kein zehnjähriger Alterungsverlauf.`
                      : `Die Berechnung basiert auf einer Simulation in 15-Minuten-Schritten (${formatQuantityDe(35040)} Zeitschritte pro Jahr). Die 75-%-Planungsannahme beeinflusst die Simulation nicht, sondern ausschließlich die planerische Kaufempfehlung.`}
                  </p>
                </div>
              ) : (
                <p className="max-w-reading text-sm leading-relaxed text-ink">
                  {dcCopy ? (
                    <CitedText
                      text={
                        sizingStatus === "incomplete"
                          ? dcIncompleteSentence()
                          : dcNoneSentence()
                      }
                      numbers={citationNumbers}
                    />
                  ) : (
                    "Unter den aktuellen Annahmen ist kein Batteriespeicher technisch erforderlich. Die Simulation zeigt, dass ein zusätzlicher Speicher den Eigenverbrauch unter diesen Bedingungen kaum erhöht."
                  )}
                </p>
              )}
    </>
  );

  const quellen = (
            <ReportQuellenSection
              sources={reportSources}
              cited={dcCopy}
              heatPump={heatPumpCitation}
              householdLoadPipeline={householdLoadPipeline}
              ev={
                ev
                  ? {
                      methodologySourceIds: ev.methodologySourceIds,
                    }
                  : null
              }
            />
  );

  const workspaceQuellen = (
    <WorkspaceChapter
      id={RESULT_SECTION_IDS.sources}
      eyebrow="Quellen"
      title="Quellen & wissenschaftliche Grundlagen"
    >
      <ReportQuellenSection
        hideHeading
        framed={false}
        sources={reportSources}
        cited={dcCopy}
        heatPump={heatPumpCitation}
        householdLoadPipeline={householdLoadPipeline}
        ev={
          ev
            ? {
                methodologySourceIds: ev.methodologySourceIds,
              }
            : null
        }
      />
    </WorkspaceChapter>
  );

  const disclaimer = (
    <>
            {/* Disclaimer — closing footnote of the report, not a section */}
            <div className="mt-8 border-t border-line-soft pt-6 lg:mt-10">
              <p className="max-w-reading text-xs leading-relaxed text-ink-muted">
                <strong className="font-semibold text-ink-secondary">
                  Hinweis:
                </strong>{" "}
                Dies ist eine vereinfachte Ersteinschätzung auf Basis Ihrer
                Angaben. Die tatsächliche Wirtschaftlichkeit hängt von vielen
                weiteren Faktoren ab (Lastprofil, Stromtarif, Fördermittel,
                etc.). Für eine detaillierte Analyse empfehlen wir eine
                individuelle Beratung.
              </p>
              {calculationDurationMs !== null ? (
                <div className="mt-6 max-w-reading text-xs leading-relaxed text-ink-muted">
                  <p className="font-medium text-ink-secondary">
                    Berechnungsdauer
                  </p>
                  <p className="mt-0.5 tabular-nums">
                    {formatCalculationDurationDe(calculationDurationMs)}{" "}
                    Sekunden
                  </p>
                  <p className="mt-2">inkl.</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {getReportDurationInclusions({
                      heatPump: heatPumpCitation,
                      ev: ev
                        ? {
                            methodologySourceIds: ev.methodologySourceIds,
                          }
                        : null,
                      cohortSize:
                        robustness?.cohortSize ?? SMART_METER_HOUSEHOLD_COUNT,
                      wwCohortSize: wasserWasserRobustness?.cohortSize ?? null,
                    }).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
    </>
  );

  const showAnlage = isWorkspace && anlageScene != null;

  const anlagePanel = showAnlage ? (
    <div
      id="anlage-eingaben"
      className={`${WORKSPACE_CHAPTER_GAP} ${
        anlageOpen ? "sg-anlage" : "sg-anlage sg-anlage-collapsed"
      }`}
    >
      <p className="mb-3 text-xs leading-relaxed text-ink-muted">
        Schematische Darstellung der gewählten Komponenten – nicht die Geometrie
        Ihres Gebäudes.
      </p>
      {anlageScene}
      {anlageBasis ? (
        <section className="sg-anlage-basis mt-5 border-t border-line pt-6">
          <p className={WORKSPACE_CHAPTER_EYEBROW}>Grundlage</p>
          <h2 className={`mt-1.5 ${WORKSPACE_CHAPTER_TITLE}`}>
            Grundlage der Berechnung
          </h2>
          <div className="mt-6">{anlageBasis}</div>
        </section>
      ) : null}
    </div>
  ) : null;

  const chapters = isWorkspace ? (
    <>
      {anlagePanel}
      <WorkspaceChapter
        id={RESULT_SECTION_IDS.overview}
        eyebrow="Überblick"
        first
      >
        {recommendationBody}
        {daySection ? <div className="mt-8">{daySection}</div> : null}
        {yearAnalysis ? <div className="mt-8">{yearAnalysis}</div> : null}
        <div className="mt-8">{comparisonInner}</div>
        {overviewClosing}
      </WorkspaceChapter>
      {speicherGrenz ? (
        <WorkspaceChapter
          id={RESULT_SECTION_IDS.storageSize}
          eyebrow="Speichergröße"
          title="Eigenverbrauch vs Speichergröße"
        >
          {chartInner}
        </WorkspaceChapter>
      ) : (
        <section
          id={RESULT_SECTION_IDS.storageSize}
          className="sg-result-anchor"
        />
      )}
      <WorkspaceChapter id={RESULT_SECTION_IDS.profiles} eyebrow="Robustheit">
        {robustnessBlock}
      </WorkspaceChapter>
      {speicherGrenz ? (
        <WorkspaceChapter
          id={RESULT_SECTION_IDS.balance}
          eyebrow="Bilanz"
          title="Technische Kennzahlen"
        >
          <div className="mb-6">{kennzahlenHelper}</div>
          {balanceRest}
        </WorkspaceChapter>
      ) : (
        <section
          id={RESULT_SECTION_IDS.balance}
          className="sg-result-anchor"
        />
      )}
      {showAnlage ? null : speicherGrenz ? (
        <WorkspaceChapter
          id={RESULT_SECTION_IDS.foundation}
          eyebrow="Grundlage"
          title="Grundlage der Berechnung"
        >
          {foundationInner}
        </WorkspaceChapter>
      ) : (
        <section
          id={RESULT_SECTION_IDS.foundation}
          className="sg-result-anchor"
        />
      )}
      {workspaceQuellen}
      {disclaimer}
    </>
  ) : (
    <>
      {masthead}
      <section className={REPORT_SECTION}>
        <h2 className={`mb-6 ${REPORT_SECTION_HEADING}`}>
          02 / Ergebnis
        </h2>
        {recommendationBody}
      </section>
      {daySection ? (
        <section className={REPORT_SECTION}>{daySection}</section>
      ) : null}
      {yearAnalysis ? (
        <section className={REPORT_SECTION}>{yearAnalysis}</section>
      ) : null}
      <section className={REPORT_SECTION}>{comparisonInner}</section>
      {overviewClosing}
      {speicherGrenz ? (
        <>
          <section className={REPORT_SECTION}>
            <h2 className={`mb-6 ${REPORT_SECTION_HEADING}`}>
              03 / Ihre Eingabedaten
            </h2>
            {foundationInner}
          </section>
          <section className={REPORT_SECTION}>
            <div className="mb-6">
              <h2 className={REPORT_SECTION_HEADING}>
                04 / Technische Kennzahlen
              </h2>
              {kennzahlenHelper}
            </div>
            {balanceRest}
          </section>
          <section className={REPORT_SECTION}>
            <h2 className={`mb-6 ${REPORT_SECTION_HEADING}`}>
              05 / Eigenverbrauch vs Speichergröße
            </h2>
            {chartInner}
          </section>
        </>
      ) : null}
      {robustnessBlock}
      <section className={REPORT_SECTION}>
        <h2 className={`mb-6 ${REPORT_SECTION_HEADING}`}>
          06 / Unsere Einschätzung
        </h2>
        {assessmentBody}
      </section>
      {quellen}
      {disclaimer}
    </>
  );

  return (
        <div className={variant === "workspace" ? "min-w-0 w-full" : "mx-auto min-w-0 w-full max-w-frame px-4 sm:px-6 lg:px-8"}>
          <div className={variant === "workspace" ? REPORT_SHEET_WORKSPACE : REPORT_SHEET}>
            <div className={bodyClassName} aria-hidden={bodyHidden || undefined}>
              {chapters}
            </div>
            {/* Primary action first; the optional SPEICHERWERT handoff follows, set apart. */}
            <div className="mt-8 flex min-w-0 flex-col gap-2">
              <PdfDownloadButton
                calculationId={pdfCalculationId}
                blocked={robustnessPending}
              />
              <p className="min-w-0 text-xs leading-relaxed text-ink-muted">
                Kostenloser Bericht. Auch für die gewerbliche Nutzung.
              </p>
            </div>
            {/* Edited inputs: the saved calculation no longer matches them, so no handoff. */}
            {bodyHidden ? null : (
              <SpeicherwertAction
                calculationId={pdfCalculationId}
                sourceStatus={speicherwertSource}
                robustnessPending={robustnessPending}
              />
            )}
          </div>
          {mode === "historical" ? (
            <div className="mx-auto mt-8 flex min-w-0 w-full max-w-sheet flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
              <Link href="/calculate" className={BTN_PRIMARY}>
                Neue Berechnung
              </Link>
            </div>
          ) : null}
        </div>
  );
}
