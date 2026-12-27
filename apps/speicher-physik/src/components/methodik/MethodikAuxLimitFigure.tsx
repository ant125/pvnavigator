import type { ReactNode } from "react";

import {
  AUX_PRODUCTION_POWER_W,
  AUX_SENSITIVITY,
  AUX_SENSITIVITY_POWERS_W,
} from "@/lib/methodik/speichermodellValidation";

import { CHART, HALO, MethodikFigureShell } from "./MethodikFigureShell";

/**
 * Abbildung 12 of `/methodik/physikalisches-speichermodell`: technical
 * storage limit of the scenarios A to E for the auxiliary powers 0 W, 15 W
 * and 60 W (own sensitivity analysis, battery model 1.2.0, no reserve).
 *
 * The bars show exactly the archived integer capacities. The tested 5 W and
 * 30 W variants are not shown and nothing is interpolated. The production
 * assumption of 15 W is highlighted.
 */

const VIEW_W = 460;
const VIEW_H = 274;
const LEFT = 46;
const RIGHT = 444;
const TOP = 22;
const BASE = 226;
const Y_MAX = 12;
const TICKS = [0, 2, 4, 6, 8, 10, 12];
const BAR_W = 19;
const BAR_GAP = 4;

const yOf = (kwh: number) => BASE - (kwh / Y_MAX) * (BASE - TOP);

const FILLS = {
  0: { fill: CHART.surface, stroke: CHART.inkSecondary },
  15: { fill: CHART.accent, stroke: CHART.accent },
  60: { fill: CHART.inkMuted, stroke: CHART.inkMuted },
} as const;

export function MethodikAuxLimitFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const groupW = (RIGHT - LEFT) / AUX_SENSITIVITY.length;
  const title = "Technische Speichergrenze in Abhängigkeit der Hilfsleistung";
  const description =
    "Technische Speichergrenze in kWh für 0 W, 15 W und 60 W, Batteriemodell 1.2.0, ohne Notstromreserve: " +
    AUX_SENSITIVITY.map(
      (row) =>
        `Szenario ${row.scenario}: ` +
        AUX_SENSITIVITY_POWERS_W.map((w, i) => `${w} W ${row.limitKwh[i]} kWh`).join(", ")
    ).join("; ") +
    `. Die Modellannahme von ${AUX_PRODUCTION_POWER_W} W ist hervorgehoben. Die untersuchten Varianten 5 W und 30 W sind nicht dargestellt.`;

  return (
    <MethodikFigureShell
      id="abbildung-12"
      kicker="Technische Speichergrenze bei 0 W, 15 W und 60 W Hilfsleistung · Batteriemodell 1.2.0, ohne Notstromreserve"
      label={label}
      caption={caption}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-labelledby="abb12-title abb12-desc"
        className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
      >
        <title id="abb12-title">{title}</title>
        <desc id="abb12-desc">{description}</desc>

        {TICKS.map((tick) => (
          <g key={tick}>
            <line
              x1={LEFT}
              x2={RIGHT}
              y1={yOf(tick)}
              y2={yOf(tick)}
              stroke={CHART.lineSoft}
              strokeWidth={tick === 0 ? 0 : 1}
            />
            <text
              x={LEFT - 8}
              y={yOf(tick) + 4.5}
              textAnchor="end"
              fontSize={14}
              fill={CHART.inkMuted}
              fontFamily="inherit"
            >
              {tick}
            </text>
          </g>
        ))}
        <line x1={LEFT} x2={LEFT} y1={TOP - 4} y2={BASE} stroke={CHART.line} />
        <line x1={LEFT} x2={RIGHT} y1={BASE} y2={BASE} stroke={CHART.line} />
        <text
          x={12}
          y={(TOP + BASE) / 2}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.inkSecondary}
          fontFamily="inherit"
          transform={`rotate(-90 12 ${(TOP + BASE) / 2})`}
        >
          Technische Speichergrenze [kWh]
        </text>

        {AUX_SENSITIVITY.map((row, g) => {
          const groupX = LEFT + g * groupW;
          const barsW = AUX_SENSITIVITY_POWERS_W.length * BAR_W + (AUX_SENSITIVITY_POWERS_W.length - 1) * BAR_GAP;
          const x0 = groupX + (groupW - barsW) / 2;
          return (
            <g key={row.scenario}>
              {AUX_SENSITIVITY_POWERS_W.map((watt, i) => {
                const value = row.limitKwh[i];
                const x = x0 + i * (BAR_W + BAR_GAP);
                const isProduction = watt === AUX_PRODUCTION_POWER_W;
                const style = FILLS[watt];
                return (
                  <g key={watt}>
                    <rect
                      x={x}
                      y={yOf(value)}
                      width={BAR_W}
                      height={BASE - yOf(value)}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth={1.5}
                    />
                    <text
                      x={x + BAR_W / 2}
                      y={yOf(value) - 6}
                      textAnchor="middle"
                      fontSize={14}
                      fontWeight={isProduction ? 700 : 400}
                      fill={isProduction ? CHART.accent : CHART.ink}
                      fontFamily="inherit"
                      {...HALO}
                    >
                      {value}
                    </text>
                  </g>
                );
              })}
              <text
                x={groupX + groupW / 2}
                y={BASE + 20}
                textAnchor="middle"
                fontSize={14.5}
                fontWeight={600}
                fill={CHART.ink}
                fontFamily="inherit"
              >
                {row.scenario}
              </text>
            </g>
          );
        })}
        <text
          x={(LEFT + RIGHT) / 2}
          y={BASE + 44}
          textAnchor="middle"
          fontSize={14}
          fill={CHART.inkSecondary}
          fontFamily="inherit"
        >
          Szenario
        </text>
      </svg>

      <ul className="mx-auto mt-3 flex max-w-[36rem] flex-col gap-y-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 shrink-0 border-[1.5px] border-ink-secondary bg-surface" aria-hidden="true" />
          0 W
        </li>
        <li className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <span className="inline-block h-2.5 w-2.5 shrink-0 bg-accent" aria-hidden="true" />
          15 W (Modellannahme)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 shrink-0 bg-ink-muted" aria-hidden="true" />
          60 W
        </li>
      </ul>
      <p className="mx-auto mt-2 max-w-[36rem] text-xs leading-relaxed text-ink-secondary">
        Dargestellt sind ganzzahlige Kapazitäten einer eigenen Simulation. Die
        ebenfalls untersuchten Hilfsleistungen von 5 W und 30 W sind nicht
        abgebildet.
      </p>
    </MethodikFigureShell>
  );
}
