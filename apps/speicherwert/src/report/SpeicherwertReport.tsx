"use client";

import { useState, type ReactNode } from "react";

import { BenefitChart } from "./BenefitChart";
import {
  azimuthLabelDe,
  formatCt,
  formatEur,
  formatEurSigned,
  formatKwh,
  formatNumberDe,
  formatPct,
  formatWithUnit,
  formatYearRanges,
} from "./format";
import {
  feedInChange,
  feedInRevenue,
  formatKwhChange,
  gridImportChange,
  gridImportCost,
} from "./labels";
import {
  defaultScenario,
  scenariosAscending,
  type HorizonTotals,
  type ReserveCoverage,
  type SourceSummary,
  type SpeicherwertReport as Report,
} from "./model";
import { RESULT_SECTIONS, ResultNavigation } from "./ResultNavigation";
import { Workspace, suppressPointerFocus } from "./Workspace";

/* ---- Shared report styles (SPEICHERGRENZE workspace report) ---- */

const CHAPTER_RULE = "mt-[1.875rem] min-w-0 max-w-full border-t border-line pt-[1.875rem]";
const CHAPTER_EYEBROW =
  "font-mono text-[11px] font-bold uppercase leading-none tracking-[0.2em] text-accent-text";
const CHAPTER_TITLE =
  "font-sans text-[1.5rem] font-bold leading-[1.15] tracking-[-0.01em] text-ink";
const MICRO_LABEL =
  "font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted";
const TWO_TRACKS = "grid gap-x-12 gap-y-8 lg:grid-cols-2";
const METRIC_LIST = "sw-metric-list divide-y divide-line-soft border-y border-line-soft";
const METRIC_ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 py-3";
const METRIC_LABEL = "min-w-0 leading-snug text-ink-secondary";
const METRIC_VALUE =
  "sw-metric-value shrink-0 whitespace-nowrap text-right font-mono tabular-nums text-ink";
const METRIC_VALUE_ACCENT =
  "sw-metric-value shrink-0 whitespace-nowrap text-right font-mono tabular-nums font-semibold text-accent-text";
const NOTE = "text-xs leading-relaxed text-ink-muted";
const BODY = "text-sm leading-[1.45] text-ink-secondary";

/* ---- Input column (01) ---- */

const PANEL = "rounded-none border border-line-soft bg-surface";
const PANEL_HEAD =
  "flex min-w-0 items-center justify-between gap-x-3 border-b border-line-soft bg-surface-muted/30 px-panel-padding-x py-1.5";
const PANEL_HEADING = "min-w-0 text-sm font-bold uppercase text-ink";

