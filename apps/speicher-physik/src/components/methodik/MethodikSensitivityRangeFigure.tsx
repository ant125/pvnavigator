import type { ReactNode } from "react";

import {
  SENSITIVITY_RANGES,
  type SensitivityRange,
} from "@/lib/methodik/speichermodellValidation";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

import { CHART, HALO, MethodikFigureShell } from "./MethodikFigureShell";

/**
 * Abbildung 13 of `/methodik/physikalisches-speichermodell`: change ΔC* of
 * the interpolated technical capacity limit for selected parameter
 * variations (own sensitivity analysis, battery model 1.2.0).
 *
 * Two kinds of bars are drawn differently on purpose:
 *  - solid bars: smallest and largest ΔC* that was observed;
 *  - dashed envelopes labelled "maximaler Betrag": only an absolute bound is
 *    documented, so the symmetric envelope −b … +b does not claim that both
 *    extremes occurred.
 * The ranges are no statistical confidence intervals. The envelopes are drawn
 * to scale; the bounds 0,03 and 0,01 kWh are therefore close to the zero line.
 */

const VIEW_W = 460;
const LEFT = 26;
const RIGHT = 438;
const X_MIN = -1.4;
const X_MAX = 0.8;
const TICKS = [-1.2, -0.8, -0.4, 0, 0.4, 0.8];
const FIRST_ROW = 12;
const AXIS_GAP = 10;

