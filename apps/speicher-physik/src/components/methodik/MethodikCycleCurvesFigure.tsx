"use client";

import { useMemo, useState, type PointerEvent, type ReactNode } from "react";

import type { C250Configuration, C250Curves } from "@/lib/methodik/c250Study";
import {
  compactConfigurationLabel,
  configurationLabel,
  evLabel,
  heatPumpLabel,
  limitLabel,
  limitSentence,
} from "@/lib/methodik/c250StudyDisplay";
import { formatDeNumber } from "@/lib/methodik/formatDe";

import { CHART, HALO, MethodikFigureShell } from "./MethodikFigureShell";
import { useElementSize } from "./useElementSize";

/**
 * Abbildung 3 of `/methodik/technische-speicherdimensionierung`: mean annual
 * equivalent DC full cycles of the 96 investigated configurations. The
 * segments between the 28 capacities are straight; nothing is interpolated or
 * smoothed. Pointer, touch, the selector and the slider inspect the same
 * stored values.
 */

type Shape = "circle" | "square" | "triangle";

const HIGHLIGHTS: readonly {
  id: string;
  color: string;
  dash?: string;
  shape: Shape;
}[] = [
  { id: "G01", color: "var(--color-ink)", dash: "2 4", shape: "circle" },
  { id: "G51", color: "var(--color-warning)", dash: "10 3 2 3", shape: "square" },
  { id: "G96", color: "var(--color-accent)", shape: "triangle" },
];
const SELECTED_COLOR = "var(--color-ink)";
const Y_MAX = 400;
const Y_TICKS = [0, 50, 100, 150, 200, 250, 300, 350, 400];
const X_TICKS = [3, 5, 10, 15, 20, 25, 30];

function Marker({ shape, x, y, color }: { shape: Shape; x: number; y: number; color: string }) {
  const style = { fill: color, stroke: CHART.surface, strokeWidth: 1.5 };
  if (shape === "circle") return <circle cx={x} cy={y} r={5.5} {...style} />;
  if (shape === "square") return <rect x={x - 5} y={y - 5} width={10} height={10} {...style} />;
  return <path d={`M${x} ${y - 7}L${x + 6.5} ${y + 5}H${x - 6.5}Z`} {...style} />;
}

/** Moves labels apart vertically; order and minimum distance are kept. */
function spread(labels: { id: string; y: number }[], distance: number) {
  const sorted = [...labels].sort((a, b) => a.y - b.y);
  sorted.forEach((label, i) => {
    if (i > 0) label.y = Math.max(label.y, sorted[i - 1].y + distance);
  });
  return new Map(sorted.map((label) => [label.id, label.y]));
}

