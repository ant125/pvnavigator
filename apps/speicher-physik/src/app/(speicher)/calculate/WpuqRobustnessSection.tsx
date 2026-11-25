"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  sizeFrequency,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import type { WwRobustnessPayload } from "@/lib/wpuqWwRobustnessStats";
import { formatQuantityDe } from "@/lib/formatQuantityDe";
import {
  HOUSEHOLD_ROBUSTNESS_QUESTION,
  WW_HEAT_PUMP_DIFFER_EXPLANATION,
  WW_ROBUSTNESS_QUESTION,
  anonymizedProfileLabel,
  formatOptionalReportKwh,
  formatOptionalReportPct,
  formatReportKwh,
  formatReportPct,
  formatReportRangeKwh,
  formatReportRangePct,
  householdRobustnessExplanation,
  robustnessKpiFollow,
  robustnessStabilityNote,
  shouldShowWwRobustnessSection,
  technicalSizeRangeLead,
  wwRobustnessExplanation,
} from "@/lib/robustnessReportCopy";
import {
  dcTechnicalLimitLead,
  formatDcTechnicalLimit,
  formatDcTechnicalRange,
} from "@/lib/speicherSizingCopy";
import { CitedText } from "../components/CitedText";
import { reportSourceAnchor } from "@/lib/reportCitations";
import {
  getReportMethodologySources,
  REPORT_SOURCE_GROUP_LABEL,
  type ReportEvCitation,
  type ReportHeatPumpCitation,
  type ReportSourceItem,
} from "@/lib/reportMethodologySources";
import type { HouseholdLoadPipeline } from "@/lib/householdLoadPipeline";

type BdewReportValues = {
  technicalSpeichergrenzeKwh: number | null;
  eigenverbrauchsquotePct: number | null;
  autarkiePct: number | null;
};

type WpuqRobustnessSectionProps = {
  robustness: WpuqRobustnessPayload;
  wasserWasserRobustness?: WwRobustnessPayload | null;
  bdew: BdewReportValues;
  measuredProfileCitation?: string | null;
  citationNumbers?: Readonly<Record<string, number>> | null;
  capacityNote?: string | null;
  /** False hides profile energy that was not simulated at the recommended capacity. */
  profileEnergyAvailable?: boolean;
  wwEnergyAvailable?: boolean;
};

/** Local scroller for tables that are intentionally wider than a phone. */
const TABLE_SCROLL = "sg-table-scroll min-w-0 max-w-full overflow-x-auto";

type CompareRow = {
  label: string;
  primary: string;
  range: string;
};

