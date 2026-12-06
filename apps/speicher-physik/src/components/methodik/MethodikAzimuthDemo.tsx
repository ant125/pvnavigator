"use client";

import { useId, useMemo, useState } from "react";

import { azimuthDemoDisplay } from "@/lib/methodik/azimuthDemoDisplay";

const PRESETS: readonly { label: string; deg: number }[] = [
  { label: "Nord", deg: 0 },
  { label: "Nordost", deg: 45 },
  { label: "Ost", deg: 90 },
  { label: "Südost", deg: 135 },
  { label: "Süd", deg: 180 },
  { label: "Südwest", deg: 225 },
  { label: "West", deg: 270 },
  { label: "Nordwest", deg: 315 },
];

function formatDeg(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  }).format(value);
}

export function MethodikAzimuthDemo() {
  const baseId = useId();
  const [azimuth, setAzimuth] = useState(180);
  const { geographicDeg, needleRotationDeg, pvgisAspectDeg } = useMemo(
    () => azimuthDemoDisplay(azimuth),
    [azimuth]
  );
  const isNorth =
    geographicDeg === 0 || geographicDeg === 360;

  return (
    <figure
      id="azimut-demo"
      className="my-6 border border-line bg-surface px-3 py-4 sm:px-5"
    >
      <figcaption className="methodik-kicker-muted">
        Interaktive Azimut-Umrechnung
      </figcaption>
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] lg:items-center">
        <div className="mx-auto w-full max-w-[14rem]">
          <svg
            viewBox="0 0 200 200"
            className="h-auto w-full"
            role="img"
            aria-label={`Geografischer Azimut ${geographicDeg} Grad, PVGIS-Azimut ${pvgisAspectDeg} Grad`}
          >
            <circle
              cx="100"
              cy="100"
              r="82"
              fill="var(--color-surface-muted)"
              stroke="var(--color-line)"
              strokeWidth="1"
            />
            <circle
              cx="100"
              cy="100"
              r="4"
              fill="var(--color-ink)"
            />
            {/* Cardinals outside the ring so the needle tip does not cover N. */}
            {(["N", "O", "S", "W"] as const).map((label, index) => {
              const angle = (index * 90 * Math.PI) / 180;
              const radius = label === "N" ? 96 : 94;
              const x = 100 + Math.sin(angle) * radius;
              const y = 100 - Math.cos(angle) * radius;
              return (
                <text
                  key={label}
                  x={x}
                  y={y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-[var(--color-ink-muted)] text-[11px] font-semibold"
                >
                  {label}
                </text>
              );
            })}
            <g transform={`rotate(${needleRotationDeg} 100 100)`}>
              <line
                x1="100"
                y1="100"
                x2="100"
                y2="34"
                stroke="var(--color-accent)"
                strokeWidth="3"
                strokeLinecap="square"
              />
              <polygon
                points="100,24 94,38 106,38"
                fill="var(--color-accent)"
              />
            </g>
          </svg>
        </div>
        <div className="space-y-4">
          <label htmlFor={`${baseId}-azimuth`} className="block">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink">Geografischer Azimut</span>
              <span className="methodik-metric text-sm tabular-nums text-ink">
                {geographicDeg}°
              </span>
            </span>
            <input
              id={`${baseId}-azimuth`}
              type="range"
              min={0}
              max={360}
              step={1}
              value={azimuth}
              onChange={(event) => setAzimuth(Number(event.target.value))}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.deg}
                type="button"
                className={`border px-2.5 py-1 text-xs ${
                  geographicDeg === preset.deg ||
                  (preset.deg === 0 && isNorth)
                    ? "border-accent bg-accent-soft text-accent-text"
                    : "border-line bg-surface text-ink-secondary hover:border-line-strong"
                }`}
                onClick={() => setAzimuth(preset.deg)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <dl className="space-y-2 border-t border-line-soft pt-3">
            <div className="flex justify-between gap-3 text-sm">
              <dt className="text-ink-secondary">Geografischer Azimut</dt>
              <dd className="methodik-metric tabular-nums text-ink">
                {geographicDeg}°
              </dd>
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <dt className="text-ink-secondary">PVGIS-Azimut</dt>
              <dd className="methodik-metric tabular-nums text-ink">
                {formatDeg(pvgisAspectDeg)}°
              </dd>
            </div>
          </dl>
          <p className="text-xs leading-relaxed text-ink-muted">
            Umrechnung mit derselben Funktion wie in der Produktionsphysik:
            α<sub>PVGIS</sub> = α<sub>geo</sub> − 180° nach Normierung auf
            [0°, 360°). Der Schieberegler erlaubt zusätzlich 360° als
            Anzeigeäquivalent zu Norden.
          </p>
        </div>
      </div>
    </figure>
  );
}