export function MethodikCycleCurvesFigure({
  study,
  label,
  caption,
}: {
  study: C250Curves;
  label: string;
  caption: ReactNode;
}) {
  const { capacitiesKwh: sizes, configurations, thresholdCyclesPerYear: threshold } = study;
  const [selectedId, setSelectedId] = useState("G96");
  const [sizeIndex, setSizeIndex] = useState(() => sizes.indexOf(15));
  const [frameRef, { width, height }] = useElementSize<HTMLDivElement>({ width: 640, height: 432 });

  const narrow = width < 480;
  const left = 50;
  const right = width - 38;
  const top = narrow ? 24 : 12;
  const bottom = height - 48;
  const minKwh = sizes[0];
  const maxKwh = sizes[sizes.length - 1];
  const xOf = (kwh: number) => left + 8 + ((kwh - minKwh) / (maxKwh - minKwh)) * (right - left - 16);
  const yOf = (cycles: number) => bottom - (cycles / Y_MAX) * (bottom - top);

  const lines = useMemo(
    () =>
      new Map(
        configurations.map((c) => [
          c.id,
          c.meanCycles.map((v, i) => `${xOf(sizes[i]).toFixed(1)},${yOf(v).toFixed(1)}`).join(" "),
        ])
      ),
    // xOf and yOf depend on the measured size only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configurations, sizes, width, height]
  );

  const byId = (id: string): C250Configuration => {
    const found = configurations.find((c) => c.id === id);
    if (!found) throw new Error(`MethodikCycleCurvesFigure: no configuration ${id}`);
    return found;
  };
  const selected = byId(selectedId);
  const selectedStyle = HIGHLIGHTS.find((h) => h.id === selectedId);
  const size = sizes[sizeIndex];
  const cycles = selected.meanCycles[sizeIndex];
  const last = sizes.length - 1;
  const endLabels = [...new Set([...HIGHLIGHTS.map((h) => h.id), selectedId])];
  const labelY = spread(
    endLabels.map((id) => ({ id, y: yOf(byId(id).meanCycles[last]) })),
    14
  );

  const readout = `${selected.id} bei ${size}\u00a0kWh: ${formatDeNumber(cycles, 2)} äquivalente DC-Vollzyklen pro Jahr`;

  function positionOf(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    const y = ((event.clientY - rect.top) / rect.height) * height;
    const kwh = minKwh + ((x - left - 8) / (right - left - 16)) * (maxKwh - minKwh);
    const index = Math.min(last, Math.max(0, Math.round(kwh - minKwh)));
    return { index, y };
  }

  function selectNearest(event: PointerEvent<SVGSVGElement>) {
    const { index, y } = positionOf(event);
    const nearest = configurations.reduce((best, c) =>
      Math.abs(yOf(c.meanCycles[index]) - y) < Math.abs(yOf(best.meanCycles[index]) - y) ? c : best
    );
    setSizeIndex(index);
    setSelectedId(nearest.id);
  }

  const description =
    `${configurations.length} Kurven mit je ${sizes.length} untersuchten Kapazitäten von ${minKwh} bis ${maxKwh} kWh. ` +
    `Alle Kurven fallen mit zunehmender Speicherkapazität. Technischer Schwellenwert: ${threshold} Vollzyklen pro Jahr. ` +
    HIGHLIGHTS.map(({ id }) => {
      const c = byId(id);
      return `${configurationLabel(c)}: ${formatDeNumber(c.meanCycles[0], 0)} Vollzyklen bei ${minKwh} kWh, ${formatDeNumber(c.meanCycles[last], 0)} bei ${maxKwh} kWh. ${limitSentence(c, study)}`;
    }).join(" ");

  return (
    <MethodikFigureShell
      id="abbildung-3"
      kicker="Kapazitätsabhängiger Verlauf der äquivalenten DC-Vollzyklen"
      label={label}
      caption={caption}
    >
      <p className="mt-3 text-sm text-ink">
        <span className="text-ink-secondary">Ausgewählt: </span>
        <span className="font-semibold tabular-nums">{readout}</span>
      </p>
      <div ref={frameRef} className="mt-2 h-[22rem] w-full sm:h-[27rem]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-labelledby="abbildung-3-title abbildung-3-desc"
          className="block h-full w-full cursor-crosshair touch-pan-y select-none"
          fontFamily="inherit"
          fontSize={12}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse") setSizeIndex(positionOf(event).index);
          }}
          onPointerUp={selectNearest}
        >
          <title id="abbildung-3-title">
            Kapazitätsabhängiger Verlauf der äquivalenten DC-Vollzyklen
          </title>
          <desc id="abbildung-3-desc">{description}</desc>

          {Y_TICKS.map((tick) => (
            <g key={tick}>
              <line x1={left} x2={right} y1={yOf(tick)} y2={yOf(tick)} stroke={CHART.lineSoft} />
              <text x={left - 7} y={yOf(tick) + 4} textAnchor="end" fill={CHART.inkMuted}>
                {tick}
              </text>
            </g>
          ))}
          <line x1={left} x2={right} y1={bottom} y2={bottom} stroke={CHART.line} />
          {X_TICKS.map((tick) => (
            <g key={tick}>
              <line x1={xOf(tick)} x2={xOf(tick)} y1={bottom} y2={bottom + 4} stroke={CHART.line} />
              <text x={xOf(tick)} y={bottom + 18} textAnchor="middle" fill={CHART.inkMuted}>
                {tick}
              </text>
            </g>
          ))}
          <text x={(left + right) / 2} y={height - 8} textAnchor="middle" fontSize={13} fill={CHART.inkSecondary}>
            Nutzbare Speicherkapazität [kWh]
          </text>
          <text
            transform={`translate(15 ${(top + bottom) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={13}
            fill={CHART.inkSecondary}
          >
            Äquivalente DC-Vollzyklen pro Jahr
          </text>

          <g data-curves fill="none" stroke={CHART.line} strokeWidth={1} strokeOpacity={0.38}>
            {configurations.map((c) => (
              <polyline key={c.id} points={lines.get(c.id)} />
            ))}
          </g>

          <line
            x1={left}
            x2={right}
            y1={yOf(threshold)}
            y2={yOf(threshold)}
            stroke={CHART.ink}
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          {narrow ? (
            // No free space next to the line: the label moves above the curves.
            <line x1={right - 6} x2={right - 6} y1={yOf(374)} y2={yOf(threshold)} stroke={CHART.ink} />
          ) : null}
          <text
            x={right}
            y={narrow ? yOf(374) - 21 : yOf(threshold) - 14}
            textAnchor="end"
            fontWeight={600}
            fill={CHART.ink}
            {...HALO}
          >
            {narrow ? (
              <>
                <tspan x={right}>Technischer Schwellenwert –</tspan>
                <tspan x={right} dy={15}>
                  {threshold} Vollzyklen pro Jahr
                </tspan>
              </>
            ) : (
              `Technischer Schwellenwert – ${threshold} Vollzyklen pro Jahr`
            )}
          </text>

          {HIGHLIGHTS.map((h) => (
            <polyline
              key={h.id}
              points={lines.get(h.id)}
              fill="none"
              stroke={h.color}
              strokeWidth={h.id === selectedId ? 3 : 2.25}
              strokeDasharray={h.dash}
            />
          ))}
          {selectedStyle ? null : (
            <polyline points={lines.get(selectedId)} fill="none" stroke={SELECTED_COLOR} strokeWidth={3} />
          )}
          {HIGHLIGHTS.map((h) => {
            const c = byId(h.id);
            return c.limitKwh === null ? null : (
              <Marker
                key={h.id}
                shape={h.shape}
                color={h.color}
                x={xOf(c.limitKwh)}
                y={yOf(c.meanCycles[sizes.indexOf(c.limitKwh)])}
              />
            );
          })}
          {endLabels.map((id) => (
            <text
              key={id}
              x={right + 4}
              y={(labelY.get(id) ?? 0) + 4}
              fontWeight={id === selectedId ? 700 : 600}
              fill={HIGHLIGHTS.find((h) => h.id === id)?.color ?? SELECTED_COLOR}
            >
              {id}
            </text>
          ))}

          <line x1={xOf(size)} x2={xOf(size)} y1={yOf(cycles)} y2={bottom} stroke={CHART.ink} strokeDasharray="1 3" />
          <circle cx={xOf(size)} cy={yOf(cycles)} r={9} fill="none" stroke={CHART.ink} strokeWidth={1.5} />
        </svg>
      </div>

      <ul className="mt-3 space-y-1.5 text-xs leading-snug text-ink-secondary">
        {HIGHLIGHTS.map((h) => {
          const c = byId(h.id);
          return (
            <li key={h.id} className="flex items-start gap-2">
              <svg width={34} height={14} className="mt-px shrink-0" aria-hidden="true">
                <line x1={0} x2={34} y1={7} y2={7} stroke={h.color} strokeWidth={2.25} strokeDasharray={h.dash} />
                <Marker shape={h.shape} x={17} y={7} color={h.color} />
              </svg>
              <span>
                {configurationLabel(c)}. Markierung: technische Speichergrenze {limitLabel(c, study)}
              </span>
            </li>
          );
        })}
        <li className="flex items-start gap-2">
          <svg width={34} height={14} className="mt-px shrink-0" aria-hidden="true">
            <line x1={0} x2={34} y1={7} y2={7} stroke={CHART.line} strokeOpacity={0.6} />
          </svg>
          <span>Weitere untersuchte Konfigurationen</span>
        </li>
      </ul>

      <div className="mt-4 grid gap-4 border-t border-line-soft pt-4 sm:grid-cols-2 sm:gap-x-8">
        <label className="block min-w-0 text-sm text-ink">
          Konfiguration auswählen
          {/*
            The native select lies invisibly on top: phones enlarge its text to
            16 px, which would cut off the longest label. The box below shows it.
          */}
          <span className="relative mt-1.5 block">
            <select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
            >
              {configurations.map((c) => (
                <option key={c.id} value={c.id}>
                  {compactConfigurationLabel(c)}
                </option>
              ))}
            </select>
            <span
              aria-hidden="true"
              className="flex min-h-11 items-center justify-between gap-2 border border-field-border bg-field px-2 py-1.5 text-sm text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
            >
              <span data-selected-configuration>{compactConfigurationLabel(selected)}</span>
              <svg width={12} height={8} className="shrink-0">
                <path d="M1 1.5L6 6.5L11 1.5" fill="none" stroke="currentColor" strokeWidth={1.75} />
              </svg>
            </span>
          </span>
        </label>
        <label className="block min-w-0 text-sm text-ink">
          <span className="flex items-baseline justify-between gap-3">
            Nutzbare Speicherkapazität
            <span className="methodik-metric text-sm">{size}&nbsp;kWh</span>
          </span>
          <input
            type="range"
            min={minKwh}
            max={maxKwh}
            step={1}
            value={size}
            aria-valuetext={`${size} kWh, ${formatDeNumber(cycles, 2)} Vollzyklen pro Jahr`}
            onChange={(event) => setSizeIndex(sizes.indexOf(Number(event.target.value)))}
            className="mt-1.5 h-11 w-full cursor-pointer accent-[var(--color-accent)]"
          />
        </label>
      </div>

      <dl className="mt-3 grid gap-x-8 sm:grid-cols-2" aria-label="Ausgewählte Konfiguration">
        {[
          ["Konfiguration", selected.id],
          ["Installierte PV-Leistung", `${selected.pvKwp}\u00a0kWp`],
          ["Jährlicher Haushaltsverbrauch", `${formatDeNumber(selected.householdKwh, 0)}\u00a0kWh`],
          ["Wärmepumpe", heatPumpLabel(selected, study)],
          ["Elektroauto", evLabel(selected, study)],
          [`DC-Vollzyklen pro Jahr bei ${size}\u00a0kWh`, formatDeNumber(cycles, 2)],
          ["Technische Speichergrenze C250", limitLabel(selected, study)],
        ].map(([term, value]) => (
          // The last row takes the full width: it may hold a whole sentence.
          <div
            key={term}
            className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 text-sm last:sm:col-span-2"
          >
            <dt className="text-ink-secondary">{term}</dt>
            <dd className="text-right font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="sr-only" aria-live="polite">
        {readout}. {limitSentence(selected, study)}
      </p>

      <details className="mt-4 text-sm">
        <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-accent-text">
          Werte der hervorgehobenen Konfigurationen als Tabelle
        </summary>
        <table className="mt-1 w-full border-collapse text-sm">
          <caption className="sr-only">
            Mittlere jährliche äquivalente DC-Vollzyklen der Konfigurationen G01, G51 und G96
          </caption>
          <thead>
            <tr className="border-b border-line bg-surface-muted text-xs text-ink">
              <th scope="col" className="px-2 py-2 text-left font-semibold">Kapazität</th>
              {HIGHLIGHTS.map((h) => (
                <th key={h.id} scope="col" className="px-2 py-2 text-right font-semibold">{h.id}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sizes.map((kwh, i) => (
              <tr key={kwh} className="border-b border-line-soft">
                <th scope="row" className="px-2 py-1.5 text-left font-medium text-ink">{kwh}&nbsp;kWh</th>
                {HIGHLIGHTS.map((h) => (
                  <td key={h.id} className="px-2 py-1.5 text-right font-mono tabular-nums text-ink-secondary">
                    {formatDeNumber(byId(h.id).meanCycles[i], 2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </MethodikFigureShell>
  );
}
