"use client";

import { useId, useState, type ReactNode } from "react";

import {
  SELF_DISCHARGE_CHART,
  selfDischargeModel,
  selfDischargeRetention,
  selfDischargeState,
} from "@/lib/methodik/speichermodellBattery";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

/**
 * Abbildung 7 of `/methodik/physikalisches-speichermodell`: retention curve
 * of the modelled self-discharge of an isolated storage,
 * E(m) = E₀ · (1 − r_m)^m, with r_m from the production battery spec.
 *
 * Only the initial energy and the observation period are adjustable; the
 * monthly rate is fixed. No charging, discharging, auxiliary load or reserve
 * maintenance is part of the example. The chart axes are fixed (0–24 months,
 * 0–100 %) so that the small effect stays visible in true proportion.
 */

const VIEW_W = 460;
const VIEW_H = 300;
const LEFT = 52;
const RIGHT = 440;
const TOP = 16;
const BOTTOM = 238;
const X_TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
const Y_TICKS = [0, 20, 40, 60, 80, 100];
const CURVE_STEP_MONTHS = 0.25;

const INK = "var(--color-ink)";
const INK_SECONDARY = "var(--color-ink-secondary)";
const INK_MUTED = "var(--color-ink-muted)";
const LINE = "var(--color-line-strong)";
const LINE_SOFT = "var(--color-line-soft)";
const SURFACE = "var(--color-surface)";
const ACCENT = "var(--color-accent)";

const xOf = (months: number) =>
  LEFT + (months / SELF_DISCHARGE_CHART.axisMonths) * (RIGHT - LEFT);
const yOf = (percent: number) => BOTTOM - (percent / 100) * (BOTTOM - TOP);

function curvePoints(untilMonths: number): string {
  const points: string[] = [];
  for (let m = 0; m < untilMonths; m += CURVE_STEP_MONTHS) {
    points.push(`${xOf(m).toFixed(2)},${yOf(selfDischargeRetention(m) * 100).toFixed(2)}`);
  }
  points.push(
    `${xOf(untilMonths).toFixed(2)},${yOf(selfDischargeRetention(untilMonths) * 100).toFixed(2)}`
  );
  return points.join(" ");
}

