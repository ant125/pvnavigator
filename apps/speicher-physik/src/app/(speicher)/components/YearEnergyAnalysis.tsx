"use client";

import { useEffect, useRef, useState } from "react";

import { formatQuantityDe } from "@/lib/formatQuantityDe";
import {
  beginRequest,
  requestYearAnalysisSummary,
  runLatest,
  watchRequest,
  stackTotal,
  sumMonths,
  viewYearTotal,
  yearAnalysisViews,
  YEAR_ANALYSIS_MONTHS,
  YEAR_ANALYSIS_MONTH_NAMES,
  type YearAnalysisSeries,
  type YearAnalysisSummary,
  type YearAnalysisView,
  type YearAnalysisViewId,
} from "@/lib/yearEnergyAnalysis";

const TONE_CLASS = {
  ink: "bg-ink",
  accent: "bg-accent",
  warning: "bg-warning",
  line: "bg-chart-line",
} as const;

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; summary: YearAnalysisSummary };

/** A load state tagged with the calculation it belongs to. */
type LoadedState = { calculationId: string; load: LoadState };

export function YearEnergyAnalysis({
  calculationId,
  headingClassName,
  note = null,
  missingMessage = null,
}: {
  calculationId: string;
  headingClassName: string;
  note?: string | null;
  missingMessage?: string | null;
}) {
  const [loaded, setLoaded] = useState<LoadedState>({
    calculationId,
    load: { status: "loading" },
  });
  const generation = useRef(0);

  // State left over from another calculation is never shown for this one:
  // reset to loading while rendering (React's "adjust state on prop change"
  // pattern) instead of calling setState inside the effect.
  if (loaded.calculationId !== calculationId) {
    setLoaded({ calculationId, load: { status: "loading" } });
  }
  const state: LoadState =
    loaded.calculationId === calculationId ? loaded.load : { status: "loading" };

  useEffect(() => {
    const request = beginRequest(generation);
    watchRequest(
      runLatest(`year-analysis:${calculationId}`, request.token, () =>
        requestYearAnalysisSummary(calculationId),
      ),
      (next) => {
        if (!request.isCurrent() || next.status === "stale" || next.status === "aborted") return;
        setLoaded({ calculationId, load: next });
      },
      () => {
        if (!request.isCurrent()) return;
        setLoaded({ calculationId, load: { status: "error" } });
      },
    );
    return request.release;
  }, [calculationId]);

  return (
    <div className="sg-result-anchor min-w-0">
      <h2 className={headingClassName}>Jahresenergieanalyse</h2>
      <p className="mt-2 max-w-reading text-sm leading-relaxed text-ink-secondary">
        Erzeugung, Verbrauch und Energieflüsse im simulierten Jahresverlauf.
      </p>
      {note ? (
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">{note}</p>
      ) : null}
      {state.status === "loading" ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Jahresanalyse wird geladen.
        </p>
      ) : null}
      {state.status === "missing" ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          {missingMessage ??
            "Für diese ältere Berechnung wurde keine vollständige Jahresanalyse gespeichert."}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Die Jahresanalyse konnte nicht geladen werden. Der übrige Bericht
          bleibt verfügbar.
        </p>
      ) : null}
      {state.status === "ready" ? (
        <YearEnergyChart summary={state.summary} />
      ) : null}
    </div>
  );
}

