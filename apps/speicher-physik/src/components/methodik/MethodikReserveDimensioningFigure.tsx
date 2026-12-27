import type { ReactNode } from "react";

import {
  RESERVE_DIMENSIONING_BARS,
  RESERVE_DIMENSIONING_CONFIGURATIONS,
} from "@/lib/methodik/speichermodellValidation";

import { CHART, MethodikFigureShell } from "./MethodikFigureShell";

/**
 * Abbildung 14 of `/methodik/physikalisches-speichermodell`: two stacked
 * count bars, each for the same 15 reference configurations (5 scenarios ·
 * 3 reserves). They show for how many configurations a technical storage
 * limit was determined. A configuration without limit is not a failed
 * simulation: the original criterion was evaluated correctly, but it was not
 * suited to the combined capacity requirement.
 */

const VIEW_W = 460;
const LEFT = 24;
const UNIT = 26; // px per configuration (15 · 26 = 390)
const BAR_H = 30;
const ROWS_Y = [26, 98];

export function MethodikReserveDimensioningFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const total = RESERVE_DIMENSIONING_CONFIGURATIONS;
  const title = "Vergleich der Reserve-Dimensionierung anhand von 15 Referenzkonfigurationen";
  const description = RESERVE_DIMENSIONING_BARS.map(
    (bar) =>
      `${bar.label} (${bar.model}): technische Speichergrenze ermittelt in ${bar.determined} von ${total} Konfigurationen, keine technische Speichergrenze ermittelt in ${bar.notDetermined}.`
  ).join(" ");
  const pattern = "abb14-hatch";

  return (
    <MethodikFigureShell
      id="abbildung-14"
      kicker="Technische Speichergrenze ermittelt: 15 Referenzkonfigurationen mit Notstromreserve"
      label={label}
      caption={caption}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} 140`}
        role="img"
        aria-labelledby="abb14-title abb14-desc"
        className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
      >
        <title id="abb14-title">{title}</title>
        <desc id="abb14-desc">{description}</desc>
        <defs>
          <pattern id={pattern} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="7" height="7" fill={CHART.surface} />
            <line x1="0" y1="0" x2="0" y2="7" stroke={CHART.inkMuted} strokeWidth="2" />
          </pattern>
        </defs>

        {RESERVE_DIMENSIONING_BARS.map((bar, i) => {
          const y = ROWS_Y[i];
          const wDetermined = bar.determined * UNIT;
          const wNot = bar.notDetermined * UNIT;
          return (
            <g key={bar.id}>
              <text
                x={LEFT}
                y={y - 9}
                fontSize={14}
                fontWeight={600}
                fill={CHART.ink}
                fontFamily="inherit"
              >
                {bar.label}
                <tspan fontWeight={400} fill={CHART.inkSecondary}>
                  {` · ${bar.model}`}
                </tspan>
              </text>
              {bar.determined > 0 ? (
                <rect x={LEFT} y={y} width={wDetermined} height={BAR_H} fill={CHART.accent} />
              ) : null}
              {bar.notDetermined > 0 ? (
                <rect
                  x={LEFT + wDetermined}
                  y={y}
                  width={wNot}
                  height={BAR_H}
                  fill={`url(#${pattern})`}
                  stroke={CHART.inkSecondary}
                  strokeWidth={1.5}
                />
              ) : null}
              {/* direct count labels */}
              {bar.determined > 0 ? (
                <text
                  x={LEFT + wDetermined / 2}
                  y={y + BAR_H / 2 + 5.5}
                  textAnchor="middle"
                  fontSize={16}
                  fontWeight={700}
                  fill={CHART.surface}
                  fontFamily="inherit"
                >
                  {bar.determined}
                </text>
              ) : null}
              {bar.notDetermined > 0 ? (
                <g>
                  <rect
                    x={LEFT + wDetermined + wNot / 2 - 17}
                    y={y + BAR_H / 2 - 11}
                    width={34}
                    height={22}
                    fill={CHART.surface}
                  />
                  <text
                    x={LEFT + wDetermined + wNot / 2}
                    y={y + BAR_H / 2 + 5.5}
                    textAnchor="middle"
                    fontSize={16}
                    fontWeight={700}
                    fill={CHART.ink}
                    fontFamily="inherit"
                  >
                    {bar.notDetermined}
                  </text>
                </g>
              ) : (
                <text
                  x={LEFT + wDetermined + 8}
                  y={y + BAR_H / 2 + 5.5}
                  fontSize={16}
                  fontWeight={700}
                  fill={CHART.ink}
                  fontFamily="inherit"
                >
                  0
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <ul className="mx-auto mt-3 flex max-w-[36rem] flex-col gap-y-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 shrink-0 bg-accent" aria-hidden="true" />
          Technische Speichergrenze ermittelt
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 shrink-0 border border-ink-secondary bg-surface-muted" aria-hidden="true" />
          Keine technische Speichergrenze ermittelt
        </li>
      </ul>
      <p className="mx-auto mt-2 max-w-[36rem] text-xs leading-relaxed text-ink-secondary">
        Jeder Balken entspricht {total} Konfigurationen (5 Szenarien · 3
        Reservevorgaben).
      </p>
    </MethodikFigureShell>
  );
}
