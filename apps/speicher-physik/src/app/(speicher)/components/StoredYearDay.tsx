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

import { SolarConditions } from "./SolarConditions";
import { YearDayCalendar } from "./YearDayCalendar";

const STORED_DAY_NOTE =
  "Ein Kalendertag aus der gespeicherten Jahressimulation. Kein Mittel über die Wetterjahre 2006–2020.";

type ContextPhase =
  | { status: "pending" }
  | { status: "legacy" }
  | { status: "error" }
  | { status: "ready"; context: StoredYearContext };

export function StoredYearDay({
  calculationId,
  headingClassName,
  fallback,
}: {
  calculationId: string;
  headingClassName: string;
  fallback: ReactNode;
}) {
  const [phase, setPhase] = useState<ContextPhase>({ status: "pending" });
  const [visibleMonth, setVisibleMonth] = useState(6);
  const [selected, setSelected] = useState({ month: 6, day: 20 });
  const [day, setDay] = useState<StoredYearDayData | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [dayError, setDayError] = useState(false);
  const cacheRef = useRef(new Map<string, StoredYearDayData>());
  const contextGeneration = useRef(0);
  const dayGeneration = useRef(0);

  useEffect(() => {
    const request = beginRequest(contextGeneration);
    cacheRef.current = new Map();
    setPhase({ status: "pending" });
    setVisibleMonth(6);
    setSelected({ month: 6, day: 20 });
    setDay(null);
    setDayLoading(false);
    setDayError(false);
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
  }, [calculationId]);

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
  }, [calculationId, context, selected.month, selected.day]);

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
      <p className="mt-2 max-w-reading text-sm leading-relaxed text-ink-secondary">
        Sehen Sie, wie Ihre PV-Anlage, Ihr Stromverbrauch und Ihr
        Batteriespeicher im 15-Minuten-Takt zusammenwirken.
      </p>
      <p className="mt-3 text-xs leading-relaxed text-ink-muted">
        Historisches Wetterjahr {phase.context.weatherYear} · {phase.context.weatherDatabase}.
        Dargestellte Speicherkapazität:{" "}
        {formatQuantityDe(phase.context.technicalCapacityKwh)} kWh (technische
        Speichergrenze). Ein Tag aus der gespeicherten Jahressimulation.
      </p>
      <div className="mt-5 min-w-0 border border-line bg-surface p-3 sm:p-4">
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
        <SolarConditions
          calculationId={calculationId}
          weatherYear={phase.context.weatherYear}
          month={selected.month}
          day={selected.day}
        />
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
          <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
            <Fact label="Datum" value={formatStoredDayHeading(shown.weatherYear, shown.month, shown.day)} />
            <Fact label="PV-Erzeugung" value={formatQuantityWithUnit(totals.pvKwh, "kWh", 1)} />
            <Fact label="Gesamtverbrauch" value={formatQuantityWithUnit(totals.loadKwh, "kWh", 1)} />
            <Fact label="Speicherladung" value={formatQuantityWithUnit(totals.batteryChargeKwh, "kWh", 1)} />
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
          <div className="mt-5 min-w-0 border border-line-strong bg-surface">
            <EnergyDemo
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
        </>
      ) : null}
    </div>
  );
}

function socLabel(fraction: number, capacityKwh: number): string {
  return `${formatQuantityDe(fraction * 100, 1)} % · ${formatQuantityWithUnit(fraction * capacityKwh, "kWh", 1)}`;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="text-right font-mono tabular-nums text-ink">{value}</dd>
    </div>
  );
}
