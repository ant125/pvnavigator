"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { formatQuantityDe, formatQuantityWithUnit } from "@/lib/formatQuantityDe";
import {
  createStoredSolarSession,
  lookupStoredSolarDay,
  requestStoredSolarDay,
  solarRadiationShares,
  storedSolarCacheKey,
  type SolarRadiationShares,
  type StoredSolarDay,
  type StoredSolarSession,
} from "@/lib/storedSolarDay";
import { beginRequest, runLatest, watchRequest } from "@/lib/yearEnergyAnalysis";

type SolarRequest = {
  calculationId: string;
  weatherYear: number;
  month: number;
  day: number;
};

type SolarView = {
  request: SolarRequest;
  session: StoredSolarSession;
  status: "loading" | "ready" | "absent" | "error";
  solarDay: StoredSolarDay | null;
};

/**
 * Maps a request identity to the view it starts in. The session (cache and
 * absent flag) belongs to one calculation; the cache additionally belongs to
 * one weather year, because its keys are month and day only. The previous view
 * is never carried over into a different identity.
 */
function startView(previous: SolarView | null, request: SolarRequest): SolarView {
  let session: StoredSolarSession;
  if (!previous || previous.request.calculationId !== request.calculationId) {
    session = createStoredSolarSession();
  } else if (previous.request.weatherYear !== request.weatherYear) {
    session = { absent: previous.session.absent, cache: new Map() };
  } else {
    session = previous.session;
  }
  const lookup = lookupStoredSolarDay(session, request.month, request.day);
  if (lookup.action === "absent") {
    return { request, session, status: "absent", solarDay: null };
  }
  if (lookup.action === "cached") {
    return { request, session, status: "ready", solarDay: lookup.day };
  }
  return { request, session, status: "loading", solarDay: null };
}

function sameRequest(a: SolarRequest, b: SolarRequest): boolean {
  return (
    a.calculationId === b.calculationId &&
    a.weatherYear === b.weatherYear &&
    a.month === b.month &&
    a.day === b.day
  );
}

export function SolarConditions({
  calculationId,
  weatherYear,
  month,
  day,
}: {
  calculationId: string;
  weatherYear: number;
  month: number;
  day: number;
}) {
  const generation = useRef(0);
  const [stored, setStored] = useState<SolarView>(() =>
    startView(null, { calculationId, weatherYear, month, day }),
  );

  // The view is derived from the request identity during render, so no frame
  // ever shows data, an error or an absent note of a different identity.
  let view = stored;
  if (!sameRequest(stored.request, { calculationId, weatherYear, month, day })) {
    view = startView(stored, { calculationId, weatherYear, month, day });
    setStored(view);
  }
  const { status, solarDay } = view;
  const needsRequest = status === "loading";

  useEffect(() => {
    if (!needsRequest) return;
    const identity: SolarRequest = { calculationId, weatherYear, month, day };
    const request = beginRequest(generation);
    const settle = (change: (current: SolarView) => SolarView) =>
      setStored((current) => (sameRequest(current.request, identity) ? change(current) : current));
    watchRequest(
      runLatest(`solar:${calculationId}`, request.token, () =>
        requestStoredSolarDay(calculationId, { weatherYear, month, day }),
      ),
      (next) => {
        if (!request.isCurrent() || next.status === "stale" || next.status === "aborted") return;
        if (next.status === "missing") {
          settle((current) => ({
            ...current,
            session: { absent: true, cache: current.session.cache },
            status: "absent",
            solarDay: null,
          }));
          return;
        }
        if (next.status === "error") {
          settle((current) => ({ ...current, status: "error", solarDay: null }));
          return;
        }
        settle((current) => {
          const cache = new Map(current.session.cache);
          cache.set(storedSolarCacheKey(month, day), next.day);
          return {
            ...current,
            session: { absent: current.session.absent, cache },
            status: "ready",
            solarDay: next.day,
          };
        });
      },
      () => {
        if (!request.isCurrent()) return;
        settle((current) => ({ ...current, status: "error", solarDay: null }));
      },
    );
    return request.release;
  }, [calculationId, weatherYear, month, day, needsRequest]);

  if (status === "absent") {
    return (
      <p className="mt-3 text-xs leading-relaxed text-ink-muted" data-solar-status="absent">
        Für diesen Bericht sind keine Solarbedingungen gespeichert.
      </p>
    );
  }
  if (status === "error") {
    return (
      <p className="mt-3 text-xs leading-relaxed text-ink-muted" data-solar-status="error">
        Die Solarbedingungen für diesen Tag konnten nicht geladen werden.
      </p>
    );
  }
  const shown =
    solarDay &&
    solarDay.weatherYear === weatherYear &&
    solarDay.month === month &&
    solarDay.day === day
      ? solarDay
      : null;
  if (!shown) {
    return (
      <p className="mt-3 text-xs leading-relaxed text-ink-muted" data-solar-status="loading">
        Solarbedingungen werden geladen.
      </p>
    );
  }
  return <SolarConditionsPanel day={shown} />;
}

