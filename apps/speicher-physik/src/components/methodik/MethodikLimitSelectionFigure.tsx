import type { ReactNode } from "react";

import { illustrativeCapacitySeries } from "@/lib/methodik/speicherdimensionierung";

import { CHART, HALO, MethodikFigureShell } from "./MethodikFigureShell";

/**
 * Abbildung 2 of `/methodik/technische-speicherdimensionierung`: the four
 * illustrative capacity points of section 04 against the threshold. The
 * points are not connected: the selection is discrete and nothing is
 * interpolated. Filled = criterion met, hollow = not met.
 */

const VIEW_W = 460;
const VIEW_H = 372;
const LEFT = 54;
const RIGHT = 446;
const TOP = 14;
const BOTTOM = 314;
const Y_MIN = 220;
const Y_MAX = 290;
const Y_TICKS = [220, 230, 240, 250, 260, 270, 280, 290];

const yOf = (cycles: number) =>
  BOTTOM - ((cycles - Y_MIN) / (Y_MAX - Y_MIN)) * (BOTTOM - TOP);

export function MethodikLimitSelectionFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const { points, thresholdCycles, technicalLimitKwh } = illustrativeCapacitySeries();
  const slot = (RIGHT - LEFT) / points.length;
  const xOf = (index: number) => LEFT + slot * (index + 0.5);
  const yThreshold = yOf(thresholdCycles);
  const description =
    points
      .map(
        (p) =>
          `${p.sizeKwh} kWh: ${p.cyclesPerYear} Vollzyklen pro Jahr, Kriterium ${p.qualifies ? "erfüllt" : "nicht erfüllt"}.`
      )
      .join(" ") +
    ` Schwellenwert: ${thresholdCycles} Vollzyklen pro Jahr. Technische Speichergrenze im Beispiel: ${technicalLimitKwh} kWh.`;

  return (
    <MethodikFigureShell
      id="abbildung-2"
      kicker="Schematisches Rechenbeispiel mit frei gewählten Werten"
      label={label}
      caption={caption}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-labelledby="td-abb2-title td-abb2-desc"
        className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
        fontFamily="inherit"
      >
        <title id="td-abb2-title">Auswahl der technischen Speichergrenze</title>
        <desc id="td-abb2-desc">{description}</desc>

        {Y_TICKS.map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={RIGHT} y1={yOf(tick)} y2={yOf(tick)} stroke={CHART.lineSoft} />
            <text x={LEFT - 8} y={yOf(tick) + 4.5} textAnchor="end" fontSize={13.5} fill={CHART.inkMuted}>
              {tick}
            </text>
          </g>
        ))}
        <line x1={LEFT} x2={RIGHT} y1={BOTTOM} y2={BOTTOM} stroke={CHART.line} />

        <line
          x1={LEFT}
          x2={RIGHT}
          y1={yThreshold}
          y2={yThreshold}
          stroke={CHART.ink}
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />
        <text x={RIGHT} y={yThreshold - 9} textAnchor="end" fontSize={13.5} fontWeight={600} fill={CHART.ink} {...HALO}>
          Schwellenwert {thresholdCycles}
        </text>

        {points.map((point, index) => {
          const x = xOf(index);
          const y = yOf(point.cyclesPerYear);
          const isLimit = point.sizeKwh === technicalLimitKwh;
          return (
            <g key={point.sizeKwh}>
              {isLimit ? (
                <>
                  <line x1={x} x2={x} y1={y} y2={BOTTOM} stroke={CHART.accent} strokeDasharray="3 3" />
                  <circle cx={x} cy={y} r={11} fill="none" stroke={CHART.accent} strokeWidth={1.5} />
                  <text x={x} y={y - 36} textAnchor="middle" fontSize={13.5} fontWeight={600} fill={CHART.accent} {...HALO}>
                    Technische Speichergrenze
                  </text>
                </>
              ) : null}
              <circle
                cx={x}
                cy={y}
                r={5.5}
                fill={point.qualifies ? CHART.accent : CHART.surface}
                stroke={point.qualifies ? CHART.accent : CHART.inkSecondary}
                strokeWidth={2}
              />
              <text
                x={x}
                y={point.qualifies ? y - (isLimit ? 18 : 12) : y + 22}
                textAnchor="middle"
                fontSize={14}
                fontWeight={600}
                fill={CHART.ink}
                {...HALO}
              >
                {point.cyclesPerYear}
              </text>
              <text
                x={x}
                y={BOTTOM + 20}
                textAnchor="middle"
                fontSize={14}
                fontWeight={isLimit ? 700 : 400}
                fill={isLimit ? CHART.ink : CHART.inkMuted}
              >
                {point.sizeKwh}
              </text>
            </g>
          );
        })}

        <text x={(LEFT + RIGHT) / 2} y={BOTTOM + 46} textAnchor="middle" fontSize={14} fill={CHART.inkSecondary}>
          Nutzbare Speicherkapazität [kWh]
        </text>
        <text
          transform={`translate(14 ${(TOP + BOTTOM) / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.inkSecondary}
        >
          Äquivalente DC-Vollzyklen pro Jahr
        </text>
      </svg>

      <ul className="mx-auto mt-3 flex max-w-[36rem] flex-col gap-y-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
          Kriterium erfüllt
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border-2 border-ink-secondary bg-surface" aria-hidden="true" />
          Kriterium nicht erfüllt
        </li>
        <li>
          Achsenausschnitt: {Y_MIN} bis {Y_MAX} Vollzyklen pro Jahr
        </li>
      </ul>
    </MethodikFigureShell>
  );
}
