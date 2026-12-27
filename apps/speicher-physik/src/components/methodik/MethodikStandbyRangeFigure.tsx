import type { ReactNode } from "react";

import {
  ORTH_STANDBY_MEASUREMENTS,
  auxiliaryModel,
} from "@/lib/methodik/speichermodellBattery";

/**
 * Abbildung 6 of `/methodik/physikalisches-speichermodell`: published
 * standby power consumption of 26 PV battery systems (Orth et al. 2023,
 * Kap. 2.6, S. 17, Abb. 16, S. 18) compared with the constant auxiliary power
 * of the production model.
 *
 * Measured data (neutral ink) and the model parameter (accent) are drawn
 * differently. The bars are the smallest and largest measured value of the
 * investigated systems, not confidence intervals; the two operating states
 * are not annual averages. The model value comes from `@pv-core`.
 */

const INK = "var(--color-ink)";
const INK_SECONDARY = "var(--color-ink-secondary)";
const INK_MUTED = "var(--color-ink-muted)";
const LINE = "var(--color-line-strong)";
const LINE_SOFT = "var(--color-line-soft)";
const SURFACE = "var(--color-surface)";
const ACCENT = "var(--color-accent)";

const VIEW_W = 460;
const VIEW_H = 322;
const LEFT = 44;
const RIGHT = 436;
const AXIS_MAX_W = 75;
const AXIS_Y = 274;
const TICKS_W = [0, 15, 30, 45, 60, 75];
const ROW_TOP = [12, 102, 192];

const ROW_TITLES: Record<"discharged" | "charged", string> = {
  discharged: "Vollständig entladene Systeme (gemessen)",
  charged: "Vollständig geladene Systeme (gemessen)",
};

const xOf = (watt: number) => LEFT + (watt / AXIS_MAX_W) * (RIGHT - LEFT);
/** White outline behind labels so that grid and reference lines never cut through text. */
const halo = {
  stroke: SURFACE,
  strokeWidth: 4,
  paintOrder: "stroke",
  strokeLinejoin: "round",
} as const;