const xOf = (kwh: number) => LEFT + ((kwh - X_MIN) / (X_MAX - X_MIN)) * (RIGHT - LEFT);
const signed = (v: number, digits = 2) =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatDeNumber(Math.abs(v), digits)}`;

/** Row height: title and bar, plus one note line per bound and per outlier. */
function rowHeight(range: SensitivityRange): number {
  return 48 + (range.kind === "bound" ? 20 : 0) + (range.outlierKwh !== undefined ? 17 : 0);
}

function describe(range: SensitivityRange): string {
  if (range.kind === "observed") {
    return `${range.label}: ${signed(range.minKwh ?? 0)} bis ${signed(range.maxKwh ?? 0)} kWh (beobachteter Bereich)`;
  }
  const bound = `${range.strict ? "kleiner als " : ""}${formatDeNumber(range.boundKwh ?? 0, 2)}`;
  const outlier =
    range.outlierKwh !== undefined
      ? `; eine Ausnahme bei ${signed(range.outlierKwh)} kWh (${range.outlierNote})`
      : "";
  return `${range.label}: maximaler Betrag ${bound} kWh (Hüllkurve, nicht beide Extremwerte belegt)${outlier}`;
}

export function MethodikSensitivityRangeFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const rowTops = SENSITIVITY_RANGES.reduce<number[]>((tops, range, i) => {
    tops.push(i === 0 ? FIRST_ROW : tops[i - 1] + rowHeight(SENSITIVITY_RANGES[i - 1]));
    return tops;
  }, []);
  const axisY =
    rowTops[rowTops.length - 1] + rowHeight(SENSITIVITY_RANGES[SENSITIVITY_RANGES.length - 1]) + AXIS_GAP;
  const viewH = axisY + 52;
  const title = "Änderung der interpolierten technischen Kapazitätsgrenze bei Parametervariationen";
  const description =
    "Batteriemodell 1.2.0, eigene Sensitivitätsanalyse. Die Bereiche sind keine statistischen Konfidenzintervalle. " +
    SENSITIVITY_RANGES.map(describe).join(". ") +
    ".";

  return (
    <MethodikFigureShell
      id="abbildung-13"
      kicker="Änderung ΔC* der interpolierten Kapazitätsgrenze · Batteriemodell 1.2.0"
      label={label}
      caption={caption}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${viewH}`}
        role="img"
        aria-labelledby="abb13-title abb13-desc"
        className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
      >
        <title id="abb13-title">{title}</title>
        <desc id="abb13-desc">{description}</desc>

        {TICKS.map((tick) => (
          <g key={tick}>
            <line
              x1={xOf(tick)}
              x2={xOf(tick)}
              y1={FIRST_ROW - 4}
              y2={axisY}
              stroke={CHART.lineSoft}
              strokeWidth={tick === 0 ? 0 : 1}
            />
            <line x1={xOf(tick)} x2={xOf(tick)} y1={axisY} y2={axisY + 4} stroke={CHART.line} />
            <text
              x={xOf(tick)}
              y={axisY + 19}
              textAnchor="middle"
              fontSize={14}
              fill={CHART.inkMuted}
              fontFamily="inherit"
            >
              {tick === 0 ? "0" : signed(tick, 1)}
            </text>
          </g>
        ))}
        <line x1={LEFT} x2={RIGHT} y1={axisY} y2={axisY} stroke={CHART.line} />
        <text
          x={(LEFT + RIGHT) / 2}
          y={axisY + 40}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.inkSecondary}
          fontFamily="inherit"
        >
          Änderung ΔC* gegenüber dem Referenzfall [kWh]
        </text>
        {/* zero line: no change against the reference case */}
        <line x1={xOf(0)} x2={xOf(0)} y1={FIRST_ROW - 4} y2={axisY} stroke={CHART.ink} strokeWidth={1.5} />

        {SENSITIVITY_RANGES.map((range, i) => {
          const y0 = rowTops[i];
          const yBar = y0 + 31;
          return (
            <g key={range.id}>
              <text
                x={LEFT + 2}
                y={y0 + 12}
                fontSize={14}
                fontWeight={600}
                fill={CHART.ink}
                fontFamily="inherit"
                {...HALO}
              >
                {range.label}
              </text>
              {range.kind === "observed" ? (
                <>
                  <line
                    x1={xOf(range.minKwh ?? 0)}
                    x2={xOf(range.maxKwh ?? 0)}
                    y1={yBar}
                    y2={yBar}
                    stroke={CHART.accent}
                    strokeWidth={9}
                  />
                  <text
                    x={xOf(range.minKwh ?? 0) - 7}
                    y={yBar + 4.5}
                    textAnchor="end"
                    fontSize={14}
                    fill={CHART.ink}
                    fontFamily="inherit"
                    {...HALO}
                  >
                    {signed(range.minKwh ?? 0)}
                  </text>
                  <text
                    x={xOf(range.maxKwh ?? 0) + 7}
                    y={yBar + 4.5}
                    textAnchor="start"
                    fontSize={14}
                    fill={CHART.ink}
                    fontFamily="inherit"
                    {...HALO}
                  >
                    {signed(range.maxKwh ?? 0)}
                  </text>
                </>
              ) : (
                <>
                  <rect
                    x={xOf(-(range.boundKwh ?? 0))}
                    y={yBar - 6}
                    width={xOf(range.boundKwh ?? 0) - xOf(-(range.boundKwh ?? 0))}
                    height={12}
                    fill={CHART.accentSoft}
                    stroke={CHART.accent}
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                  {range.outlierKwh !== undefined ? (
                    <>
                      <path
                        d={`M ${xOf(range.outlierKwh)} ${yBar - 8} L ${xOf(range.outlierKwh) + 8} ${yBar} L ${xOf(range.outlierKwh)} ${yBar + 8} L ${xOf(range.outlierKwh) - 8} ${yBar} Z`}
                        fill={CHART.ink}
                        stroke={CHART.surface}
                        strokeWidth={1}
                      />
                      <text
                        x={xOf(range.outlierKwh) + 14}
                        y={yBar + 4.5}
                        fontSize={14}
                        fontWeight={600}
                        fill={CHART.ink}
                        fontFamily="inherit"
                        {...HALO}
                      >
                        {signed(range.outlierKwh)}
                      </text>
                    </>
                  ) : null}
                  <text
                    x={LEFT + 2}
                    y={y0 + 52}
                    fontSize={13}
                    fill={CHART.inkSecondary}
                    fontFamily="inherit"
                    {...HALO}
                  >
                    {`maximaler Betrag ${range.strict ? "< " : "≤ "}${formatDeNumber(range.boundKwh ?? 0, 2)} kWh`}
                  </text>
                  {range.outlierKwh !== undefined ? (
                    <text
                      x={LEFT + 2}
                      y={y0 + 69}
                      fontSize={13}
                      fill={CHART.inkSecondary}
                      fontFamily="inherit"
                      {...HALO}
                    >
                      {`Ausnahme: ${range.outlierNote}`}
                    </text>
                  ) : null}
                </>
              )}
            </g>
          );
        })}
      </svg>

      <ul className="mx-auto mt-3 flex max-w-[36rem] flex-col gap-y-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-6 shrink-0 bg-accent" aria-hidden="true" />
          Beobachteter Bereich (kleinster bis größter Wert)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-6 shrink-0 border-[1.5px] border-dashed border-accent bg-accent-soft" aria-hidden="true" />
          Maximaler Betrag (nur Schranke dokumentiert)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 shrink-0 rotate-45 bg-ink" aria-hidden="true" />
          Einzelne Ausnahme
        </li>
      </ul>
      <p className="mx-auto mt-2 max-w-[36rem] text-xs leading-relaxed text-ink-secondary">
        Die Bereiche sind keine statistischen Konfidenzintervalle. Bei einer
        Schranke belegt die symmetrische Hüllkurve nicht, dass beide
        Extremwerte aufgetreten sind.
      </p>
    </MethodikFigureShell>
  );
}
