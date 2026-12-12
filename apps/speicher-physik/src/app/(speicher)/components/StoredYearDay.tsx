"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import EnergyDemo from "@/app/home-demo/EnergyDemo";
import { formatQuantityDe, formatQuantityWithUnit } from "@/lib/formatQuantityDe";
import { beginRequest, runLatest, watchRequest } from "@/lib/yearEnergyAnalysis";
import {
  requestStoredYearContext,
  requestStoredYearDay,
  storedDayCacheKey,
  storedDaySlice,
  storedDayTotals,
  type StoredYearContext,
  type StoredYearDay as StoredYearDayData,
} from "@/lib/storedYearDay";
import { formatStoredDayHeading } from "@/lib/yearDayCalendar";

import { CitedText } from "./CitedText";
import { SolarConditions } from "./SolarConditions";
import { YearDayCalendar } from "./YearDayCalendar";
import { dcWeatherSourceSentence } from "@/lib/speicherSizingCopy";

const STORED_DAY_NOTE =
  "Ein Kalendertag aus der gespeicherten Jahressimulation. Kein Mittel über die Wetterjahre 2006–2020.";

type ContextPhase =
  | { status: "pending" }
  | { status: "legacy" }
  | { status: "error" }
  | { status: "ready"; context: StoredYearContext };

type StoredYearDayProps = {
  calculationId: string;
  headingClassName: string;
  fallback: ReactNode;
  capacityLabel?: string;
  citationNumbers?: Readonly<Record<string, number>> | null;
};

type RequestGeneration = { current: number };

/**
 * All per-calculation state lives in the inner component, which is remounted
 * through `key` whenever `calculationId` changes. A new calculation therefore
 * starts from the initial state in its very first render, instead of one
 * render that still shows the previous calculation.
 *
 * The request generation counters stay in this wrapper. `runLatest` compares
 * tokens per request group across instances; counters that restart at zero in
 * every remount would reuse tokens, and a superseded queued request of an
 * earlier mount of the same calculation would no longer be recognised as stale.
 */
export function StoredYearDay(props: StoredYearDayProps) {
  const contextGeneration = useRef(0);
  const dayGeneration = useRef(0);
  return (
    <StoredYearDayInner
      key={props.calculationId}
      {...props}
      contextGeneration={contextGeneration}
      dayGeneration={dayGeneration}
    />
  );
}

