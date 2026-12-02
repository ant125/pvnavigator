"use client";

import { Fragment, useState } from "react";

import type {
  TechnicalDayLoadComponentsMeta,
  TechnicalDayProfilesReady,
  TechnicalDaySlice,
} from "@/lib/technicalDayProfiles";
import { formatQuantityDe } from "@/lib/formatQuantityDe";

import {
  chartBarInset,
  chartBarWidth,
  chartStepPx,
  formatChartKw,
  formatChartTick,
  hasLoadBreakdown,
  intervalCountForResolution,
  mapIndexAcrossResolution,
  maxIndexForResolution,
  rowsForSource,
  scaleForRows,
  type ChartResolution,
  type EnergyDayChartSource,
} from "./energyDayChartModel";
import { DEMO, type Season } from "./model";

export type EnergyDemoStoredDay = {
  weatherYear: number;
  weatherDatabase: string;
  technicalCapacityKwh: number;
  note: string;
  loadComponents?: TechnicalDayLoadComponentsMeta;
  day: TechnicalDaySlice;
};

export type EnergyDemoProps = {
  /**
   * Phrase after the capacity, for example the technical boundary or the
   * recommended initial capacity.
   */
  capacityLabel?: string;
  /**
   * Omit or pass null for the homepage demonstration curves.
   * Pass a ready dayProfiles package for the personal result page.
   */
  dayProfiles?: TechnicalDayProfilesReady | null;
  /**
   * One stored civil day. Hides the summer/winter switch.
   * The 15-minute and hourly switch stays inside this chart.
   */
  storedDay?: EnergyDemoStoredDay | null;
  /** Parent renders the method notes after the chart when the day layout is reordered. */
  hideMethodNotes?: boolean;
};

const TOP_BASE_Y = 230;
const TOP_SPAN_PX = 208;
const BATTERY_ZERO_Y = 300;
const BATTERY_SPAN_PX = 40;

const TRANSPARENCY_NOTE =
  "Die Darstellung basiert auf modellierten Verbrauchsprofilen und PVGIS-Wetterdaten. Die PVGIS-Stundenwerte werden für die Simulation auf vier 15-Minuten-Intervalle verteilt. Es handelt sich nicht um gemessene Verbrauchsdaten.";