/** `wrapValue`: free text (an address) wraps in its column; figures stay on one line. */
function DataRow({
  label,
  value,
  hint,
  wrapValue = false,
}: {
  label: string;
  value: string;
  hint?: string;
  wrapValue?: boolean;
}) {
  return (
    <div
      className={`grid items-baseline gap-x-4 py-2 ${
        wrapValue ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_auto]"
      }`}
    >
      <dt className="min-w-0 text-xs leading-snug text-ink-secondary">
        {label}
        {hint ? <span className="block text-[11px] text-ink-muted">{hint}</span> : null}
      </dt>
      <dd
        className={`text-right font-mono text-xs font-medium tabular-nums text-ink ${
          wrapValue ? "min-w-0 wrap-break-word" : "whitespace-nowrap"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

const HEAT_PUMP_LABEL: Record<NonNullable<SourceSummary["heatPump"]>["technology"], string> = {
  luftwasser: "Luft/Wasser",
  wasserwasser: "Wasser/Wasser",
};

const EV_STRATEGY_LABEL: Record<NonNullable<SourceSummary["ev"]>["strategy"], string> = {
  unmanaged: "Standardladen",
  "pv-surplus-storage-first": "PV-Überschussladen, Heimspeicher zuerst",
  "pv-surplus-ev-first": "PV-Überschussladen, Fahrzeug zuerst",
};

function pvSystemLabel(source: SourceSummary): string {
  const kwp = formatWithUnit(source.pvSystemKwP, "kWp", 1);
  const surfaces = source.pvSurfaceCount ?? 1;
  if (surfaces > 1) return `${kwp} · ${surfaces} Dachflächen`;
  return `${kwp} · ${formatNumberDe(source.tiltDeg)}° · ${azimuthLabelDe(source.azimuthDeg)}`;
}

/** Source panel (SPEICHERGRENZE inputs and sizing) of the inputs column. */
export function SourcePanel({ source }: { source: SourceSummary }) {
  const withExtraLoads = Boolean(source.heatPump || source.ev);
  return (
    <section className={PANEL} aria-labelledby="inputs-source">
        <div className={PANEL_HEAD}>
          <h2 id="inputs-source" className={PANEL_HEADING}>
            Quelle
          </h2>
          <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-ink-muted">
            SPEICHERGRENZE
          </span>
        </div>
        <dl className="divide-y divide-line-soft px-panel-padding-x py-1">
          {source.locationLabel ? <DataRow label="Standort" value={source.locationLabel} wrapValue /> : null}
          <DataRow label="PV-Anlage" value={pvSystemLabel(source)} />
          <DataRow
            label={withExtraLoads ? "Haushaltsstrom pro Jahr" : "Jahresstromverbrauch"}
            value={formatKwh(source.annualConsumptionKwh)}
          />
          {source.heatPump ? (
            <DataRow
              label="Wärmepumpe"
              hint={HEAT_PUMP_LABEL[source.heatPump.technology]}
              value={formatKwh(source.heatPump.annualConsumptionKwh)}
            />
          ) : null}
          {source.ev ? (
            <DataRow
              label="Elektroauto"
              hint={EV_STRATEGY_LABEL[source.ev.strategy]}
              value={`${formatNumberDe(source.ev.annualKm)} km`}
            />
          ) : null}
          <DataRow
            label="Notstromreserve"
            value={source.backupReserveKwh > 0 ? formatKwh(source.backupReserveKwh, 1) : "keine"}
          />
          <DataRow
            label="Planungsgröße"
            value={source.planningCapacityKwh === null ? "nicht verfügbar" : formatKwh(source.planningCapacityKwh)}
          />
        </dl>
    </section>
  );
}

function InputsColumn({ report }: { report: Report }) {
  const { inputs } = report;
  return (
    <div className="space-y-panel-gap">
      <SourcePanel source={report.source} />

      <section className={PANEL} aria-labelledby="inputs-prices">
        <div className={PANEL_HEAD}>
          <h2 id="inputs-prices" className={PANEL_HEADING}>
            Preise
          </h2>
        </div>
        <dl className="divide-y divide-line-soft px-panel-padding-x py-1">
          <DataRow
            label="Strompreis im 1. Jahr"
            hint="Arbeitspreis brutto, ohne Grundpreis"
            value={formatCt(inputs.importPriceCtPerKwh)}
          />
          <DataRow
            label="Einspeisevergütung"
            hint="fest über 15 Jahre"
            value={formatCt(inputs.feedInCtPerKwh)}
          />
          {inputs.commissioningYear !== null ? (
            <DataRow label="Geplante Inbetriebnahme" value={String(inputs.commissioningYear)} />
          ) : null}
        </dl>
      </section>

      <p className="border-t border-line px-panel-padding-x pt-3 text-xs text-ink-muted">
        Nicht bearbeitbar
      </p>
    </div>
  );
}

/* ---- Controls ---- */

function GrowthSelector({
  report,
  value,
  onChange,
}: {
  report: Report;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <p className="text-sm text-ink-secondary" id="growth-label">
        Strompreisanstieg pro Jahr
      </p>
      <div
        role="radiogroup"
        aria-labelledby="growth-label"
        className="inline-flex gap-1 border border-accent/30 bg-accent-soft p-1"
      >
        {scenariosAscending(report).map((scenario) => {
          const active = scenario.id === value;
          return (
            <button
              key={scenario.id}
              type="button"
              role="radio"
              aria-checked={active}
              onMouseDown={suppressPointerFocus}
              onClick={() => onChange(scenario.id)}
              className={`min-h-10 min-w-[3.75rem] px-3.5 text-base tabular-nums transition-colors ${
                active ? "bg-accent font-semibold text-white" : "text-ink hover:bg-field"
              }`}
            >
              {formatPct(scenario.annualGrowthPct)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Selected capacity between − and + steps. The large figure is also the
 * select: the native control lies transparently on top of it, so a size can
 * still be chosen directly and by keyboard.
 */
function CapacitySelector({
  capacities,
  value,
  planningCapacityKwh,
  onChange,
}: {
  capacities: number[];
  value: number;
  planningCapacityKwh: number | null;
  onChange: (capacityKwh: number) => void;
}) {
  const index = capacities.indexOf(value);
  return (
    <div className="sw-overview-cell">
      <label htmlFor="capacity-select" className="sw-overview-label">
        Nutzbare Kapazität
      </label>
      <div className="sw-capacity-controls">
        <button
          type="button"
          className="sw-capacity-step"
          aria-label="Kleinere Speichergröße"
          disabled={index <= 0}
          onMouseDown={suppressPointerFocus}
          onClick={() => onChange(capacities[index - 1])}
        >
          −
        </button>
        <span className="sw-capacity-figure">
          <span className="sw-capacity-value" aria-hidden>
            {formatKwh(value)}
          </span>
          <select
            id="capacity-select"
            value={value}
            onChange={(event) => onChange(Number(event.target.value))}
            className="sw-capacity-select"
          >
            {capacities.map((capacity) => (
              <option key={capacity} value={capacity}>
                {formatKwh(capacity)}
                {capacity === planningCapacityKwh ? " · Planungsgröße" : ""}
              </option>
            ))}
          </select>
        </span>
        <button
          type="button"
          className="sw-capacity-step"
          aria-label="Größere Speichergröße"
          disabled={index >= capacities.length - 1}
          onMouseDown={suppressPointerFocus}
          onClick={() => onChange(capacities[index + 1])}
        >
          +
        </button>
      </div>
      {/* The line keeps its height, so stepping past the planning size moves nothing. */}
      {planningCapacityKwh !== null ? (
        <p className="sw-capacity-note">
          {value === planningCapacityKwh ? "Planungsgröße aus SPEICHERGRENZE" : null}
        </p>
      ) : null}
    </div>
  );
}

/* ---- Sections ---- */

function Chapter({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`sw-result-anchor min-w-0 max-w-full ${CHAPTER_RULE}`}>
      <p className={CHAPTER_EYEBROW}>{eyebrow}</p>
      <h2 className={`mt-2 ${CHAPTER_TITLE}`}>{title}</h2>
      <div className="mt-[1.125rem]">{children}</div>
    </section>
  );
}

function BreakdownTrack({ title, totals }: { title: string; totals: HorizonTotals }) {
  const lines = [
    gridImportChange(totals.avoidedImportKwh),
    gridImportCost(totals.avoidedImportCostEur),
    feedInChange(totals.lostExportKwh),
    feedInRevenue(totals.lostFeedInRevenueEur),
  ];
  return (
    <div className="min-w-0">
      <p className={MICRO_LABEL}>{title}</p>
      <dl className={`mt-3 ${METRIC_LIST}`}>
        {lines.map((line) => (
          <div key={line.label} className={METRIC_ROW}>
            <dt className={METRIC_LABEL}>{line.label}</dt>
            <dd className={METRIC_VALUE}>{line.value}</dd>
          </div>
        ))}
        <div className={METRIC_ROW}>
          <dt className="min-w-0 font-semibold leading-snug text-ink">Finanzieller Nutzen</dt>
          <dd className={METRIC_VALUE_ACCENT}>{formatEur(totals.benefitEur)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Result column (02) of a report; also used by the live calculation flow. */
/** Short note for a selected size whose remaining capacity is fully reserved in some years. */
function ReserveCoverageNote({ coverage, reserveKwh }: { coverage: ReserveCoverage; reserveKwh: number }) {
  const years = coverage.operatingYears;
  const when =
    years.length === 1 ? `Im ${years[0]}. Betriebsjahr` : `In den Betriebsjahren ${formatYearRanges(years)}`;
  const usable =
    years.length === 1
      ? formatKwh(coverage.maxUsableCapacityKwh, 1)
      : `höchstens ${formatKwh(coverage.maxUsableCapacityKwh, 1)}`;
  return (
    <p className={`mt-3 border-l-2 border-line-strong pl-3 ${NOTE}`} data-testid="reserve-coverage-note">
      <span className="font-semibold text-ink-secondary">Notstromreserve:</span> {when} ist die
      verbleibende nutzbare Kapazität dieses Speichers ({usable}) vollständig durch die
      Notstromreserve von {formatKwh(reserveKwh, 1)} belegt. Im Normalbetrieb entlädt der Speicher
      dann nicht; sein Eigenverbrauch und die Selbstentladung fallen weiter an.
    </p>
  );
}

export function ReportResult({ report }: { report: Report }) {
  const [scenarioId, setScenarioId] = useState(defaultScenario(report).id);
  const [capacityKwh, setCapacityKwh] = useState(
    report.source.planningCapacityKwh ?? defaultScenario(report).capacities[0].nominalCapacityKwh,
  );

  const scenario = report.scenarios.find((s) => s.id === scenarioId) ?? defaultScenario(report);
  const capacities = scenario.capacities.map((c) => c.nominalCapacityKwh);
  const selected = scenario.capacities.find((c) => c.nominalCapacityKwh === capacityKwh)!;
  const planning = report.source.planningCapacityKwh;
  const growthLabel = formatPct(scenario.annualGrowthPct);
  const weather = report.source.weatherYears;
  const year10 = scenario.years[9];
  const year15 = scenario.years[14];
  const reserveCoverage = report.reserveCoverage?.find((c) => c.nominalCapacityKwh === capacityKwh) ?? null;

  return (
    <div className="flex flex-col">
      <div className="sw-completed-bar border-b border-line bg-accent-soft px-3 py-2">
        <p className="text-sm font-semibold text-ink">{report.sample ? "Referenzanlage" : "Ihre Anlage"}</p>
        <div className="sw-completed-chips ml-auto">
          <ul aria-label="Anlage">
            {[
              `PV · ${formatWithUnit(report.source.pvSystemKwP, "kWp", 1)}`,
              `${report.source.heatPump || report.source.ev ? "Haushalt" : "Verbrauch"} · ${formatKwh(report.source.annualConsumptionKwh)}`,
            ].map((chip) => (
              <li
                key={chip}
                className="rounded-sm border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
              >
                {chip}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <ResultNavigation />

      <div className="sw-report min-w-0 w-full bg-surface p-5 sm:p-6 lg:pb-3">
        <section id={RESULT_SECTIONS[0].id} className="sw-result-anchor min-w-0 max-w-full">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5">
            <p className="font-mono text-xs font-semibold uppercase leading-snug tracking-[0.2em] text-accent-text sm:text-sm sm:tracking-[0.22em]">
              Kumulierter Speichernutzen
            </p>
            <GrowthSelector report={report} value={scenario.id} onChange={setScenarioId} />
          </div>

          <div className="sw-overview mt-[1.125rem]">
            <div className="sw-overview-grid">
              <CapacitySelector
                capacities={capacities}
                value={capacityKwh}
                planningCapacityKwh={planning}
                onChange={setCapacityKwh}
              />
              <div className="sw-overview-cell">
                <p className="sw-overview-label">Nach 10 Jahren</p>
                <p className="sw-overview-value">{formatEurSigned(selected.after10Years.benefitEur)}</p>
              </div>
              <div className="sw-overview-cell">
                <p className="sw-overview-label">Nach 15 Jahren</p>
                <p className="sw-overview-value text-accent-text">
                  {formatEurSigned(selected.after15Years.benefitEur)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-[1.125rem] max-w-reading">
            <p className={BODY}>
              Kumulierter finanzieller Nutzen eines Speichers mit{" "}
              <span className="font-semibold text-ink">{formatKwh(capacityKwh)}</span> nutzbarer
              Kapazität beim Kauf gegenüber derselben PV-Anlage ohne Speicher, bei {growthLabel}{" "}
              Strompreisanstieg pro Jahr.
            </p>
            <p className={`mt-2 ${NOTE}`}>
              Nutzbare Kapazität im 10. Jahr: im Mittel {formatPct(year10.usableCapacityPct, 0)}, am
              Jahresende {formatPct(year10.usableCapacityEndOfYearPct, 0)} der Kaufkapazität; im 15.
              Jahr: im Mittel {formatPct(year15.usableCapacityPct, 0)}, am Jahresende{" "}
              {formatPct(year15.usableCapacityEndOfYearPct, 0)}. Jahre 11–15 sind fortgeschrieben.
            </p>
            <p className={`mt-2 ${NOTE}`}>
              Anschaffungs- und Installationskosten sind nicht abgezogen. Grundlage sind{" "}
              {weather.count} historische Wetterjahre ({weather.first}–{weather.last}) in
              15-Minuten-Schritten. Strompreisanstieg: Standard{" "}
              {formatPct(defaultScenario(report).annualGrowthPct)}; Szenarien, keine Prognose.
            </p>
            {reserveCoverage ? (
              <ReserveCoverageNote coverage={reserveCoverage} reserveKwh={report.source.backupReserveKwh} />
            ) : null}
          </div>
        </section>

        <Chapter id={RESULT_SECTIONS[1].id} eyebrow="Speichergröße" title="Nutzen nach Speichergröße">
          <BenefitChart
            data={scenario.capacities.map((c) => ({
              capacityKwh: c.nominalCapacityKwh,
              after10YearsEur: c.after10Years.benefitEur,
              after15YearsEur: c.after15Years.benefitEur,
            }))}
            planningCapacityKwh={planning}
            selectedCapacityKwh={capacityKwh}
            onSelectCapacity={setCapacityKwh}
          />
          <p className={`mt-4 max-w-reading ${BODY}`}>
            Vergleich von {formatKwh(capacities[0])} bis {formatKwh(capacities[capacities.length - 1])} bei{" "}
            {growthLabel} Strompreisanstieg.{" "}
            {planning !== null
              ? "Die Markierung zeigt die Planungsgröße aus der SPEICHERGRENZE-Berechnung."
              : "Für diese Berechnung ist keine Planungsgröße innerhalb der verglichenen Speichergrößen verfügbar."}{" "}
            Ein Klick auf einen Punkt wählt die Speichergröße.
          </p>
          <details className="mt-4 max-w-reading">
            <summary className="cursor-pointer text-sm font-medium text-accent-text">
              Werte als Tabelle anzeigen
            </summary>
            <div className="sw-table-scroll mt-3">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-surface-muted text-ink">
                    <th className="px-3 py-2">Speichergröße</th>
                    <th className="px-3 py-2 text-right">Nach 10 Jahren</th>
                    <th className="px-3 py-2 text-right">Nach 15 Jahren</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {scenario.capacities.map((c) => (
                    <tr
                      key={c.nominalCapacityKwh}
                      className={`border-b border-line-soft ${
                        c.nominalCapacityKwh === capacityKwh ? "bg-accent-soft" : ""
                      }`}
                    >
                      <td className="px-3 py-1.5">
                        {formatKwh(c.nominalCapacityKwh)}
                        {c.nominalCapacityKwh === planning ? (
                          <span className="ml-2 font-sans text-[11px] text-ink-muted">Planungsgröße</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-1.5 text-right">{formatEur(c.after10Years.benefitEur)}</td>
                      <td className="px-3 py-1.5 text-right">{formatEur(c.after15Years.benefitEur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Chapter>

        <Chapter
          id={RESULT_SECTIONS[2].id}
          eyebrow="Aufschlüsselung"
          title="Woraus sich der Nutzen zusammensetzt"
        >
          <p className={`max-w-reading ${BODY}`}>
            Speicher mit {formatKwh(capacityKwh)}, {growthLabel} Strompreisanstieg. Der Nutzen ist
            die Summe der Euro-Beträge beim Netzbezug und bei der Einspeisevergütung, jeweils
            gegenüber derselben PV-Anlage ohne Speicher.
          </p>
          <div className={`mt-6 ${TWO_TRACKS}`}>
            <BreakdownTrack title="Nach 10 Jahren" totals={selected.after10Years} />
            <BreakdownTrack title="Nach 15 Jahren" totals={selected.after15Years} />
          </div>
          <p className={`mt-4 max-w-reading ${NOTE}`}>
            Lade- und Entladeverluste, Selbstentladung und der Eigenverbrauch des Speichers sind in
            den Netzflüssen bereits enthalten und werden nicht zusätzlich abgezogen.
          </p>

          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-medium text-accent-text">
              Jahreswerte anzeigen
            </summary>
            <div className="sw-table-scroll mt-3">
              <table className="w-full min-w-[46rem] border-collapse text-left">
                <thead>
                  <tr className="bg-surface-muted align-bottom text-ink">
                    <th className="px-2 py-2">Jahr</th>
                    <th className="px-2 py-2 text-right">Nutzbare Kapazität (Mittel)</th>
                    <th className="px-2 py-2 text-right">Änderung Netzbezug</th>
                    <th className="px-2 py-2 text-right">Strompreis</th>
                    <th className="px-2 py-2 text-right">Netzbezug in €</th>
                    <th className="px-2 py-2 text-right">Änderung Einspeisung</th>
                    <th className="px-2 py-2 text-right">Vergütung</th>
                    <th className="px-2 py-2 text-right">Einspeisung in €</th>
                    <th className="px-2 py-2 text-right">Nutzen</th>
                    <th className="px-2 py-2 text-right">Kumuliert</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {selected.annual.map((row, index) => {
                    const year = scenario.years[index];
                    const [importKwh, importEur, exportKwh, exportEur, benefit, cumulative] = row;
                    return (
                      <tr
                        key={year.operatingYear}
                        className={`border-b border-line-soft ${
                          year.operatingYear === 10 ? "border-b-line-strong" : ""
                        }`}
                      >
                        <td className="px-2 py-1.5">{year.operatingYear}</td>
                        <td className="px-2 py-1.5 text-right">{formatPct(year.usableCapacityPct, 0)}</td>
                        <td className="px-2 py-1.5 text-right">{formatKwhChange(-importKwh)}</td>
                        <td className="px-2 py-1.5 text-right">{formatCt(year.importPriceCtPerKwh)}</td>
                        <td className="px-2 py-1.5 text-right">{formatEurSigned(importEur)}</td>
                        <td className="px-2 py-1.5 text-right">{formatKwhChange(-exportKwh)}</td>
                        <td className="px-2 py-1.5 text-right">{formatCt(year.feedInCtPerKwh)}</td>
                        <td className="px-2 py-1.5 text-right">{formatEurSigned(-exportEur)}</td>
                        <td className="px-2 py-1.5 text-right">{formatEur(benefit)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">{formatEur(cumulative)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className={`mt-2 ${NOTE}`}>
              Mittelwerte über {weather.count} Wetterjahre je Betriebsjahr, gegenüber derselben
              PV-Anlage ohne Speicher. Energie: − bedeutet weniger, + mehr Netzbezug bzw.
              Einspeisung. Euro: Wirkung auf den Nutzen. Nutzbare Kapazität: Mittel des
              Betriebsjahres; ab Jahr 11 fortgeschrieben.
            </p>
          </details>
        </Chapter>

        <Chapter id={RESULT_SECTIONS[3].id} eyebrow="Annahmen" title="Grundlagen und Grenzen">
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Vergleich", "Dieselbe PV-Anlage ohne Speicher"],
              ["Strompreis 1. Jahr", formatCt(report.inputs.importPriceCtPerKwh)],
              ["Strompreisanstieg", `${growthLabel} pro Jahr (Vergleich 1–3 %)`],
              ["Einspeisevergütung", `${formatCt(report.inputs.feedInCtPerKwh)}, fest`],
              [
                "Nutzbare Kapazität im Jahresmittel",
                `${formatPct(year10.usableCapacityPct, 0)} im 10. Jahr, ${formatPct(year15.usableCapacityPct, 0)} im 15. Jahr`,
              ],
              ["Lade- und Entladeleistung", "bleibt an die Kaufkapazität gebunden"],
              ["Wetterjahre", `${weather.first}–${weather.last}, gleich gewichtet`],
              ["Lastprofil", report.source.loadProfile],
              ["Batteriemodell", `Version ${report.source.batteryModelVersion}`],
            ].map(([label, value]) => (
              <div key={label} className="border-t border-line-soft pt-3">
                <dt className="text-xs leading-snug text-ink-muted">{label}</dt>
                <dd className="mt-1 text-sm font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <div className={`mt-6 max-w-reading space-y-3 ${BODY}`}>
            <p>
              Die Alterung folgt einem linearen Szenario: 100 % bei Inbetriebnahme,{" "}
              {formatPct(year10.usableCapacityEndOfYearPct, 0)} am Ende des 10. Jahres,{" "}
              {formatPct(year15.usableCapacityEndOfYearPct, 0)} am Ende des 15. Jahres. Der Wert
              nach 15 Jahren ist eine Fortschreibung, keine Messung und keine Herstellergarantie.
              Gerechnet wird je Betriebsjahr mit der Kapazität zur Jahresmitte, dem Mittel des
              Jahres: {formatPct(year10.usableCapacityPct, 0)} im 10. Jahr,{" "}
              {formatPct(year15.usableCapacityPct, 0)} im 15. Jahr.
            </p>
            <p>
              Die Strompreisszenarien sind Annahmen, keine Prognosen. Der Stromverbrauch bleibt über
              alle Betriebsjahre gleich.
            </p>
          </div>
          <div className="mt-8 border-t border-line pt-6">
            <p className={NOTE}>
              <span className="font-semibold text-ink-secondary">Nicht enthalten:</span>{" "}
              Anschaffungs-, Installations- und Wartungskosten, Ersatzbeschaffung, Finanzierung,
              Steuern, dynamische Stromtarife und Regeln des Solarspitzengesetzes.
            </p>
            {report.sample ? (
              <p className={`mt-3 ${NOTE}`}>
                <span className="font-semibold text-ink-secondary">Hinweis:</span> Der Bericht gilt für
                eine Referenzanlage in München, nicht für Ihre Anlage. Strompreis und
                Einspeisevergütung sind angenommene Werte, keine amtlichen Werte. Stand{" "}
                {report.generatedAt}.
              </p>
            ) : (
              <p className={`mt-3 ${NOTE}`}>
                <span className="font-semibold text-ink-secondary">Hinweis:</span> Grundlage sind
                Ihre gespeicherte SPEICHERGRENZE-Berechnung und die simulierten Netzflüsse je
                Betriebsjahr. Strompreis und Einspeisevergütung sind Ihre Eingaben, keine amtlichen
                Werte. Preise berechnet am {report.generatedAt}.
              </p>
            )}
          </div>
        </Chapter>
      </div>
    </div>
  );
}

export function SpeicherwertReport({ report, inputs }: { report: Report; inputs?: ReactNode }) {
  return <Workspace inputs={inputs ?? <InputsColumn report={report} />} result={<ReportResult report={report} />} />;
}
