"use client";

import { useState, type PointerEvent, type ReactNode } from "react";

import type { C250Interannual } from "@/lib/methodik/c250Study";
import { interannualStatistics } from "@/lib/methodik/c250StudyDisplay";
import { formatDeNumber } from "@/lib/methodik/formatDe";

import { CHART, HALO, MethodikFigureShell } from "./MethodikFigureShell";
import { MethodikMetricCards } from "./MethodikMetricCards";
import { useElementSize } from "./useElementSize";

/**
 * Abbildung 4 of `/methodik/technische-speicherdimensionierung`: the 15 annual
 * values of one configuration at its technical limit. The years are not
 * connected: they are independent simulations, not consecutive operating or
 * ageing years. Circle = threshold reached, hollow triangle = below.
 */

const Y_MIN = 230;
const Y_MAX = 270;
const Y_TICKS = [230, 240, 250, 260, 270];
const BELOW_COLOR = "var(--color-warning)";
const MEAN_COLOR = "var(--color-chart-line)";

function YearMarker({ below, x, y }: { below: boolean; x: number; y: number }) {
  return below ? (
    <path
      d={`M${x} ${y + 6.5}L${x + 6} ${y - 4.5}H${x - 6}Z`}
      fill={CHART.surface}
      stroke={BELOW_COLOR}
      strokeWidth={2}
      strokeLinejoin="round"
    />
  ) : (
    <circle cx={x} cy={y} r={5.5} fill={CHART.accent} stroke={CHART.surface} strokeWidth={1} />
  );
}