export function MethodikStandbyRangeFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const modelW = auxiliaryModel().powerW;
  const rows = ORTH_STANDBY_MEASUREMENTS;
  const title = "Standby-Leistungsaufnahme veröffentlichter Messungen und Modellannahme";
  const description =
    rows
      .map(
        (row) =>
          `${row.label}: Messbereich ${row.minW} bis ${row.maxW} W, Mittelwert ${row.meanW} W, Median ${row.medianW} W.`
      )
      .join(" ") +
    ` Modellannahme von SPEICHERGRENZE: konstant ${modelW} W. ` +
    "Die Balken zeigen den kleinsten und größten Messwert, keine Konfidenzintervalle. " +
    "Die beiden Messzustände sind keine Jahresmittelwerte.";

  const modelRowY = ROW_TOP[2] + 46;

  return (
    <figure id="abbildung-6" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Messwerte der Veröffentlichung und konstante Modellannahme
        </p>
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-labelledby="abb6-title abb6-desc"
          className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
        >
          <title id="abb6-title">{title}</title>
          <desc id="abb6-desc">{description}</desc>

          {TICKS_W.map((watt) => (
            <g key={watt}>
              <line
                x1={xOf(watt)}
                x2={xOf(watt)}
                y1={ROW_TOP[0] - 4}
                y2={AXIS_Y}
                stroke={LINE_SOFT}
                strokeWidth={watt === 0 ? 0 : 1}
              />
              <line x1={xOf(watt)} x2={xOf(watt)} y1={AXIS_Y} y2={AXIS_Y + 4} stroke={LINE} />
              <text
                x={xOf(watt)}
                y={AXIS_Y + 19}
                textAnchor="middle"
                fontSize={14.5}
                fill={INK_MUTED}
                fontFamily="inherit"
              >
                {watt}
              </text>
            </g>
          ))}
          <line x1={LEFT} x2={RIGHT} y1={AXIS_Y} y2={AXIS_Y} stroke={LINE} />
          <line x1={LEFT} x2={LEFT} y1={ROW_TOP[0] - 4} y2={AXIS_Y} stroke={LINE} />
          <text
            x={(LEFT + RIGHT) / 2}
            y={AXIS_Y + 41}
            textAnchor="middle"
            fontSize={14.5}
            fill={INK_SECONDARY}
            fontFamily="inherit"
          >
            Leistungsaufnahme [W]
          </text>

          {/* The model value as a reference line through all rows */}
          <line
            x1={xOf(modelW)}
            x2={xOf(modelW)}
            y1={ROW_TOP[0] - 4}
            y2={AXIS_Y}
            stroke={ACCENT}
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />

          {rows.map((row, i) => {
            const y0 = ROW_TOP[i];
            const yBar = y0 + 46;
            const xMin = xOf(row.minW);
            const xMax = xOf(row.maxW);
            const xMedian = xOf(row.medianW);
            return (
              <g key={row.state}>
                <text
                  x={LEFT + 8}
                  y={y0 + 12}
                  fontSize={14.5}
                  fontWeight={600}
                  fill={INK}
                  fontFamily="inherit"
                  {...halo}
                >
                  {ROW_TITLES[row.state]}
                </text>
                {/* measured range: smallest to largest value */}
                <line x1={xMin} x2={xMax} y1={yBar} y2={yBar} stroke={INK_SECONDARY} strokeWidth={2.5} />
                <line x1={xMin} x2={xMin} y1={yBar - 7} y2={yBar + 7} stroke={INK_SECONDARY} strokeWidth={2} />
                <line x1={xMax} x2={xMax} y1={yBar - 7} y2={yBar + 7} stroke={INK_SECONDARY} strokeWidth={2} />
                <text
                  x={xMin - 8}
                  y={yBar + 4.5}
                  textAnchor="end"
                  fontSize={14.5}
                  fill={INK_SECONDARY}
                  fontFamily="inherit"
                  {...halo}
                >
                  {row.minW} W
                </text>
                <text
                  x={xMax + 8}
                  y={yBar + 4.5}
                  textAnchor="start"
                  fontSize={14.5}
                  fill={INK_SECONDARY}
                  fontFamily="inherit"
                  {...halo}
                >
                  {row.maxW} W
                </text>
                {/* median: open diamond */}
                <path
                  d={`M ${xMedian} ${yBar - 6.5} L ${xMedian + 6.5} ${yBar} L ${xMedian} ${yBar + 6.5} L ${xMedian - 6.5} ${yBar} Z`}
                  fill={SURFACE}
                  stroke={INK}
                  strokeWidth={1.8}
                />
                {/* mean: filled circle */}
                <circle cx={xOf(row.meanW)} cy={yBar} r={5} fill={INK} stroke={SURFACE} strokeWidth={1} />
                <text
                  x={xOf(row.meanW)}
                  y={yBar - 14}
                  textAnchor="middle"
                  fontSize={14.5}
                  fill={INK}
                  fontFamily="inherit"
                  {...halo}
                >
                  Mittelwert {row.meanW} W
                </text>
                <text
                  x={xMedian}
                  y={yBar + 25}
                  textAnchor="middle"
                  fontSize={14.5}
                  fill={INK}
                  fontFamily="inherit"
                  {...halo}
                >
                  Median {row.medianW} W
                </text>
              </g>
            );
          })}

          {/* Model assumption: a single constant value, no measurement */}
          <text
            x={LEFT + 8}
            y={ROW_TOP[2] + 12}
            fontSize={14.5}
            fontWeight={600}
            fill={INK}
            fontFamily="inherit"
            {...halo}
          >
            SPEICHERGRENZE-Modellannahme
          </text>
          <rect
            x={xOf(modelW) - 6.5}
            y={modelRowY - 6.5}
            width={13}
            height={13}
            fill={ACCENT}
            stroke={SURFACE}
            strokeWidth={1}
          />
          <text
            x={xOf(modelW) + 14}
            y={modelRowY + 4.5}
            fontSize={14.5}
            fontWeight={600}
            fill={ACCENT}
            fontFamily="inherit"
            {...halo}
          >
            {modelW} W, konstant
          </text>
        </svg>

        <ul className="mx-auto mt-3 flex max-w-[36rem] flex-col gap-y-1.5 text-xs leading-snug text-ink-secondary sm:flex-row sm:flex-wrap sm:gap-x-5">
          <li className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-6 shrink-0 border-x-2 border-ink-secondary"
              aria-hidden="true"
              style={{
                backgroundImage:
                  "linear-gradient(var(--color-ink-secondary), var(--color-ink-secondary))",
                backgroundSize: "100% 2px",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
              }}
            />
            Messbereich (kleinster bis größter Messwert)
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-ink" aria-hidden="true" />
            Mittelwert
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 shrink-0 rotate-45 border-[1.5px] border-ink bg-surface"
              aria-hidden="true"
            />
            Median
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 shrink-0 bg-accent" aria-hidden="true" />
            Modellparameter (kein Messwert)
          </li>
        </ul>
        <p className="mx-auto mt-2 max-w-[36rem] text-xs leading-relaxed text-ink-secondary">
          Die Balken zeigen den kleinsten und größten Messwert der untersuchten
          Systeme. Sie sind keine Konfidenzintervalle. Die beiden Messzustände
          sind Bereitschaftszustände der Laborprüfung und keine
          Jahresmittelwerte.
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