export function YearEnergyChart({
  summary,
  initialViewId = "household",
}: {
  summary: YearAnalysisSummary;
  initialViewId?: YearAnalysisViewId;
}) {
  const views = yearAnalysisViews(summary);
  const [viewId, setViewId] = useState<YearAnalysisViewId>(initialViewId);
  const view = views.find((entry) => entry.id === viewId) ?? views[0];
  const [selected, setSelected] = useState(0);
  const month = summary.months[selected] ?? summary.months[0];
  const yearTotal = view ? viewYearTotal(summary, view) : null;
  const scale = chartScale(summary, view);

  return (
    <div className="mt-5 min-w-0">
      <p className="text-xs leading-relaxed text-ink-muted">
        Historisches Wetterjahr {summary.weatherYear} · {summary.weatherDatabase}
      </p>
      <p className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        Der Haushaltsverbrauch basiert auf einem modellierten Lastprofil. Die
        PV-Erzeugung wurde anhand historischer Wetterdaten simuliert.
      </p>
      <div
        className="mt-4 flex flex-wrap gap-1 rounded-sm border border-line bg-surface-muted p-1"
        role="group"
        aria-label="Jahresansicht"
      >
        {views.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={entry.id === view.id}
            onClick={() => setViewId(entry.id)}
            className={`min-h-11 rounded-sm border px-3 text-sm transition-colors ${
              entry.id === view.id
                ? "border-line-strong bg-surface font-semibold text-ink shadow-sm"
                : "border-transparent bg-transparent text-ink-secondary hover:bg-surface/60"
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <p className="mt-4 font-mono text-sm tabular-nums text-ink">
        {yearTotal === null ? (
          "Jeder Energiefluss hat einen eigenen Jahreswert."
        ) : (
          <>
            Jahreswert{" "}
            <span className="font-semibold">
              {formatQuantityDe(yearTotal, 0)} kWh
            </span>
          </>
        )}
      </p>
      {view.kind === "flows" ? (
        <div className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            Gemeinsame Skala für alle vier Reihen: 0 bis{" "}
            {formatQuantityDe(scale, 0)} kWh.
          </p>
          {view.series.map((series) => (
            <FlowRow
              key={series.key}
              series={series}
              summary={summary}
              scale={scale}
              selected={selected}
              onSelect={setSelected}
            />
          ))}
          <MonthLabels selected={selected} onSelect={setSelected} inset={false} />
        </div>
      ) : (
        <MonthBars
          summary={summary}
          view={view}
          scale={scale}
          selected={selected}
          onSelect={setSelected}
        />
      )}
      <Legend series={view.series} />
      {month ? <MonthDetail summary={summary} view={view} monthIndex={selected} /> : null}
    </div>
  );
}

function chartScale(
  summary: YearAnalysisSummary,
  view: YearAnalysisView,
): number {
  let max = 0;
  for (const month of summary.months) {
    if (view.kind === "stack") {
      max = Math.max(max, stackTotal(month, view.series));
    } else {
      for (const series of view.series) {
        max = Math.max(max, month[series.key]);
      }
    }
  }
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const normalized = max / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

function MonthBars({
  summary,
  view,
  scale,
  selected,
  onSelect,
}: {
  summary: YearAnalysisSummary;
  view: YearAnalysisView;
  scale: number;
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="mt-3 min-w-0">
      <div className="flex gap-2">
        <div className="flex h-48 w-12 shrink-0 flex-col justify-between text-right font-mono text-[11px] leading-none text-ink-muted sm:w-14 sm:text-xs">
          <span>kWh</span>
          <span>{formatQuantityDe(scale, 0)}</span>
          <span>{formatQuantityDe(scale / 2, 0)}</span>
          <span>0</span>
        </div>
        <div
          className="grid h-48 min-w-0 flex-1 grid-cols-12 items-end gap-1.5 border-b border-l border-line-soft"
          role="list"
          aria-label={`${view.label} in kWh`}
        >
          {summary.months.map((month, index) => {
            const total = stackTotal(month, view.series);
            const height = `${Math.max(0, (total / scale) * 100)}%`;
            return (
              <div key={month.month} role="listitem" className="h-full min-w-0">
                <button
                  type="button"
                  aria-pressed={index === selected}
                  aria-label={`${YEAR_ANALYSIS_MONTH_NAMES[index]} ${formatQuantityDe(total, 0)} kWh`}
                  title={`${YEAR_ANALYSIS_MONTH_NAMES[index]}: ${formatQuantityDe(total, 1)} kWh`}
                  onClick={() => onSelect(index)}
                  className="flex h-full w-full min-w-0 flex-col justify-end"
                >
                  <span className="flex h-full min-h-0 w-full flex-col justify-end">
                    <span
                      className={`mx-auto flex w-full max-w-8 flex-col-reverse ${
                        index === selected ? "ring-1 ring-accent" : ""
                      }`}
                      style={{ height }}
                    >
                      {view.series.map((series) => (
                        <span
                          key={series.key}
                          className={`block w-full ${TONE_CLASS[series.tone]}`}
                          style={{
                            height: `${total > 0 ? (month[series.key] / total) * 100 : 0}%`,
                          }}
                        />
                      ))}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <MonthLabels selected={selected} onSelect={onSelect} inset />
    </div>
  );
}

function FlowRow({
  series,
  summary,
  scale,
  selected,
  onSelect,
}: {
  series: YearAnalysisSeries;
  summary: YearAnalysisSummary;
  scale: number;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const year = sumMonths(summary.months, series.key);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-ink-secondary">{series.label}</span>
        <span className="font-mono tabular-nums text-ink">
          {formatQuantityDe(year, 0)} kWh
        </span>
      </div>
      <div className="mt-1 grid h-20 grid-cols-12 items-end gap-1.5 border-b border-line-soft">
        {summary.months.map((month, index) => {
          const value = month[series.key];
          return (
            <button
              key={month.month}
              type="button"
              aria-pressed={index === selected}
              aria-label={`${series.label} ${YEAR_ANALYSIS_MONTH_NAMES[index]} ${formatQuantityDe(value, 0)} kWh`}
              title={`${series.label}, ${YEAR_ANALYSIS_MONTH_NAMES[index]}: ${formatQuantityDe(value, 1)} kWh`}
              onClick={() => onSelect(index)}
              className="flex h-full items-end"
            >
              <span
                className={`block w-full ${TONE_CLASS[series.tone]} ${
                  index === selected ? "ring-1 ring-accent" : ""
                }`}
                style={{ height: `${Math.max(0, (value / scale) * 100)}%` }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MonthLabels({
  selected,
  onSelect,
  inset,
}: {
  selected: number;
  onSelect: (index: number) => void;
  inset: boolean;
}) {
  return (
    <div className={`mt-1 grid grid-cols-12 gap-1.5 ${inset ? "pl-14 sm:pl-16" : ""}`}>
      {YEAR_ANALYSIS_MONTHS.map((label, index) => (
        <button
          key={label}
          type="button"
          aria-pressed={index === selected}
          onClick={() => onSelect(index)}
          className={`min-h-11 text-xs leading-none ${
            index === selected ? "font-semibold text-ink" : "text-ink-muted"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Legend({ series }: { series: readonly YearAnalysisSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-secondary">
      {series.map((entry) => (
        <li key={entry.key} className="inline-flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 ${TONE_CLASS[entry.tone]}`} />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}

function MonthDetail({
  summary,
  view,
  monthIndex,
}: {
  summary: YearAnalysisSummary;
  view: YearAnalysisView;
  monthIndex: number;
}) {
  const month = summary.months[monthIndex];
  if (!month) return null;
  const total = stackTotal(month, view.series);
  return (
    <div className="mt-3 border-t border-line-soft pt-3 text-sm">
      <p className="font-medium text-ink">{YEAR_ANALYSIS_MONTH_NAMES[monthIndex]}</p>
      <dl className="mt-2 grid gap-1 sm:grid-cols-2">
        {view.series.map((series) => (
          <div key={series.key} className="flex justify-between gap-3">
            <dt className="text-ink-secondary">{series.label}</dt>
            <dd className="font-mono tabular-nums text-ink">
              {formatQuantityDe(month[series.key], 1)} kWh
            </dd>
          </div>
        ))}
        {view.kind === "stack" && view.series.length > 1 ? (
          <div className="flex justify-between gap-3 sm:col-span-2">
            <dt className="text-ink">Summe</dt>
            <dd className="font-mono font-semibold tabular-nums text-ink">
              {formatQuantityDe(total, 1)} kWh
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