export function SolarConditionsPanel({ day }: { day: StoredSolarDay }) {
  const shares = solarRadiationShares(day);
  const direct = shares ? (day.directFractionPercent ?? shares.directPercent) : null;
  const diffuse = shares?.diffusePercent ?? null;
  return (
    <section
      className="mt-3 min-w-0 border border-line bg-surface px-3 py-2.5"
      aria-labelledby="solar-bedingungen"
      data-solar-status="ready"
      data-solar-date={day.date}
    >
      <h3 id="solar-bedingungen" className="text-sm font-medium text-ink">
        Solarbedingungen
      </h3>
      <div className="mt-2 space-y-1">
        <ShareRow
          icon={<SunMark />}
          label="Direktstrahlung"
          value={percentOrDash(direct)}
        />
        <ShareRow
          icon={<CloudMark />}
          label="Diffusstrahlung"
          value={percentOrDash(diffuse)}
        />
      </div>
      {shares ? <RadiationBar shares={shares} /> : null}
      <dl className="mt-2">
        <Fact
          label="Sonneneinstrahlung"
          hint="Horizontale Globalstrahlung auf die Erdoberfläche."
          value={quantityOrDash(day.globalKwhM2, "kWh/m²", 2)}
        />
        <Fact
          label="Temperatur tagsüber"
          value={quantityOrDash(day.daylightMeanTemperatureC, "°C", 1)}
        />
      </dl>
    </section>
  );
}

function RadiationBar({ shares }: { shares: SolarRadiationShares }) {
  const parts = [
    { key: "direct", label: "Direktstrahlung", percent: shares.directPercent, className: "bg-accent" },
    { key: "diffuse", label: "Diffusstrahlung", percent: shares.diffusePercent, className: "bg-warning" },
  ];
  if (shares.reflectedPercent > 0) {
    parts.push({
      key: "reflected",
      label: "Reflektierte Strahlung",
      percent: shares.reflectedPercent,
      className: "bg-line-strong",
    });
  }
  const label = parts
    .map((part) => `${part.label} ${formatQuantityDe(part.percent, 1)} Prozent`)
    .join(", ");
  return (
    <div
      className="mt-2 flex h-1.5 w-full overflow-hidden border border-line"
      role="img"
      aria-label={label}
    >
      {parts.map((part) => (
        <div key={part.key} className={part.className} style={{ flexGrow: part.percent }} />
      ))}
    </div>
  );
}

function ShareRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="inline-flex min-w-0 items-center gap-2 text-ink-secondary">
        {icon}
        {label}
      </span>
      <span className="font-mono text-sm tabular-nums text-ink">{value}</span>
    </div>
  );
}

function SunMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-accent"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="3.25" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" />
      </g>
    </svg>
  );
}

function CloudMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-warning"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M7.2 16.5h9.4a3.4 3.4 0 0 0 .3-6.8 4.6 4.6 0 0 0-8.8-1.3 3.2 3.2 0 0 0-.9 8.1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Fact({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5 text-sm">
      <dt className="text-ink-secondary" title={hint}>
        {label}
      </dt>
      <dd className="text-right font-mono tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function quantityOrDash(
  value: number | null,
  unit: string,
  fractionDigits: number,
): string {
  if (value === null) return "—";
  return formatQuantityWithUnit(value, unit, fractionDigits);
}

function percentOrDash(value: number | null): string {
  if (value === null) return "—";
  return `${formatQuantityDe(value, 1)} %`;
}
