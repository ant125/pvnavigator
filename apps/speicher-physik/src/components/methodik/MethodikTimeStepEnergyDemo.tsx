"use client";

import { useId, useState, type ReactNode } from "react";

import {
  TIME_STEP_ENERGY_DEFAULT_POWER_KW,
  TIME_STEP_ENERGY_POWER_MAX_KW,
  TIME_STEP_ENERGY_POWER_MIN_KW,
  TIME_STEP_ENERGY_POWER_STEP_KW,
  TIME_STEP_MINUTES,
  energyOfTimeStepKwh,
  formatDeNumber,
} from "@/lib/methodik/timeStepEnergy";

const VIEW_W = 360;
const VIEW_H = 214;
const PLOT_LEFT = 58;
const PLOT_RIGHT = 342;
const PLOT_TOP = 16;
const PLOT_BOTTOM = 164;
const Y_TICKS_KW = [0, 2, 4, 6, 8, 10] as const;
const X_TICKS_MIN = [0, 5, 10, 15] as const;

/**
 * Figure 2 of `/methodik/physikalisches-speichermodell`: energy within one
 * 15-minute step, E = P̄ · Δt, for a constant mean power.
 *
 * `equations[i]` is the server-rendered equation for power
 * `MIN + i · STEP`; it is passed in so that KaTeX stays out of the client
 * bundle. The energy shown comes from `energyOfTimeStepKwh` (production Δt).
 */
export function MethodikTimeStepEnergyDemo({
  equations,
  label,
  caption,
}: {
  equations: readonly ReactNode[];
  label: string;
  caption: ReactNode;
}) {
  const baseId = useId();
  const [powerKw, setPowerKw] = useState(TIME_STEP_ENERGY_DEFAULT_POWER_KW);

  const index = Math.round(
    (powerKw - TIME_STEP_ENERGY_POWER_MIN_KW) / TIME_STEP_ENERGY_POWER_STEP_KW
  );
  const energyKwh = energyOfTimeStepKwh(powerKw);
  const plotWidth = PLOT_RIGHT - PLOT_LEFT;
  const plotHeight = PLOT_BOTTOM - PLOT_TOP;
  const yOf = (kw: number) =>
    PLOT_BOTTOM - (kw / TIME_STEP_ENERGY_POWER_MAX_KW) * plotHeight;
  const xOf = (minute: number) =>
    PLOT_LEFT + (minute / TIME_STEP_MINUTES) * plotWidth;
  const barTop = yOf(powerKw);
  const barHeight = PLOT_BOTTOM - barTop;
  const energyText = `${formatDeNumber(energyKwh, 0, 3)} kWh`;
  const powerText = `${formatDeNumber(powerKw, 1)} kW`;
  const labelInside = barHeight >= 28;

  return (
    <figure id="abbildung-2" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Interaktives Beispiel: Energie innerhalb eines Zeitschritts
        </p>
        <label htmlFor={`${baseId}-power`} className="mt-4 block">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-ink">Mittlere Leistung</span>
            <span className="methodik-metric text-sm tabular-nums text-ink">
              {powerText}
            </span>
          </span>
          <input
            id={`${baseId}-power`}
            type="range"
            min={TIME_STEP_ENERGY_POWER_MIN_KW}
            max={TIME_STEP_ENERGY_POWER_MAX_KW}
            step={TIME_STEP_ENERGY_POWER_STEP_KW}
            value={powerKw}
            aria-valuetext={`${powerText}, Energie ${energyText}`}
            onChange={(event) => setPowerKw(Number(event.target.value))}
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
          />
        </label>

        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="mt-4 h-auto w-full"
          role="img"
          aria-label={`Leistung ${powerText} über ${TIME_STEP_MINUTES} Minuten ergibt eine Energie von ${energyText}`}
        >
          {Y_TICKS_KW.map((kw) => (
            <g key={kw}>
              <line
                x1={PLOT_LEFT}
                x2={PLOT_RIGHT}
                y1={yOf(kw)}
                y2={yOf(kw)}
                stroke="var(--color-line-soft)"
                strokeWidth={kw === 0 ? 0 : 1}
              />
              <text
                x={PLOT_LEFT - 6}
                y={yOf(kw) + 3.5}
                textAnchor="end"
                fontSize={12}
                fill="var(--color-ink-muted)"
                fontFamily="inherit"
              >
                {kw}
              </text>
            </g>
          ))}
          {powerKw > 0 ? (
            <rect
              x={PLOT_LEFT}
              y={barTop}
              width={plotWidth}
              height={barHeight}
              fill="var(--color-accent)"
              fillOpacity={0.2}
              stroke="var(--color-accent)"
              strokeWidth={1.5}
            />
          ) : null}
          <line
            x1={PLOT_LEFT}
            x2={PLOT_RIGHT}
            y1={PLOT_BOTTOM}
            y2={PLOT_BOTTOM}
            stroke="var(--color-line-strong)"
          />
          <line
            x1={PLOT_LEFT}
            x2={PLOT_LEFT}
            y1={PLOT_TOP}
            y2={PLOT_BOTTOM}
            stroke="var(--color-line-strong)"
          />
          {X_TICKS_MIN.map((minute) => (
            <g key={minute}>
              <line
                x1={xOf(minute)}
                x2={xOf(minute)}
                y1={PLOT_BOTTOM}
                y2={PLOT_BOTTOM + 4}
                stroke="var(--color-line-strong)"
              />
              <text
                x={xOf(minute)}
                y={PLOT_BOTTOM + 16}
                textAnchor="middle"
                fontSize={12}
                fill="var(--color-ink-muted)"
                fontFamily="inherit"
              >
                {minute}
              </text>
            </g>
          ))}
          <text
            x={(PLOT_LEFT + PLOT_RIGHT) / 2}
            y={VIEW_H - 8}
            textAnchor="middle"
            fontSize={12}
            fill="var(--color-ink-secondary)"
            fontFamily="inherit"
          >
            Zeit [min]
          </text>
          <text
            transform={`translate(13 ${(PLOT_TOP + PLOT_BOTTOM) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={12}
            fill="var(--color-ink-secondary)"
            fontFamily="inherit"
          >
            Leistung [kW]
          </text>
          <text
            x={(PLOT_LEFT + PLOT_RIGHT) / 2}
            y={labelInside ? barTop + barHeight / 2 + 4 : barTop - 6}
            textAnchor="middle"
            fontSize={14}
            fontWeight={600}
            fill="var(--color-ink)"
            fontFamily="inherit"
          >
            E = {energyText}
          </text>
        </svg>

        <div
          aria-live="polite"
          aria-atomic="true"
          className="mt-2 overflow-x-auto"
        >
          {equations[index]}
        </div>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