export function MethodikInterannualFigure({
  study,
  label,
  caption,
}: {
  study: C250Interannual;
  label: string;
  caption: ReactNode;
}) {
  const { weatherYears: years, annualCycles: values, thresholdCyclesPerYear: threshold } = study;
  const stats = interannualStatistics(study);
  const [index, setIndex] = useState(0);
  const [frameRef, { width, height }] = useElementSize<HTMLDivElement>({ width: 640, height: 368 });

  const narrow = width < 480;
  const left = 50;
  const right = width - (narrow ? 4 : 92);
  const top = 14;
  const bottom = height - (narrow ? 62 : 48);
  const slot = (right - left) / years.length;
  const xOf = (i: number) => left + slot * (i + 0.5);
  const yOf = (cycles: number) => bottom - ((cycles - Y_MIN) / (Y_MAX - Y_MIN)) * (bottom - top);
  const isBelow = (i: number) => values[i] < threshold;
  const classOf = (i: number) =>
    isBelow(i) ? "unterhalb des Schwellenwerts" : "Schwellenwert erreicht";
  const readout = `Wetterjahr ${years[index]}: ${formatDeNumber(values[index], 2)} äquivalente DC-Vollzyklen pro Jahr, ${classOf(index)}`;

  function inspect(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    setIndex(Math.min(years.length - 1, Math.max(0, Math.floor((x - left) / slot))));
  }

  const title = "Wetterjahresabhängige Schwankungen der Speicherauslastung";
  const description =
    `Konfiguration ${study.configurationId} bei ${study.capacityKwh} kWh. ` +
    years.map((year, i) => `${year}: ${formatDeNumber(values[i], 2)}`).join("; ") +
    `. Schwellenwert ${formatDeNumber(threshold, 2)}, Mittelwert ${formatDeNumber(stats.mean, 2)}. ` +
    `${stats.belowThreshold} von ${years.length} Wetterjahren liegen unterhalb des Schwellenwerts.`;

  return (
    <MethodikFigureShell id="abbildung-4" kicker={title} label={label} caption={caption}>
      <p className="mt-3 text-sm text-ink">
        <span className="text-ink-secondary">Ausgewählt: </span>
        <span className="font-semibold tabular-nums">{readout}</span>
      </p>
      <div ref={frameRef} className="mt-2 h-80 w-full sm:h-[23rem]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-labelledby="abbildung-4-title abbildung-4-desc"
          className="block h-full w-full touch-pan-y select-none"
          fontFamily="inherit"
          fontSize={12}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse") inspect(event);
          }}
          onPointerUp={inspect}
        >
          <title id="abbildung-4-title">{title}</title>
          <desc id="abbildung-4-desc">{description}</desc>

          <rect x={xOf(index) - slot / 2} y={top} width={slot} height={bottom - top} fill={CHART.surfaceMuted} />
          {Y_TICKS.map((tick) => (
            <g key={tick}>
              {tick === threshold ? null : (
                <line x1={left} x2={right} y1={yOf(tick)} y2={yOf(tick)} stroke={CHART.lineSoft} />
              )}
              <text x={left - 7} y={yOf(tick) + 4} textAnchor="end" fill={CHART.inkMuted}>
                {tick}
              </text>
            </g>
          ))}
          <line x1={left} x2={right} y1={bottom} y2={bottom} stroke={CHART.line} />

          {years.map((year, i) => (
            <line
              key={year}
              x1={xOf(i)}
              x2={xOf(i)}
              y1={yOf(threshold)}
              y2={yOf(values[i])}
              stroke={CHART.line}
              strokeOpacity={0.6}
            />
          ))}
          <line x1={left} x2={right} y1={yOf(stats.mean)} y2={yOf(stats.mean)} stroke={MEAN_COLOR} strokeWidth={1.75} />
          <line
            x1={left}
            x2={right}
            y1={yOf(threshold)}
            y2={yOf(threshold)}
            stroke={CHART.ink}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          {narrow ? null : (
            <>
              <text x={right + 6} y={yOf(stats.mean) - 17} fontWeight={600} fill={MEAN_COLOR}>
                <tspan x={right + 6}>Mittelwert</tspan>
                <tspan x={right + 6} dy={14}>{formatDeNumber(stats.mean, 2)}</tspan>
              </text>
              <text x={right + 6} y={yOf(threshold) + 13} fontWeight={600} fill={CHART.ink}>
                <tspan x={right + 6}>Schwellenwert</tspan>
                <tspan x={right + 6} dy={14}>{formatDeNumber(threshold, 2)}</tspan>
              </text>
            </>
          )}

          {years.map((year, i) => (
            <g key={year} data-year={year} data-below={isBelow(i)}>
              <YearMarker below={isBelow(i)} x={xOf(i)} y={yOf(values[i])} />
              <text
                transform={
                  narrow
                    ? `translate(${xOf(i) + 4} ${bottom + 8}) rotate(-90)`
                    : `translate(${xOf(i)} ${bottom + 18})`
                }
                textAnchor={narrow ? "end" : "middle"}
                fontWeight={i === index ? 700 : 400}
                fill={i === index ? CHART.ink : CHART.inkMuted}
              >
                {year}
              </text>
            </g>
          ))}
          <text
            x={xOf(index)}
            y={yOf(values[index]) + (isBelow(index) ? 22 : -12)}
            textAnchor="middle"
            fontWeight={700}
            fill={CHART.ink}
            {...HALO}
          >
            {formatDeNumber(values[index], 2)}
          </text>

          <text x={(left + right) / 2} y={height - 8} textAnchor="middle" fontSize={13} fill={CHART.inkSecondary}>
            Historisches Wetterjahr
          </text>
          <text
            transform={`translate(15 ${(top + bottom) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={13}
            fill={CHART.inkSecondary}
          >
            Äquivalente DC-Vollzyklen pro Jahr
          </text>
        </svg>
      </div>

      <ul className="mt-3 flex flex-col gap-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
        <li className="inline-flex items-center gap-1.5">
          <svg width={14} height={14} className="shrink-0" aria-hidden="true">
            <YearMarker below={false} x={7} y={7} />
          </svg>
          Schwellenwert erreicht ({stats.atLeastThreshold} Wetterjahre)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <svg width={14} height={14} className="shrink-0" aria-hidden="true">
            <YearMarker below x={7} y={6} />
          </svg>
          Unterhalb des Schwellenwerts ({stats.belowThreshold} Wetterjahre)
        </li>
        {/* Narrow screens: the line labels move from the margin into the legend. */}
        <li className={narrow ? "inline-flex items-center gap-1.5" : "hidden"}>
          <svg width={24} height={14} className="shrink-0" aria-hidden="true">
            <line x1={0} x2={24} y1={7} y2={7} stroke={MEAN_COLOR} strokeWidth={1.75} />
          </svg>
          Mittelwert: {formatDeNumber(stats.mean, 2)}
        </li>
        <li className={narrow ? "inline-flex items-center gap-1.5" : "hidden"}>
          <svg width={24} height={14} className="shrink-0" aria-hidden="true">
            <line x1={0} x2={24} y1={7} y2={7} stroke={CHART.ink} strokeWidth={1.5} strokeDasharray="6 4" />
          </svg>
          Schwellenwert: {formatDeNumber(threshold, 2)}
        </li>
        <li>
          Achsenausschnitt: {Y_MIN} bis {Y_MAX} Vollzyklen pro Jahr
        </li>
      </ul>

      <label className="mt-4 block border-t border-line-soft pt-4 text-sm text-ink">
        <span className="flex items-baseline justify-between gap-3">
          Wetterjahr auswählen
          <span className="methodik-metric text-sm">{years[index]}</span>
        </span>
        <input
          type="range"
          min={years[0]}
          max={years[years.length - 1]}
          step={1}
          value={years[index]}
          aria-valuetext={`${years[index]}, ${formatDeNumber(values[index], 2)} Vollzyklen, ${classOf(index)}`}
          onChange={(event) => setIndex(years.indexOf(Number(event.target.value)))}
          className="mt-1.5 h-11 w-full cursor-pointer accent-[var(--color-accent)]"
        />
      </label>

      <MethodikMetricCards
        ariaLabel="Kennzahlen der 15 Wetterjahre"
        items={[
          { label: "Mittlere jährliche Zyklenzahl", value: formatDeNumber(stats.mean, 2) },
          { label: "Niedrigster Jahreswert", value: formatDeNumber(stats.min, 2) },
          { label: "Höchster Jahreswert", value: formatDeNumber(stats.max, 2) },
          {
            label: "Wetterjahre unterhalb des Schwellenwerts",
            value: `${stats.belowThreshold} von ${years.length}`,
          },
        ]}
      />
      <p className="methodik-body mt-4">
        Die dargestellte Systemkonfiguration erreicht im Mittel der 15
        untersuchten Wetterjahre 250,82 äquivalente DC-Vollzyklen pro Jahr. In
        acht einzelnen Wetterjahren wird der technische Schwellenwert von 250
        Vollzyklen unterschritten.
      </p>

      <details className="mt-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-accent-text">
          Alle 15 Jahreswerte als Tabelle
        </summary>
        <table className="mt-1 w-full border-collapse text-sm">
          <caption className="sr-only">
            Jährliche äquivalente DC-Vollzyklen der Konfiguration G96 bei 15&nbsp;kWh
          </caption>
          <thead>
            <tr className="border-b border-line bg-surface-muted text-xs text-ink">
              <th scope="col" className="px-2 py-2 text-left font-semibold">Wetterjahr</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">DC-Vollzyklen</th>
              <th scope="col" className="px-2 py-2 text-left font-semibold">Einordnung</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year, i) => (
              <tr key={year} className="border-b border-line-soft">
                <th scope="row" className="px-2 py-1.5 text-left font-medium text-ink">{year}</th>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums text-ink-secondary">
                  {formatDeNumber(values[i], 2)}
                </td>
                <td className="px-2 py-1.5 text-ink-secondary">{classOf(i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </MethodikFigureShell>
  );
}
