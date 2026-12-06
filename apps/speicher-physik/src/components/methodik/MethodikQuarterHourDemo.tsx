"use client";

import { useId, useMemo, useState } from "react";

import {
  expandHourEnergyToQuarterHours,
  hourEnergyFromMeanPowerKw,
} from "@/lib/methodik/pvErzeugungQuarterHour";
import { formatPvErzeugungNumberDe } from "@/lib/methodik/pvErzeugungWeatherYears";

export function MethodikQuarterHourDemo() {
  const baseId = useId();
  const [powerKw, setPowerKw] = useState(4);
  const result = useMemo(() => {
    const hourEnergyKwh = hourEnergyFromMeanPowerKw(powerKw);
    const expanded = expandHourEnergyToQuarterHours(hourEnergyKwh);
    return { hourEnergyKwh, ...expanded };
  }, [powerKw]);

  const barMax = Math.max(result.hourEnergyKwh, 0.001);

  return (
    <figure
      id="viertelstunden-demo"
      className="my-6 border border-line bg-surface px-3 py-4 sm:px-5"
    >
      <figcaption className="methodik-kicker-muted">
        Interaktive Viertelstundenaufbereitung
      </figcaption>
      <label htmlFor={`${baseId}-power`} className="mt-4 block">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-ink">Mittlere PV-Leistung</span>
          <span className="methodik-metric text-sm tabular-nums text-ink">
            {formatPvErzeugungNumberDe(powerKw, 1)} kW
          </span>
        </span>
        <input
          id={`${baseId}-power`}
          type="range"
          min={0}
          max={12}
          step={0.5}
          value={powerKw}
          onChange={(event) => setPowerKw(Number(event.target.value))}
          className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
        />
      </label>

      <dl className="mt-4 grid gap-2 sm:grid-cols-2">
        <div className="flex justify-between gap-3 border-b border-line-soft py-1.5 text-sm">
          <dt className="text-ink-secondary">Stundenenergie</dt>
          <dd className="methodik-metric tabular-nums text-ink">
            {formatPvErzeugungNumberDe(result.hourEnergyKwh, 3)} kWh
          </dd>
        </div>
        <div className="flex justify-between gap-3 border-b border-line-soft py-1.5 text-sm">
          <dt className="text-ink-secondary">Summe Viertelstunden</dt>
          <dd className="methodik-metric tabular-nums text-ink">
            {formatPvErzeugungNumberDe(result.sumKwh, 3)} kWh
          </dd>
        </div>
        <div className="flex justify-between gap-3 border-b border-line-soft py-1.5 text-sm sm:col-span-2">
          <dt className="text-ink-secondary">Energiedifferenz</dt>
          <dd className="methodik-metric tabular-nums text-ink">
            {formatPvErzeugungNumberDe(result.differenceKwh, 6)} kWh
          </dd>
        </div>
      </dl>

      <svg
        viewBox="0 0 360 160"
        className="mt-5 h-auto w-full"
        role="img"
        aria-label="Vier gleiche Viertelstundenenergien"
      >
        {result.quartersKwh.map((value, index) => {
          const height = (value / barMax) * 100;
          const x = 28 + index * 80;
          const y = 120 - height;
          return (
            <g key={index}>
              <rect
                x={x}
                y={y}
                width="56"
                height={Math.max(height, 0)}
                fill="var(--color-accent)"
              />
              <text
                x={x + 28}
                y={y - 8}
                textAnchor="middle"
                className="fill-[var(--color-ink)] text-[11px]"
              >
                {formatPvErzeugungNumberDe(value, 2)} kWh
              </text>
              <text
                x={x + 28}
                y={138}
                textAnchor="middle"
                className="fill-[var(--color-ink-muted)] text-[11px]"
              >
                {index + 1}. ¼h
              </text>
            </g>
          );
        })}
        <text
          x="180"
          y="156"
          textAnchor="middle"
          className="fill-[var(--color-ink-muted)] text-[10px]"
        >
          Energie je Viertelstundenintervall
        </text>
      </svg>
      <p className="mt-3 text-xs leading-relaxed text-ink-muted">
        Gleichmäßige Verteilung der Stundenenergie auf vier
        Viertelstundenintervalle. Die Energiemenge bleibt erhalten; zusätzliche
        meteorologische Informationen werden nicht erzeugt.
      </p>
    </figure>
  );
}