function StoredYearDayInner({
  calculationId,
  headingClassName,
  fallback,
  capacityLabel = "technische Speichergrenze",
  citationNumbers = null,
  contextGeneration,
  dayGeneration,
}: StoredYearDayProps & {
  contextGeneration: RequestGeneration;
  dayGeneration: RequestGeneration;
}) {
  const [phase, setPhase] = useState<ContextPhase>({ status: "pending" });
  const [visibleMonth, setVisibleMonth] = useState(6);
  const [selected, setSelected] = useState({ month: 6, day: 20 });
  const [day, setDay] = useState<StoredYearDayData | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [dayError, setDayError] = useState(false);
  const cacheRef = useRef(new Map<string, StoredYearDayData>());

  useEffect(() => {
    const request = beginRequest(contextGeneration);
    watchRequest(
      runLatest(`year-context:${calculationId}`, request.token, () =>
        requestStoredYearContext(calculationId),
      ),
      (next) => {
        if (!request.isCurrent() || next.status === "stale" || next.status === "aborted") return;
        if (next.status === "ready") setPhase({ status: "ready", context: next.context });
        else setPhase({ status: next.status });
      },
      () => {
        if (!request.isCurrent()) return;
        setPhase({ status: "error" });
      },
    );
    return request.release;
  }, [calculationId, contextGeneration]);

  const context = phase.status === "ready" ? phase.context : null;

  useEffect(() => {
    if (!context) return;
    const key = storedDayCacheKey(selected.month, selected.day);
    const cached = cacheRef.current.get(key);
    if (cached) {
      setDay(cached);
      setDayLoading(false);
      setDayError(false);
      return;
    }
    const request = beginRequest(dayGeneration);
    setDayLoading(true);
    setDayError(false);
    watchRequest(
      runLatest(`year-day:${calculationId}`, request.token, () =>
        requestStoredYearDay(calculationId, {
          weatherYear: context.weatherYear,
          month: selected.month,
          day: selected.day,
        }),
      ),
      (next) => {
        if (!request.isCurrent() || next.status === "stale" || next.status === "aborted") return;
        setDayLoading(false);
        if (next.status === "error") {
          setDayError(true);
          return;
        }
        cacheRef.current.set(key, next.day);
        setDay(next.day);
        setDayError(false);
      },
      () => {
        if (!request.isCurrent()) return;
        setDayLoading(false);
        setDayError(true);
      },
    );
    return request.release;
  }, [calculationId, context, selected.month, selected.day, dayGeneration]);

  if (phase.status === "pending" || phase.status === "legacy") return fallback;
  if (phase.status === "error") {
    return (
      <>
        {fallback}
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Die Tagesauswahl konnte nicht geladen werden. Die übrigen
          Tagesdiagramme bleiben verfügbar.
        </p>
      </>
    );
  }

  const shown =
    day && day.month === selected.month && day.day === selected.day ? day : null;
  const totals = shown ? storedDayTotals(shown) : null;

  return (
    <div className="sg-result-anchor min-w-0">
      <h2 className={headingClassName}>So arbeitet Ihre PV-Anlage im Tagesverlauf</h2>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
        Speicherkapazität {formatQuantityDe(phase.context.technicalCapacityKwh)} kWh
        ({capacityLabel}). Wetterjahr {phase.context.weatherYear}.
      </p>
      <div className="mt-3 min-w-0">
        <YearDayCalendar
          year={phase.context.weatherYear}
          month={visibleMonth}
          selectedMonth={selected.month}
          selectedDay={selected.day}
          onMonth={setVisibleMonth}
          onSelect={(month, dayOfMonth) => {
            setVisibleMonth(month);
            setSelected({ month, day: dayOfMonth });
          }}
        />
      </div>
      {dayLoading && !shown ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">Tag wird geladen.</p>
      ) : null}
      {dayError ? (
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Dieser Tag konnte nicht geladen werden.
        </p>
      ) : null}
      {shown && totals ? (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
            <Fact stack label="PV-Erzeugung" value={formatQuantityWithUnit(totals.pvKwh, "kWh", 1)} />
            <Fact stack label="Gesamtverbrauch" value={formatQuantityWithUnit(totals.loadKwh, "kWh", 1)} />
            <Fact stack label="Speicherladung" value={formatQuantityWithUnit(totals.batteryChargeKwh, "kWh", 1)} />
          </dl>
          <div className="mt-3 min-w-0 border border-line-strong bg-surface">
            <EnergyDemo
              capacityLabel={capacityLabel}
              hideMethodNotes
              storedDay={{
                weatherYear: shown.weatherYear,
                weatherDatabase: shown.weatherDatabase,
                technicalCapacityKwh: shown.technicalCapacityKwh,
                note: STORED_DAY_NOTE,
                loadComponents: {
                  heatPumpEnabled: phase.context.heatPumpEnabled,
                  evEnabled: phase.context.evEnabled,
                },
                day: storedDaySlice(shown),
              }}
            />
          </div>
          <h3 className="mt-6 text-sm font-semibold text-ink">Tagesenergiebilanz</h3>
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <Fact label="Datum" value={formatStoredDayHeading(shown.weatherYear, shown.month, shown.day)} />
            <Fact label="Speicherentladung" value={formatQuantityWithUnit(totals.batteryDischargeKwh, "kWh", 1)} />
            <Fact label="Netzbezug" value={formatQuantityWithUnit(totals.gridImportKwh, "kWh", 1)} />
            <Fact label="Einspeisung" value={formatQuantityWithUnit(totals.gridExportKwh, "kWh", 1)} />
            <Fact
              label="SOC Tagesanfang"
              value={socLabel(shown.socStartFraction, shown.technicalCapacityKwh)}
            />
            <Fact
              label="SOC Tagesende"
              value={socLabel(shown.socEndFraction, shown.technicalCapacityKwh)}
            />
          </dl>
        </>
      ) : null}
      <SolarConditions
        calculationId={calculationId}
        weatherYear={phase.context.weatherYear}
        month={selected.month}
        day={selected.day}
      />
      <div className="mt-4 max-w-reading space-y-2 text-xs leading-relaxed text-ink-muted">
        <p>
          Simulierter Tag aus dem repräsentativen Wetterjahr {phase.context.weatherYear},
          keine Messung und kein Batterie-Betriebsjahr. Speicherkapazität{" "}
          {formatQuantityDe(phase.context.technicalCapacityKwh)} kWh ({capacityLabel}).{" "}
          {STORED_DAY_NOTE}
          {citationNumbers ? (
            <>
              {" "}
              <CitedText
                text={dcWeatherSourceSentence(phase.context.weatherDatabase)}
                numbers={citationNumbers}
              />
            </>
          ) : (
            ` Wetterdaten: ${phase.context.weatherDatabase}.`
          )}
        </p>
        <p>
          Die PVGIS-Stundenwerte werden energieerhaltend auf vier 15-Minuten-Intervalle
          verteilt. Verbrauch enthält Wärmepumpe und Heimladung, sofern sie aktiv sind.
          Die 15-W-Hilfsleistung des Speichers ist nicht in der Verbrauchslinie enthalten.
        </p>
      </div>
    </div>
  );
}

function socLabel(fraction: number, capacityKwh: number): string {
  return `${formatQuantityDe(fraction * 100, 1)} % · ${formatQuantityWithUnit(fraction * capacityKwh, "kWh", 1)}`;
}

function Fact({
  label,
  value,
  stack = false,
}: {
  label: string;
  value: string;
  stack?: boolean;
}) {
  return (
    <div
      className={
        stack
          ? "min-w-0 border-b border-line-soft py-1"
          : "flex items-baseline justify-between gap-3 border-b border-line-soft py-1"
      }
    >
      <dt className="text-xs text-ink-secondary">{label}</dt>
      <dd className={`${stack ? "" : "text-right"} font-mono tabular-nums text-ink`}>{value}</dd>
    </div>
  );
}