export function MethodikSelfDischargeChart({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const baseId = useId();
  const [initialKwh, setInitialKwh] = useState<number>(SELF_DISCHARGE_CHART.energyDefaultKwh);
  const [months, setMonths] = useState<number>(SELF_DISCHARGE_CHART.monthsDefault);

  const { monthlyRate } = selfDischargeModel();
  const state = selfDischargeState(initialKwh, months);
  const percent = state.remainingShare * 100;
  const kwh = (value: number) => `${formatDeNumber(value, 3)} kWh`;
  const base = formatDeNumber(1 - monthlyRate, 2);
  const rateText = `${formatDeNumber(monthlyRate * 100, 0, 2)} %`;

  const px = xOf(months);
  const py = yOf(percent);
  const labelX = Math.min(Math.max(px, LEFT + 34), RIGHT - 34);
  const summary =
    `Nach ${months} ${months === 1 ? "Monat" : "Monaten"} verbleiben von ${kwh(initialKwh)} ` +
    `${kwh(state.remainingKwh)} (${formatDeNumber(percent, 2)} %). Energieverlust ${kwh(state.lossKwh)}.`;

  return (
    <figure id="abbildung-7" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Interaktives Beispiel: Selbstentladung eines isolierten Speichers
        </p>

        <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <label htmlFor={`${baseId}-energy`} className="block">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink">Anfänglicher Energieinhalt</span>
              <span className="methodik-metric text-sm tabular-nums text-ink">
                {formatDeNumber(initialKwh, 0)}&nbsp;kWh
              </span>
            </span>
            <input
              id={`${baseId}-energy`}
              type="range"
              min={SELF_DISCHARGE_CHART.energyMinKwh}
              max={SELF_DISCHARGE_CHART.energyMaxKwh}
              step={SELF_DISCHARGE_CHART.energyStepKwh}
              value={initialKwh}
              aria-valuetext={`${formatDeNumber(initialKwh, 0)} Kilowattstunden`}
              onChange={(event) => setInitialKwh(Number(event.target.value))}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
            />
            <span className="mt-1 flex justify-between text-xs text-ink-muted">
              <span>{SELF_DISCHARGE_CHART.energyMinKwh}&nbsp;kWh</span>
              <span>{SELF_DISCHARGE_CHART.energyMaxKwh}&nbsp;kWh</span>
            </span>
          </label>
          <label htmlFor={`${baseId}-months`} className="block">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink">Betrachtungszeitraum</span>
              <span className="methodik-metric text-sm tabular-nums text-ink">
                {months}&nbsp;{months === 1 ? "Monat" : "Monate"}
              </span>
            </span>
            <input
              id={`${baseId}-months`}
              type="range"
              min={SELF_DISCHARGE_CHART.monthsMin}
              max={SELF_DISCHARGE_CHART.monthsMax}
              step={1}
              value={months}
              aria-valuetext={`${months} ${months === 1 ? "Monat" : "Monate"}`}
              onChange={(event) => setMonths(Number(event.target.value))}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
            />
            <span className="mt-1 flex justify-between text-xs text-ink-muted">
              <span>{SELF_DISCHARGE_CHART.monthsMin}&nbsp;Monat</span>
              <span>{SELF_DISCHARGE_CHART.monthsMax}&nbsp;Monate</span>
            </span>
          </label>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
          Monatliche Selbstentladungsrate:{" "}
          <span className="methodik-metric tabular-nums text-ink">{rateText}</span>{" "}
          je mittlerem Modellmonat (fest, Parameter des Batteriemodells; nicht
          einstellbar).
        </p>

        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label={`Exponentielle Restenergiekurve der Selbstentladung. ${summary}`}
          className="mx-auto mt-4 block h-auto w-full max-w-[36rem]"
        >
          {Y_TICKS.map((tick) => (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={RIGHT}
                y1={yOf(tick)}
                y2={yOf(tick)}
                stroke={LINE_SOFT}
                strokeWidth={tick === 0 ? 0 : 1}
              />
              <text
                x={LEFT - 8}
                y={yOf(tick) + 4.5}
                textAnchor="end"
                fontSize={14.5}
                fill={INK_MUTED}
                fontFamily="inherit"
              >
                {tick}
              </text>
            </g>
          ))}

          {/* selected observation period */}
          <rect
            x={xOf(0)}
            y={TOP}
            width={px - xOf(0)}
            height={BOTTOM - TOP}
            fill={ACCENT}
            fillOpacity={0.09}
          />

          <line x1={LEFT} x2={RIGHT} y1={BOTTOM} y2={BOTTOM} stroke={LINE} />
          <line x1={LEFT} x2={LEFT} y1={TOP} y2={BOTTOM} stroke={LINE} />
          {X_TICKS.map((tick) => (
            <g key={tick}>
              <line x1={xOf(tick)} x2={xOf(tick)} y1={BOTTOM} y2={BOTTOM + 4} stroke={LINE} />
              <text
                x={xOf(tick)}
                y={BOTTOM + 19}
                textAnchor="middle"
                fontSize={14.5}
                fill={INK_MUTED}
                fontFamily="inherit"
              >
                {tick}
              </text>
            </g>
          ))}
          <text
            x={(LEFT + RIGHT) / 2}
            y={BOTTOM + 42}
            textAnchor="middle"
            fontSize={14.5}
            fill={INK_SECONDARY}
            fontFamily="inherit"
          >
            Speicherdauer [Monate]
          </text>
          <text
            transform={`translate(14 ${(TOP + BOTTOM) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={14.5}
            fill={INK_SECONDARY}
            fontFamily="inherit"
          >
            Verbleibender Energieanteil [%]
          </text>

          {/* full curve (muted) and the selected period (accent) */}
          <polyline
            points={curvePoints(SELF_DISCHARGE_CHART.axisMonths)}
            fill="none"
            stroke={INK_MUTED}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <polyline
            points={curvePoints(months)}
            fill="none"
            stroke={ACCENT}
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* guides and marker at the selected point */}
          <line
            x1={px}
            x2={px}
            y1={py}
            y2={BOTTOM}
            stroke={ACCENT}
            strokeWidth={1}
            strokeDasharray="4 3"
          />
          <line
            x1={LEFT}
            x2={px}
            y1={py}
            y2={py}
            stroke={ACCENT}
            strokeWidth={1}
            strokeDasharray="4 3"
          />
          <circle cx={px} cy={py} r={5} fill={ACCENT} stroke={SURFACE} strokeWidth={1.5} />
          <text
            x={labelX}
            y={py + 24}
            textAnchor="middle"
            fontSize={14}
            fontWeight={600}
            fill={INK}
            fontFamily="inherit"
            stroke={SURFACE}
            strokeWidth={4}
            paintOrder="stroke"
            strokeLinejoin="round"
          >
            {formatDeNumber(percent, 1)} %
          </text>
        </svg>

        <dl
          aria-live="polite"
          aria-atomic="true"
          className="mt-3 grid gap-x-6 gap-y-3 border-t border-line-soft pt-3 sm:grid-cols-3"
        >
          <div className="min-w-0">
            <dt className="text-xs leading-snug text-ink-muted">Verbleibender Energieinhalt</dt>
            <dd className="methodik-metric mt-0.5 text-lg tabular-nums tracking-tight">
              {kwh(state.remainingKwh)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs leading-snug text-ink-muted">Energieverlust durch Selbstentladung</dt>
            <dd className="methodik-metric mt-0.5 text-lg tabular-nums tracking-tight">
              {kwh(state.lossKwh)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs leading-snug text-ink-muted">Verbleibender Anteil</dt>
            <dd className="methodik-metric mt-0.5 text-lg tabular-nums tracking-tight">
              {formatDeNumber(percent, 2)}&nbsp;%
            </dd>
          </div>
        </dl>
        <p className="methodik-metric mt-3 overflow-x-auto text-sm tabular-nums text-ink">
          E({months}) = E<sub>0</sub> · {base}
          <sup>{months}</sup> = {formatDeNumber(initialKwh, 3)}&nbsp;kWh · {base}
          <sup>{months}</sup> = {kwh(state.remainingKwh)}
        </p>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