export default function EnergyDemo({
  capacityLabel = "technische Speichergrenze",
  dayProfiles = null,
  storedDay = null,
  hideMethodNotes = false,
}: EnergyDemoProps) {
  const source: EnergyDayChartSource = storedDay
    ? { kind: "stored", day: storedDay.day }
    : dayProfiles != null
      ? { kind: "result", profiles: dayProfiles }
      : { kind: "demo" };
  const isResult = source.kind !== "demo";
  /*
    React 19.2 can give useId() a different value on the server and the client
    (react#35399). This chart is the only control that needs the id, and each
    page renders it once, so a fixed id stays paired across hydration.
  */
  const sliderId = isResult ? "speicher-day-interval" : "speicher-demo-interval";
  const [season, setSeason] = useState<Season>("summer");
  const [resolution, setResolution] = useState<ChartResolution>(
    isResult ? "1h" : "15min"
  );
  const [index, setIndex] = useState(() =>
    isResult ? 12 : 48
  );
  const activeResolution: ChartResolution = isResult ? resolution : "15min";
  const rows = rowsForSource(source, season, activeResolution);
  const row = rows[index] ?? rows[0];
  const scale = scaleForRows(rows, !isResult);
  const stepPx = chartStepPx(activeResolution);
  const barWidth = chartBarWidth(activeResolution);
  const barInset = chartBarInset(activeResolution);
  const x = (i: number) => 48 + i * stepPx;
  const hourLabelX = (hour: number) =>
    activeResolution === "1h" ? x(hour) : x(hour * 4);
  const yPower = (v: number) =>
    TOP_BASE_Y - (v / scale.powerMaxKw) * TOP_SPAN_PX;
  const batteryHeight = (kw: number) =>
    (kw / scale.batteryMaxKw) * BATTERY_SPAN_PX;
  const path = rows
    .map(
      (r, i) =>
        `${i ? "L" : "M"}${x(i)},${yPower(r.load)} H${x(i + 1)}`
    )
    .join(" ");
  const seasonLabel = season === "summer" ? "Sommer" : "Winter";
  const intervalCount = intervalCountForResolution(activeResolution);
  const headerCaption = storedDay
    ? `${storedDay.day.label} · Wetterjahr ${storedDay.weatherYear} · ${intervalCount} Intervalle`
    : source.kind === "result"
      ? `${source.profiles.days[season].label} · Wetterjahr ${source.profiles.weatherYear} · ${intervalCount} Intervalle`
      : "Modellbeispiel · 24 Stunden · 96 Intervalle";
  const batteryScale = formatChartTick(scale.batteryMaxKw);
  const batteryCaption = isResult
    ? `Batterie · + Laden / − Entladen · Skala ±${batteryScale} kW`
    : `Batterie · + Laden / − Entladen · max. ${batteryScale} kW`;
  const loadPeakKw = row.loadPeakKw;
  const hourlyFlow = loadPeakKw != null;
  const intervalFacts = loadPeakKw != null
    ? [
        ["PV · Ø der Stunde", `${formatChartKw(row.pv)} kW`],
        ["Verbrauch · Ø der Stunde", `${formatChartKw(row.load)} kW`],
        ["Verbrauchsspitze (15 Min.)", `${formatChartKw(loadPeakKw)} kW`],
        ["Speicherladung", `${formatChartKw(row.charge)} kWh`],
        ["Speicherentladung", `${formatChartKw(row.discharge)} kWh`],
        ["SOC · Stundenende", `${formatChartKw(row.soc)} %`],
      ]
    : [
        ["PV", `${formatChartKw(row.pv)} kW`],
        ["Verbrauch", `${formatChartKw(row.load)} kW`],
        [
          row.charge > 0
            ? "Batterie · Laden"
            : row.discharge > 0
              ? "Batterie · Entladen"
              : "Batterie · Ruhe",
          `${formatChartKw(row.charge || row.discharge)} kW`,
        ],
        ["SOC · Intervallende", `${formatChartKw(row.soc)} %`],
      ];
  const loadMeta = storedDay
    ? storedDay.loadComponents
    : source.kind === "result"
      ? source.profiles.loadComponents
      : undefined;
  const showBreakdown = isResult && loadMeta != null && hasLoadBreakdown(row);
  const chartTitle = storedDay ? storedDay.day.label : `${seasonLabel}tag`;

  function selectResolution(next: ChartResolution) {
    setIndex((current) =>
      mapIndexAcrossResolution(activeResolution, next, current)
    );
    setResolution(next);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <p className="text-sm text-ink-secondary">{headerCaption}</p>
        <div className="flex flex-wrap items-center gap-2">
          {isResult ? (
            <div
              className="inline-flex gap-1 rounded-sm border border-line bg-surface-muted p-1"
              role="group"
              aria-label="Zeitauflösung"
            >
              {(
                [
                  ["15min", "15 Min."],
                  ["1h", "1 Std."],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={activeResolution === value}
                  onClick={() => selectResolution(value)}
                  className={`min-h-11 rounded-sm border px-3 text-sm transition-colors ${
                    activeResolution === value
                      ? "border-line-strong bg-surface font-semibold text-ink shadow-sm"
                      : "border-transparent bg-transparent text-ink-secondary hover:bg-surface/60"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {storedDay ? null : (
            <div
              className="inline-flex gap-1 rounded-sm border border-line bg-surface-muted p-1"
              role="group"
              aria-label={isResult ? "Simulationstag" : "Beispieltag"}
            >
              {(
                [
                  ["summer", "Sommertag"],
                  ["winter", "Wintertag"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={season === value}
                  onClick={() => setSeason(value)}
                  className={`min-h-11 rounded-sm border px-3 text-sm transition-colors ${
                    season === value
                      ? "border-line-strong bg-surface font-semibold text-ink shadow-sm"
                      : "border-transparent bg-transparent text-ink-secondary hover:bg-surface/60"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div
        className="flex flex-wrap gap-x-6 gap-y-2 px-4 pt-4 text-xs"
        aria-label="Legende"
      >
        <span>
          <b className="text-warning">▥</b> PV-Erzeugung
        </span>
        <span>
          <b>━</b> Verbrauch (Stufen)
        </span>
        <span className="text-accent">▴ Batterie laden</span>
        <span className="text-warning">▾ Batterie entladen</span>
      </div>
      <div
        className="overflow-x-auto p-2 sm:p-4"
        tabIndex={0}
        role="region"
        aria-label="Tagesprofil, auf kleinen Bildschirmen horizontal scrollbar"
      >
        <svg
          viewBox="0 0 940 370"
          className="h-auto w-full min-w-[640px]"
          role="img"
          aria-label={`${chartTitle}: PV und Verbrauch oben, Batterieleistung unten. Werte des ausgewählten Intervalls stehen unter dem Diagramm.`}
        >
          <text x="8" y="20" fill="var(--color-chart-axis)" fontSize="12">
            kW
          </text>
          {scale.powerTicks.map((v) => (
            <g key={v}>
              <line
                x1="48"
                x2="912"
                y1={yPower(v)}
                y2={yPower(v)}
                stroke="var(--color-chart-grid)"
              />
              <text
                x="28"
                y={yPower(v) + 4}
                fontSize="11"
                fill="var(--color-chart-axis)"
              >
                {formatChartTick(v)}
              </text>
            </g>
          ))}
          <rect
            x={x(index)}
            y="22"
            width={stepPx}
            height="313"
            fill="var(--color-accent-soft)"
          />
          {rows.map((r, i) => (
            <rect
              key={i}
              x={x(i) + barInset}
              y={yPower(r.pv)}
              width={barWidth}
              height={TOP_BASE_Y - yPower(r.pv)}
              fill="var(--color-warning)"
              opacity="0.65"
            />
          ))}
          <path
            d={path}
            fill="none"
            stroke="var(--color-ink)"
            strokeWidth="2"
          />
          <text x="48" y="258" fill="var(--color-chart-axis)" fontSize="11">
            {batteryCaption}
          </text>
          <line
            x1="48"
            x2="912"
            y1={BATTERY_ZERO_Y}
            y2={BATTERY_ZERO_Y}
            stroke="var(--color-line-strong)"
          />
          {rows.map((r, i) => (
            <Fragment key={i}>
              {r.charge > 0 && (
                <rect
                  x={x(i) + barInset}
                  y={BATTERY_ZERO_Y - batteryHeight(r.charge)}
                  width={barWidth}
                  height={batteryHeight(r.charge)}
                  fill="var(--color-accent)"
                />
              )}
              {r.discharge > 0 && (
                <rect
                  x={x(i) + barInset}
                  y={BATTERY_ZERO_Y}
                  width={barWidth}
                  height={batteryHeight(r.discharge)}
                  fill="var(--color-warning)"
                />
              )}
            </Fragment>
          ))}
          <line
            x1={x(index) + stepPx / 2}
            x2={x(index) + stepPx / 2}
            y1="22"
            y2="335"
            stroke="var(--color-accent)"
            strokeDasharray="3 3"
          />
          {[0, 4, 8, 12, 16, 20, 24].map((h) => (
            <text
              key={h}
              x={hourLabelX(h)}
              y="357"
              textAnchor="middle"
              fontSize="12"
              fill="var(--color-chart-axis)"
            >
              {String(h).padStart(2, "0")}:00
            </text>
          ))}
        </svg>
      </div>
      <div className="border-t border-line p-4">
        <label
          htmlFor={sliderId}
          className="flex flex-wrap justify-between gap-2 text-sm"
        >
          <span>
            Intervall auswählen ·{" "}
            {activeResolution === "1h" ? "1 Stunde" : "15 Minuten"}
          </span>
          <strong className="font-mono">
            {row.startLabel}–{row.endLabel}
          </strong>
        </label>
        <input
          id={sliderId}
          className="my-4 h-6 w-full accent-accent"
          type="range"
          min="0"
          max={maxIndexForResolution(activeResolution)}
          step="1"
          value={index}
          aria-valuetext={`${row.startLabel} bis ${row.endLabel}`}
          onChange={(e) => setIndex(Number(e.target.value))}
        />
        <dl
          className={`grid grid-cols-2 gap-px border border-line bg-line ${hourlyFlow ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}
          aria-live="polite"
        >
          {intervalFacts.map(([label, value]) => (
            <div key={label} className="bg-surface p-3">
              <dt className="text-xs text-ink-secondary">{label}</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {showBreakdown && loadMeta ? (
          <div className="mt-4" aria-live="polite">
            <p className="text-sm font-semibold text-ink">
              Verbrauchsaufteilung · {row.startLabel}–{row.endLabel}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-ink-secondary">Haushalt</dt>
                <dd className="tabular-nums">
                  {formatChartKw(row.household!)} kW
                </dd>
              </div>
              {loadMeta.heatPumpEnabled ? (
                <div>
                  <dt className="text-xs text-ink-secondary">Wärmepumpe</dt>
                  <dd className="tabular-nums">
                    {formatChartKw(row.heatPump!)} kW
                  </dd>
                </div>
              ) : null}
              {loadMeta.evEnabled ? (
                <div>
                  <dt className="text-xs text-ink-secondary">Elektroauto</dt>
                  <dd className="tabular-nums">
                    {formatChartKw(row.ev!)} kW
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-ink-secondary">Gesamtverbrauch</dt>
                <dd className="tabular-nums">
                  {formatChartKw(row.load)} kW
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-ink-secondary">
          Netzbezug: {formatChartKw(row.imported)} {hourlyFlow ? "kWh" : "kW"} · Einspeisung:{" "}
          {formatChartKw(row.exported)} {hourlyFlow ? "kWh" : "kW"}. PV versorgt zuerst den Haushalt.
          Überschuss lädt den Speicher; bei Defizit entlädt er sich.
        </p>
        {hideMethodNotes ? null : storedDay ? (
          <>
            <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
              Dargestellte Speicherkapazität{" "}
              {formatQuantityDe(storedDay.technicalCapacityKwh)} kWh
              ({capacityLabel}). Wetterjahr {storedDay.weatherYear} (
              {storedDay.weatherDatabase}). {storedDay.note} Verbrauch enthält
              Wärmepumpe und Heimladung des Elektroautos, sofern sie in der
              Berechnung aktiv sind. Die 15-W-Hilfsleistung des Speichers gehört
              zum Speichermodell und ist nicht in der Verbrauchslinie enthalten.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {TRANSPARENCY_NOTE}
            </p>
          </>
        ) : source.kind === "result" ? (
          <>
            <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
              Dargestellte Speicherkapazität{" "}
              {formatQuantityDe(source.profiles.technicalCapacityKwh)} kWh
              ({capacityLabel}). Wetterjahr{" "}
              {source.profiles.weatherYear} ({source.profiles.weatherDatabase}).{" "}
              {source.profiles.note} Verbrauch enthält Wärmepumpe und Heimladung
              des Elektroautos, sofern sie in der Berechnung aktiv sind. Die
              15-W-Hilfsleistung des Speichers gehört zum Speichermodell und ist
              nicht in der Verbrauchslinie enthalten.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {TRANSPARENCY_NOTE}
            </p>
          </>
        ) : (
          <details className="mt-4 border-t border-line pt-3 text-xs text-ink-secondary">
            <summary className="cursor-pointer py-1 font-semibold text-ink">
              Annahmen des Modellbeispiels
            </summary>
            <p className="mt-2 leading-relaxed">
              Frei gewählte Beispielprofile, keine PVGIS-Ergebnisse und keine
              individuelle Berechnung. Nutzbare Kapazität {DEMO.capacity} kWh;
              Lade- und Entladeleistung maximal {DEMO.power} kW; Wirkungsgrad je
              Richtung 95 %. Anfangsladung 2 kWh (25 %) für beide Tage. SOC gilt
              am Ende des Intervalls. Keine Netzladung; Restmengen gehen ins Netz
              oder kommen aus dem Netz. Jeder Zeitschritt entspricht 0,25
              Stunden.
            </p>
          </details>
        )}
      </div>
    </>
  );
}
