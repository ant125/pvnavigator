import type { ReactNode } from "react";

import {
  CAPACITY_WINDOW_EXAMPLE,
  capacityWindow,
} from "@/lib/methodik/speichermodellBattery";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

/**
 * Abbildung 3 of `/methodik/physikalisches-speichermodell`: usable capacity
 * divided into protected reserve, stored energy available for normal
 * discharge and free storage space.
 *
 * Illustrative example with own numbers (C = 10 kWh, R = 2 kWh, SoC 60 %),
 * evaluated with the relations of section 04 (`capacityWindow`). All
 * segments lie inside the modelled usable capacity; no cell-protection
 * margin is drawn. Portrait SVG (viewBox 460 × 352) so it stays readable at
 * phone width; the same facts are repeated as a list below the drawing.
 */

const INK = "var(--color-ink)";
const INK_SECONDARY = "var(--color-ink-secondary)";
const INK_MUTED = "var(--color-ink-muted)";
const LINE = "var(--color-line-strong)";
const SURFACE = "var(--color-surface)";
const ACCENT = "var(--color-accent)";
const ACCENT_SOFT = "var(--color-accent-soft)";
const WARNING = "var(--color-warning)";
const WARNING_SOFT = "var(--color-warning-soft)";

const BAR_X = 118;
const BAR_W = 120;
const TOP = 24;
const HEIGHT = 300;

const kwh = (value: number) => `${formatDeNumber(value, 0, 2)} kWh`;
const pct = (value: number) => `${formatDeNumber(value * 100, 0, 1)} %`;

function Txt({
  x,
  y,
  children,
  size = 14.5,
  weight = 400,
  fill = INK,
  anchor = "start",
}: {
  x: number;
  y: number;
  children: ReactNode;
  size?: number;
  weight?: number;
  fill?: string;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      textAnchor={anchor}
      fontFamily="inherit"
    >
      {children}
    </text>
  );
}

