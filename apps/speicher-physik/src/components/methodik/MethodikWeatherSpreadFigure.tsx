import type { ReactNode } from "react";

import { WEATHER_YEAR_SPREAD } from "@/lib/methodik/speichermodellValidation";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

import { CHART, HALO, MethodikFigureShell } from "./MethodikFigureShell";

/**
 * Abbildung 15 of `/methodik/physikalisches-speichermodell`: span and mean of
 * the annual DC cycle count in scenario E at 8 kWh (own investigation,
 * battery model 1.2.0) against the threshold of 250 cycles per year.
 *
 * Only the documented minimum, maximum and mean are drawn. The individual
 * annual values are not shown: no curve is drawn without the archived
 * series.
 */

const VIEW_W = 460;
const VIEW_H = 168;
const LEFT = 30;
const RIGHT = 436;
const X_MIN = 230;
const X_MAX = 270;
const TICKS = [230, 240, 250, 260, 270];
const BAR_Y = 76;
const AXIS_Y = 118;

const xOf = (cycles: number) => LEFT + ((cycles - X_MIN) / (X_MAX - X_MIN)) * (RIGHT - LEFT);

export function MethodikWeatherSpreadFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const s = WEATHER_YEAR_SPREAD;
  const title = "Spannweite und Mittelwert der jährlichen DC-Zyklenzahl in Szenario E";
  const description =
    `Szenario ${s.scenario}, ${s.capacityKwh} kWh nutzbare Speicherkapazität, Batteriemodell 1.2.0: ` +
    `Minimum rund ${s.minCyclesPerYear}, Maximum rund ${s.maxCyclesPerYear}, Mittelwert ${formatDeNumber(s.meanCyclesPerYear, 1)} Zyklen pro Jahr. ` +
    `Technischer Schwellenwert ${s.thresholdCyclesPerYear} Zyklen pro Jahr. ` +
    `${s.yearsBelowThreshold} von ${s.weatherYears} Wetterjahren liegen unterhalb des Schwellenwerts. Einzelne Jahreswerte sind nicht dargestellt.`;

  return (
    <MethodikFigureShell
      id="abbildung-15"
      kicker={`Szenario ${s.scenario}, ${s.capacityKwh} kWh nutzbare Speicherkapazität · Batteriemodell 1.2.0`}
      label={label}
      caption={caption}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-labelledby="abb15-title abb15-desc"
        className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
      >
        <title id="abb15-title">{title}</title>
        <desc id="abb15-desc">{description}</desc>

        {TICKS.map((tick) => (
          <g key={tick}>
            <line x1={xOf(tick)} x2={xOf(tick)} y1={28} y2={AXIS_Y} stroke={CHART.lineSoft} />
            <line x1={xOf(tick)} x2={xOf(tick)} y1={AXIS_Y} y2={AXIS_Y + 4} stroke={CHART.line} />
            <text
              x={xOf(tick)}
              y={AXIS_Y + 19}
              textAnchor="middle"
              fontSize={14}
              fill={CHART.inkMuted}
              fontFamily="inherit"
            >
              {tick}
            </text>
          </g>
        ))}
        <line x1={LEFT} x2={RIGHT} y1={AXIS_Y} y2={AXIS_Y} stroke={CHART.line} />
        <text
          x={(LEFT + RIGHT) / 2}
          y={AXIS_Y + 40}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.inkSecondary}
          fontFamily="inherit"
        >
          Äquivalente DC-Vollzyklen pro Jahr
        </text>

        {/* threshold */}
        <line
          x1={xOf(s.thresholdCyclesPerYear)}
          x2={xOf(s.thresholdCyclesPerYear)}
          y1={28}
          y2={AXIS_Y}
          stroke={CHART.accent}
          strokeWidth={1.8}
          strokeDasharray="5 4"
        />
        <text
          x={xOf(s.thresholdCyclesPerYear) - 7}
          y={22}
          textAnchor="end"
          fontSize={14}
          fontWeight={600}
          fill={CHART.accent}
          fontFamily="inherit"
          {...HALO}
        >
          Schwellenwert {s.thresholdCyclesPerYear}
        </text>

        {/* min–max range of the 15 weather years */}
        <line
          x1={xOf(s.minCyclesPerYear)}
          x2={xOf(s.maxCyclesPerYear)}
          y1={BAR_Y}
          y2={BAR_Y}
          stroke={CHART.inkSecondary}
          strokeWidth={3}
        />
        <line x1={xOf(s.minCyclesPerYear)} x2={xOf(s.minCyclesPerYear)} y1={BAR_Y - 8} y2={BAR_Y + 8} stroke={CHART.inkSecondary} strokeWidth={2.5} />
        <line x1={xOf(s.maxCyclesPerYear)} x2={xOf(s.maxCyclesPerYear)} y1={BAR_Y - 8} y2={BAR_Y + 8} stroke={CHART.inkSecondary} strokeWidth={2.5} />
        <text
          x={xOf(s.minCyclesPerYear)}
          y={BAR_Y + 26}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.ink}
          fontFamily="inherit"
          {...HALO}
        >
          ≈ {s.minCyclesPerYear}
        </text>
        <text
          x={xOf(s.maxCyclesPerYear)}
          y={BAR_Y + 26}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.ink}
          fontFamily="inherit"
          {...HALO}
        >
          ≈ {s.maxCyclesPerYear}
        </text>
        {/* mean */}
        <circle cx={xOf(s.meanCyclesPerYear)} cy={BAR_Y} r={6} fill={CHART.ink} stroke={CHART.surface} strokeWidth={1.5} />
        <text
          x={xOf(s.meanCyclesPerYear) + 10}
          y={BAR_Y - 14}
          textAnchor="start"
          fontSize={14}
          fontWeight={600}
          fill={CHART.ink}
          fontFamily="inherit"
          {...HALO}
        >
          Mittelwert {formatDeNumber(s.meanCyclesPerYear, 1)}
        </text>
      </svg>

      <ul className="mx-auto mt-3 flex max-w-[36rem] flex-col gap-y-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
        <li className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-6 shrink-0 border-x-2 border-ink-secondary"
            aria-hidden="true"
            style={{
              backgroundImage: "linear-gradient(var(--color-ink-secondary), var(--color-ink-secondary))",
              backgroundSize: "100% 2px",
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat",
            }}
          />
          Spannweite der {s.weatherYears} Wetterjahre (Minimum bis Maximum)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-ink" aria-hidden="true" />
          Mittelwert
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0 w-6 shrink-0 border-t-2 border-dashed border-accent" aria-hidden="true" />
          Technischer Schwellenwert
        </li>
      </ul>
      <p className="mx-auto mt-2 max-w-[36rem] text-sm font-semibold leading-relaxed text-ink">
        {s.yearsBelowThreshold} von {s.weatherYears} Wetterjahren unterhalb des
        Schwellenwerts
      </p>
      <p className="mx-auto mt-1 max-w-[36rem] text-xs leading-relaxed text-ink-secondary">
        Dargestellt sind nur Minimum, Maximum und Mittelwert. Die Werte der
        einzelnen Wetterjahre sind nicht abgebildet.
      </p>
    </MethodikFigureShell>
  );
}