function RobustnessCompareTable({
  caption,
  primaryLabel,
  rangeLabel,
  rows,
}: {
  caption: string;
  primaryLabel: string;
  rangeLabel: string;
  rows: readonly CompareRow[];
}) {
  return (
    <div className={`mt-6 ${TABLE_SCROLL}`}>
      <table className="w-full min-w-[28rem] border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            <th
              scope="col"
              className="bg-surface-muted px-3 py-2.5 text-left text-xs font-semibold tracking-wide text-ink"
            >
              Kennwert
            </th>
            <th
              scope="col"
              className="bg-surface-muted px-3 py-2.5 text-left text-xs font-semibold tracking-wide text-ink"
            >
              {primaryLabel}
            </th>
            <th
              scope="col"
              className="bg-surface-muted px-3 py-2.5 text-left text-xs font-semibold tracking-wide text-ink-secondary"
            >
              {rangeLabel}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-line-soft">
              <th
                scope="row"
                className="px-3 py-2.5 text-left font-medium text-ink"
              >
                {row.label}
              </th>
              <td className="px-3 py-2.5 text-base font-semibold tabular-nums text-ink">
                {row.primary}
              </td>
              <td className="px-3 py-2.5 tabular-nums text-ink-secondary">
                {row.range}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function countNoun(count: number, singular: string, plural: string): string {
  return `${formatQuantityDe(count)} ${count === 1 ? singular : plural}`;
}

function SizeDistribution({
  rows,
  singular,
  plural,
  labelUnmetZero = false,
}: {
  rows: readonly { sizeKwh: number; count: number }[];
  singular: string;
  plural: string;
  labelUnmetZero?: boolean;
}) {
  const ordered = [...rows].sort((a, b) => a.sizeKwh - b.sizeKwh);
  const max = Math.max(1, ...ordered.map((row) => row.count));

  return (
    <ul className="min-w-0 space-y-3">
      {ordered.map((row) => {
        const width = Math.max(8, Math.round((row.count / max) * 100));
        return (
          <li key={row.sizeKwh} className="min-w-0">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="tabular-nums text-ink">
                {labelUnmetZero
                  ? formatDcTechnicalLimit(row.sizeKwh)
                  : `${formatQuantityDe(row.sizeKwh)} kWh`}
              </span>
              <span className="shrink-0 tabular-nums text-ink-secondary">
                {countNoun(row.count, singular, plural)}
              </span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-sm bg-surface-muted"
              aria-hidden
            >
              <div
                className="h-full rounded-sm bg-accent"
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function DetailsToggle({
  open,
  onToggle,
  closedLabel,
  openLabel,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  closedLabel: string;
  openLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-6">
      <button
        type="button"
        className="text-sm font-medium text-accent transition-colors hover:text-accent-hover"
        aria-expanded={open}
        onClick={onToggle}
      >
        {open ? openLabel : closedLabel}
      </button>
      {open ? <div className="mt-4 min-w-0 max-w-full">{children}</div> : null}
    </div>
  );
}

export function ReportQuellenSection({
  heatPump,
  ev,
  householdLoadPipeline = null,
  sources,
  cited = false,
  id,
  hideHeading = false,
  framed = true,
}: {
  heatPump?: ReportHeatPumpCitation;
  ev?: ReportEvCitation;
  householdLoadPipeline?: HouseholdLoadPipeline | null;
  sources?: readonly ReportSourceItem[];
  cited?: boolean;
  id?: string;
  hideHeading?: boolean;
  framed?: boolean;
}) {
  const resolved =
    sources ??
    getReportMethodologySources(heatPump, ev, householdLoadPipeline);
  const Root = hideHeading ? "div" : "section";

  return (
    <Root
      id={hideHeading ? undefined : id}
      aria-labelledby={hideHeading ? undefined : "report-quellen-heading"}
      className={
        framed
          ? "mt-8 border-t border-line pt-8 lg:mt-10 lg:pt-10"
          : undefined
      }
    >
      {hideHeading ? null : (
        <h2
          id="report-quellen-heading"
          className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-accent-text"
        >
          Quellen & wissenschaftliche Grundlagen
        </h2>
      )}
      <p className="mt-3 max-w-reading text-sm leading-relaxed text-ink-secondary">
        Die ausführliche Dokumentation steht unter{" "}
        <Link
          href="/methodik"
          className="font-medium text-accent transition-colors hover:text-accent-hover"
        >
          Methodik
        </Link>
        . Hier nur die Quellen, die dieser Bericht verwendet.
      </p>
      <ul className="mt-5 max-w-reading space-y-4">
        {resolved.map((source, index) => {
          const previous = resolved[index - 1];
          const showGroup =
            cited && source.group !== previous?.group;
          const bibliographic = [source.author ?? source.organization, source.year]
            .filter((part): part is string => Boolean(part))
            .join(", ");
          return (
            <li
              key={source.id}
              id={cited ? reportSourceAnchor(source.id) : undefined}
              className={cited ? "scroll-mt-36" : undefined}
            >
              {showGroup ? (
                <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  {REPORT_SOURCE_GROUP_LABEL[source.group]}
                </p>
              ) : null}
              <p className="text-sm font-medium text-ink">
                {index + 1}. {source.title}
              </p>
              {cited && bibliographic ? (
                <p className="mt-1 text-xs text-ink-muted">{bibliographic}</p>
              ) : null}
              {cited && source.locator ? (
                <p className="mt-1 text-xs text-ink-muted">{source.locator}</p>
              ) : null}
              {source.detail ? (
                <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                  {source.detail}
                </p>
              ) : null}
              {!cited && source.organization ? (
                <p
                  className={
                    source.detail
                      ? "mt-1 text-xs text-ink-muted"
                      : "text-xs text-ink-muted"
                  }
                >
                  {source.organization}
                </p>
              ) : null}
              {source.url && source.linkLabel ? (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block text-sm font-medium text-accent transition-colors hover:text-accent-hover"
                >
                  {source.linkLabel} ↗
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Root>
  );
}

function energyRangePct(available: boolean, min: number, max: number): string {
  return available ? formatReportRangePct(min, max) : "—";
}

function energyKwh(available: boolean, value: number): string {
  return available ? formatReportKwh(value) : "—";
}

function energyPct(available: boolean, value: number): string {
  return available ? formatReportPct(value) : "—";
}

function HouseholdRobustnessBlock({
  robustness,
  bdew,
  measuredProfileCitation = null,
  citationNumbers = null,
  capacityNote = null,
  profileEnergyAvailable = true,
  capacitySplit = false,
}: {
  robustness: WpuqRobustnessPayload;
  bdew: BdewReportValues;
  measuredProfileCitation?: string | null;
  citationNumbers?: Readonly<Record<string, number>> | null;
  capacityNote?: string | null;
  profileEnergyAvailable?: boolean;
  capacitySplit?: boolean;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const n = robustness.cohortSize;
  const technicalPrimary =
    typeof bdew.technicalSpeichergrenzeKwh === "number"
      ? bdew.technicalSpeichergrenzeKwh
      : robustness.bdewTechnicalSizeKwh;
  const follow = robustnessKpiFollow(robustness);
  const technicalMin = robustness.ranges.technicalSpeichergrenzeKwh.min;
  const technicalMax = robustness.ranges.technicalSpeichergrenzeKwh.max;
  const unmetLead = capacitySplit
    ? dcTechnicalLimitLead(technicalMin, technicalMax, "Haushaltsprofile")
    : null;

  return (
    <section
      aria-labelledby="household-robustness-heading"
      className="mt-8 min-w-0 max-w-full border-t border-line pt-8 lg:mt-10 lg:pt-10"
    >
      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">
        Haushaltsprofile
      </p>
      <h2
        id="household-robustness-heading"
        className="mt-2 max-w-reading text-base font-semibold leading-snug text-ink"
      >
        {unmetLead ??
          technicalSizeRangeLead(technicalMin, technicalMax, "Haushaltsprofile")}
      </h2>
      {follow ? (
        <p className="mt-2 max-w-reading text-sm leading-snug text-ink-secondary">
          {follow}
        </p>
      ) : null}

      <RobustnessCompareTable
        caption={`Hauptrechnung BDEW H25 im Vergleich mit ${n} realen Haushaltsprofilen`}
        primaryLabel="Hauptrechnung · BDEW H25"
        rangeLabel={`${n} reale Haushaltsprofile`}
        rows={[
          {
            label: "Technische Speichergrenze",
            primary: formatOptionalReportKwh(technicalPrimary),
            range: unmetLead
              ? formatDcTechnicalRange(technicalMin, technicalMax)
              : formatReportRangeKwh(technicalMin, technicalMax),
          },
          {
            label: "Eigenverbrauchsquote",
            primary: formatOptionalReportPct(bdew.eigenverbrauchsquotePct),
            range: energyRangePct(
              profileEnergyAvailable,
              robustness.ranges.eigenverbrauchsquotePct.min,
              robustness.ranges.eigenverbrauchsquotePct.max
            ),
          },
          {
            label: "Autarkie",
            primary: formatOptionalReportPct(bdew.autarkiePct),
            range: energyRangePct(
              profileEnergyAvailable,
              robustness.ranges.autarkiePct.min,
              robustness.ranges.autarkiePct.max
            ),
          },
        ]}
      />
      {capacityNote ? (
        <p className="mt-3 max-w-reading text-xs leading-relaxed text-ink-muted">
          {capacityNote}
        </p>
      ) : null}

      <div className="mt-8 max-w-reading space-y-4 text-sm leading-relaxed text-ink-secondary">
        <h3 className="text-sm font-semibold leading-snug text-ink">
          {HOUSEHOLD_ROBUSTNESS_QUESTION}
        </h3>
        {householdRobustnessExplanation(n).map((paragraph, index) => (
          <p key={paragraph}>
            {index === 1 && measuredProfileCitation && citationNumbers ? (
              <CitedText text={measuredProfileCitation} numbers={citationNumbers} />
            ) : (
              paragraph
            )}
          </p>
        ))}
        <p className="text-xs leading-relaxed text-ink-muted">
          {robustnessStabilityNote(robustness, "Profile")}
        </p>
      </div>

      <DetailsToggle
        open={showDetails}
        onToggle={() => setShowDetails((value) => !value)}
        closedLabel="Details anzeigen"
        openLabel="Details ausblenden"
      >
        <h3 className="text-sm font-semibold text-ink">
          Verteilung der technischen Speichergrenze
        </h3>
        <div className="mt-4 min-w-0">
          <SizeDistribution
            singular="Haushalt"
            plural="Haushalte"
            labelUnmetZero={capacitySplit}
            rows={robustness.sizeFrequency.map((row) => ({
              sizeKwh: row.sizeKwh,
              count: row.householdCount,
            }))}
          />
        </div>
        <div className="my-6 border-t border-line" />
        <h3 className="text-sm font-semibold text-ink">
          Einzelergebnisse der {n} Haushaltsprofile
        </h3>
        {capacitySplit ? (
          <p className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
            {profileEnergyAvailable
              ? "Die Speichergröße ist die technische Speichergrenze des Profils. Eigenverbrauch und Autarkie gelten bei der empfohlenen Anfangskapazität."
              : "Die technische Speichergrenze ist je Profil bestimmt. Eigenverbrauch und Autarkie für die empfohlene Anfangskapazität liegen nicht vor."}
          </p>
        ) : null}
        <div className={`mt-4 ${TABLE_SCROLL}`}>
          <table className="w-full min-w-[32rem] border-collapse text-sm">
            <caption className="sr-only">
              {capacitySplit
                ? profileEnergyAvailable
                  ? `Technische Speichergrenze je Profil. Eigenverbrauch und Autarkie bei der empfohlenen Anfangskapazität.`
                  : `Technische Speichergrenze je Profil. Eigenverbrauch und Autarkie der empfohlenen Anfangskapazität liegen nicht vor.`
                : `Einzelergebnisse der ${n} gemessenen Haushaltsprofile`}
            </caption>
            <thead>
              <tr className="border-b border-line">
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-left text-xs font-semibold tracking-wide text-ink"
                >
                  Profil
                </th>
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-right text-xs font-semibold tracking-wide text-ink"
                >
                  {capacitySplit ? "Technische Speichergrenze" : "Speichergröße"}
                </th>
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-right text-xs font-semibold tracking-wide text-ink"
                >
                  Eigenverbrauch
                </th>
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-right text-xs font-semibold tracking-wide text-ink"
                >
                  Autarkie
                </th>
              </tr>
            </thead>
            <tbody>
              {robustness.houses.map((house, index) => (
                <tr key={house.houseId} className="border-b border-line-soft">
                  <th
                    scope="row"
                    className="px-3 py-2 text-left font-medium text-ink"
                  >
                    {anonymizedProfileLabel(index)}
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                    {capacitySplit
                      ? formatDcTechnicalLimit(house.technicalSpeichergrenzeKwh)
                      : `${house.technicalSpeichergrenzeKwh} kWh`}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                    {energyKwh(profileEnergyAvailable, house.eigenverbrauchKwh)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                    {energyPct(profileEnergyAvailable, house.autarkiePct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DetailsToggle>
    </section>
  );
}

function WwRobustnessBlock({
  ww,
  bdew,
  wwEnergyAvailable = true,
  capacitySplit = false,
}: {
  ww: WwRobustnessPayload;
  bdew: BdewReportValues;
  wwEnergyAvailable?: boolean;
  capacitySplit?: boolean;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const n = ww.cohortSize;
  const follow = robustnessKpiFollow(ww);
  const distribution = sizeFrequency(
    ww.profiles.map((profile) => profile.technicalSpeichergrenzeKwh)
  );
  const technicalMin = ww.aggregates.technicalSpeichergrenzeKwh.min;
  const technicalMax = ww.aggregates.technicalSpeichergrenzeKwh.max;
  const unmetLead = capacitySplit
    ? dcTechnicalLimitLead(technicalMin, technicalMax, "Wasser/Wasser-Profile")
    : null;

  return (
    <section
      aria-labelledby="ww-robustness-heading"
      className="mt-8 min-w-0 max-w-full border-t border-line pt-8 lg:mt-10 lg:pt-10"
    >
      <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">
        Wasser/Wasser-Wärmepumpenprofile
      </p>
      <h2
        id="ww-robustness-heading"
        className="mt-2 max-w-reading text-base font-semibold leading-snug text-ink"
      >
        {unmetLead ??
          technicalSizeRangeLead(
            technicalMin,
            technicalMax,
            "Wasser/Wasser-Profile"
          )}
      </h2>
      {follow ? (
        <p className="mt-2 max-w-reading text-sm leading-snug text-ink-secondary">
          {follow}
        </p>
      ) : null}

      <RobustnessCompareTable
        caption={`Hauptrechnung Wasser/Wasser-Referenzprofil im Vergleich mit ${n} realen Wasser/Wasser-Profilen`}
        primaryLabel="Hauptrechnung · Wasser/Wasser-Referenzprofil"
        rangeLabel={`${n} reale Wasser/Wasser-Profile`}
        rows={[
          {
            label: "Technische Speichergrenze",
            primary: formatOptionalReportKwh(
              typeof bdew.technicalSpeichergrenzeKwh === "number"
                ? bdew.technicalSpeichergrenzeKwh
                : ww.productionTechnicalSizeKwh
            ),
            range: unmetLead
              ? formatDcTechnicalRange(technicalMin, technicalMax)
              : formatReportRangeKwh(technicalMin, technicalMax),
          },
          {
            label: "Eigenverbrauchsquote",
            primary: formatOptionalReportPct(bdew.eigenverbrauchsquotePct),
            range: energyRangePct(
              wwEnergyAvailable,
              ww.aggregates.eigenverbrauchsquotePct.min,
              ww.aggregates.eigenverbrauchsquotePct.max
            ),
          },
          {
            label: "Autarkie",
            primary: formatOptionalReportPct(bdew.autarkiePct),
            range: energyRangePct(
              wwEnergyAvailable,
              ww.aggregates.autarkiePct.min,
              ww.aggregates.autarkiePct.max
            ),
          },
        ]}
      />

      <div className="mt-8 max-w-reading space-y-4 text-sm leading-relaxed text-ink-secondary">
        <h3 className="text-sm font-semibold leading-snug text-ink">
          {WW_ROBUSTNESS_QUESTION}
        </h3>
        {wwRobustnessExplanation(n).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <p>{WW_HEAT_PUMP_DIFFER_EXPLANATION}</p>
        <p className="text-xs leading-relaxed text-ink-muted">
          {robustnessStabilityNote(ww, "Wärmepumpenprofile")}
        </p>
      </div>

      <DetailsToggle
        open={showDetails}
        onToggle={() => setShowDetails((value) => !value)}
        closedLabel="Details anzeigen"
        openLabel="Details ausblenden"
      >
        <h3 className="text-sm font-semibold text-ink">
          Verteilung der technischen Speichergrenze
        </h3>
        <div className="mt-4 min-w-0">
          <SizeDistribution
            singular="Profil"
            plural="Profile"
            labelUnmetZero={capacitySplit}
            rows={distribution.map((row) => ({
              sizeKwh: row.sizeKwh,
              count: row.householdCount,
            }))}
          />
        </div>
        <div className="my-6 border-t border-line" />
        <h3 className="text-sm font-semibold text-ink">
          Einzelergebnisse der {n} Wasser/Wasser-Profile
        </h3>
        {capacitySplit ? (
          <p className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
            {wwEnergyAvailable
              ? "Die Speichergröße ist die technische Speichergrenze des Profils. Eigenverbrauch und Autarkie gelten bei der empfohlenen Anfangskapazität."
              : "Die technische Speichergrenze ist je Profil bestimmt. Eigenverbrauch und Autarkie für die empfohlene Anfangskapazität liegen nicht vor."}
          </p>
        ) : null}
        <div className={`mt-4 ${TABLE_SCROLL}`}>
          <table className="w-full min-w-[32rem] border-collapse text-sm">
            <caption className="sr-only">
              {capacitySplit
                ? wwEnergyAvailable
                  ? "Technische Speichergrenze je Profil. Eigenverbrauch und Autarkie bei der empfohlenen Anfangskapazität."
                  : "Technische Speichergrenze je Profil. Eigenverbrauch und Autarkie der empfohlenen Anfangskapazität liegen nicht vor."
                : `Einzelergebnisse der ${n} gemessenen Wasser/Wasser-Profile`}
            </caption>
            <thead>
              <tr className="border-b border-line">
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-left text-xs font-semibold tracking-wide text-ink"
                >
                  Profil
                </th>
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-right text-xs font-semibold tracking-wide text-ink"
                >
                  {capacitySplit ? "Technische Speichergrenze" : "Speichergröße"}
                </th>
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-right text-xs font-semibold tracking-wide text-ink"
                >
                  Eigenverbrauch
                </th>
                <th
                  scope="col"
                  className="bg-surface-muted px-3 py-2 text-right text-xs font-semibold tracking-wide text-ink"
                >
                  Autarkie
                </th>
              </tr>
            </thead>
            <tbody>
              {ww.profiles.map((profile, index) => (
                <tr
                  key={`${index}-${profile.houseId}`}
                  className="border-b border-line-soft"
                >
                  <th
                    scope="row"
                    className="px-3 py-2 text-left font-medium text-ink"
                  >
                    {anonymizedProfileLabel(index)}
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                    {capacitySplit
                      ? formatDcTechnicalLimit(profile.technicalSpeichergrenzeKwh)
                      : `${profile.technicalSpeichergrenzeKwh} kWh`}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                    {energyKwh(wwEnergyAvailable, profile.eigenverbrauchKwh)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                    {energyPct(wwEnergyAvailable, profile.autarkiePct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DetailsToggle>
    </section>
  );
}

export function WpuqRobustnessSection({
  robustness,
  wasserWasserRobustness = null,
  bdew,
  measuredProfileCitation = null,
  citationNumbers = null,
  capacityNote = null,
  profileEnergyAvailable = true,
  wwEnergyAvailable = true,
}: WpuqRobustnessSectionProps) {
  const capacitySplit = capacityNote != null;
  return (
    <>
      <HouseholdRobustnessBlock
        robustness={robustness}
        bdew={bdew}
        measuredProfileCitation={measuredProfileCitation}
        citationNumbers={citationNumbers}
        capacityNote={capacityNote}
        profileEnergyAvailable={profileEnergyAvailable}
        capacitySplit={capacitySplit}
      />
      {shouldShowWwRobustnessSection(wasserWasserRobustness) &&
      wasserWasserRobustness ? (
        <WwRobustnessBlock
          ww={wasserWasserRobustness}
          bdew={bdew}
          wwEnergyAvailable={wwEnergyAvailable}
          capacitySplit={capacitySplit}
        />
      ) : null}
    </>
  );
}