export function MethodikCapacityWindowFigure({
  label,
  caption,
}: {
  label: string;
  caption: string;
}) {
  const w = capacityWindow(CAPACITY_WINDOW_EXAMPLE);
  const yOf = (fraction: number) => TOP + (1 - fraction / w.sMax) * HEIGHT;
  const yTop = yOf(w.sMax);
  const ySoc = yOf(w.soc);
  const yMin = yOf(w.sMin);
  const yBottom = yOf(0);
  const levels = [
    { fraction: w.sMax, y: yTop },
    { fraction: w.soc, y: ySoc },
    { fraction: w.sMin, y: yMin },
    { fraction: 0, y: yBottom },
  ];

  const title = "Nutzbare Speicherkapazität und Betriebsfenster";
  const description =
    `Senkrechte Darstellung einer nutzbaren Speicherkapazität von ${kwh(w.usableCapacityKwh)}. ` +
    `Von unten nach oben: geschützte Notstromreserve ${kwh(w.reserveEffKwh)} (0 bis ${pct(w.sMin)}), ` +
    `regulär verfügbare gespeicherte Energie ${kwh(w.dischargeableKwh)} (${pct(w.sMin)} bis ${pct(w.soc)}) ` +
    `und freier Speicherplatz ${kwh(w.freeKwh)} (${pct(w.soc)} bis ${pct(w.sMax)}). ` +
    `Der aktuelle Ladezustand beträgt ${pct(w.soc)}, die intern gespeicherte Energie ${kwh(w.storedKwh)}. ` +
    `Der regulär nutzbare Kapazitätsbereich umfasst ${kwh(w.operatingCapacityKwh)}.`;

  return (
    <figure id="abbildung-3" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">Illustratives Rechenbeispiel</p>
        <svg
          viewBox="0 0 460 352"
          role="img"
          aria-labelledby="abb3-title abb3-desc"
          className="mx-auto mt-3 block h-auto w-full max-w-[34rem]"
        >
          <title id="abb3-title">{title}</title>
          <desc id="abb3-desc">{description}</desc>
          <defs>
            <pattern
              id="abb3-free"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" fill={SURFACE} />
              <line x1="0" y1="0" x2="0" y2="8" stroke={LINE} strokeWidth="1" />
            </pattern>
          </defs>

          {/* Brackets: usable capacity C and regular operating range */}
          <line x1={22} x2={22} y1={yTop} y2={yBottom} stroke={INK_SECONDARY} />
          <line x1={22} x2={28} y1={yTop} y2={yTop} stroke={INK_SECONDARY} />
          <line x1={22} x2={28} y1={yBottom} y2={yBottom} stroke={INK_SECONDARY} />
          <text
            transform={`translate(13 ${(yTop + yBottom) / 2}) rotate(-90)`}
            fontSize={13}
            fill={INK_SECONDARY}
            textAnchor="middle"
            fontFamily="inherit"
          >
            {`Nutzbare Kapazität C = ${kwh(w.usableCapacityKwh)}`}
          </text>
          <line x1={48} x2={48} y1={yTop} y2={yMin} stroke={ACCENT} />
          <line x1={48} x2={54} y1={yTop} y2={yTop} stroke={ACCENT} />
          <line x1={48} x2={54} y1={yMin} y2={yMin} stroke={ACCENT} />
          <text
            transform={`translate(39 ${(yTop + yMin) / 2}) rotate(-90)`}
            fontSize={13}
            fill={ACCENT}
            textAnchor="middle"
            fontFamily="inherit"
          >
            {`Regulär nutzbar ${kwh(w.operatingCapacityKwh)}`}
          </text>

          {/* Level labels and ticks */}
          {levels.map((level) => (
            <g key={level.fraction}>
              <line
                x1={BAR_X - 6}
                x2={BAR_X}
                y1={level.y}
                y2={level.y}
                stroke={INK_MUTED}
              />
              <Txt x={BAR_X - 10} y={level.y + 4.5} anchor="end" fill={INK_SECONDARY}>
                {pct(level.fraction)}
              </Txt>
            </g>
          ))}

          {/* Segments, top to bottom: free space, available energy, reserve */}
          <rect
            x={BAR_X}
            y={yTop}
            width={BAR_W}
            height={ySoc - yTop}
            fill="url(#abb3-free)"
            stroke={LINE}
            strokeDasharray="4 3"
          />
          <rect
            x={BAR_X}
            y={ySoc}
            width={BAR_W}
            height={yMin - ySoc}
            fill={ACCENT_SOFT}
            stroke={ACCENT}
            strokeWidth={1.5}
          />
          <rect
            x={BAR_X}
            y={yMin}
            width={BAR_W}
            height={yBottom - yMin}
            fill={WARNING_SOFT}
            stroke={WARNING}
            strokeWidth={1.5}
          />
          <Txt x={BAR_X + BAR_W / 2} y={(yTop + ySoc) / 2 + 5} anchor="middle" weight={600} fill={INK_SECONDARY}>
            {kwh(w.freeKwh)}
          </Txt>
          <Txt x={BAR_X + BAR_W / 2} y={(ySoc + yMin) / 2 + 5} anchor="middle" weight={600}>
            {kwh(w.dischargeableKwh)}
          </Txt>
          <Txt x={BAR_X + BAR_W / 2} y={(yMin + yBottom) / 2 + 5} anchor="middle" weight={600}>
            {kwh(w.reserveEffKwh)}
          </Txt>

          {/* Current state of charge */}
          <line
            x1={BAR_X - 2}
            x2={BAR_X + BAR_W + 14}
            y1={ySoc}
            y2={ySoc}
            stroke={INK}
            strokeWidth={2}
          />
          <Txt x={BAR_X + BAR_W + 20} y={ySoc - 4} weight={600}>
            {`Ladezustand ${pct(w.soc)}`}
          </Txt>
          <Txt x={BAR_X + BAR_W + 20} y={ySoc + 13} fill={INK_SECONDARY}>
            {`gespeichert ${kwh(w.storedKwh)}`}
          </Txt>

          {/* Segment names */}
          <Txt x={BAR_X + BAR_W + 14} y={(yTop + ySoc) / 2 - 3} fill={INK_SECONDARY}>
            Freier
          </Txt>
          <Txt x={BAR_X + BAR_W + 14} y={(yTop + ySoc) / 2 + 13} fill={INK_SECONDARY}>
            Speicherplatz
          </Txt>
          <Txt x={BAR_X + BAR_W + 14} y={(ySoc + yMin) / 2 + 22} fill={INK_SECONDARY}>
            Regulär entnehmbar
          </Txt>
          <Txt x={BAR_X + BAR_W + 14} y={(yMin + yBottom) / 2 - 3} fill={WARNING}>
            Geschützte
          </Txt>
          <Txt x={BAR_X + BAR_W + 14} y={(yMin + yBottom) / 2 + 13} fill={WARNING}>
            Notstromreserve
          </Txt>
        </svg>

        <dl className="mx-auto mt-4 grid max-w-[34rem] gap-x-6 gap-y-1.5 text-sm grid-cols-[1fr_auto]">
          {[
            ["Nutzbare Speicherkapazität", kwh(w.usableCapacityKwh)],
            ["Notstromreserve", kwh(w.reserveEffKwh)],
            ["Regulär nutzbarer Kapazitätsbereich", kwh(w.operatingCapacityKwh)],
            ["Aktueller Ladezustand", pct(w.soc)],
            ["Intern gespeicherte Energie", kwh(w.storedKwh)],
            ["Aktuell regulär entnehmbare interne Energie", kwh(w.dischargeableKwh)],
            ["Freier Speicherplatz", kwh(w.freeKwh)],
          ].map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-ink-secondary">{term}</dt>
              <dd className="methodik-metric tabular-nums text-ink text-right">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
