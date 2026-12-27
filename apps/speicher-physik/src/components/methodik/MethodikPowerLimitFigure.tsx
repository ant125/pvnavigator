import {
  maxPowerKw,
  powerLimitSegments,
  simulatedCapacitiesKwh,
} from "@/lib/methodik/speichermodellBattery";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

/**
 * Abbildung 5 of `/methodik/physikalisches-speichermodell`: capacity-
 * dependent power limit P_max(C) of the production model as a step
 * function with the simulated integer capacities.
 *
 * The function and the capacity series are evaluated from `@pv-core`
 * (`powerLimitSegments`, `simulatedCapacitiesKwh`). The drawing is a model
 * assumption: there are no measured data and no interpolation.
 */

const INK = "var(--color-ink)";
const INK_SECONDARY = "var(--color-ink-secondary)";
const INK_MUTED = "var(--color-ink-muted)";
const LINE = "var(--color-line-strong)";
const LINE_SOFT = "var(--color-line-soft)";
const SURFACE = "var(--color-surface)";
const ACCENT = "var(--color-accent)";

const VIEW_W = 460;
const VIEW_H = 282;
const LEFT = 52;
const RIGHT = 440;
const TOP = 16;
const BOTTOM = 232;
const Y_MAX_KW = 6;
const Y_TICKS_KW = [0, 1, 2, 3, 4, 5, 6];
const X_TICKS_KWH = [3, 5, 10, 15, 20, 25, 30];

const de = (value: number) => formatDeNumber(value, 0, 1);

export function MethodikPowerLimitFigure({
  label,
  caption,
}: {
  label: string;
  caption: string;
}) {
  const capacities = simulatedCapacitiesKwh();
  const lower = capacities[0];
  const upper = capacities[capacities.length - 1];
  const segments = powerLimitSegments(lower, upper);
  if (segments.length !== 2) {
    throw new Error("MethodikPowerLimitFigure: expected a two-step power limit");
  }
  const upperStep = segments[1];
  const xOf = (kwh: number) => LEFT + ((kwh - lower) / (upper - lower)) * (RIGHT - LEFT);
  const yOf = (kw: number) => BOTTOM - (kw / Y_MAX_KW) * (BOTTOM - TOP);

  const title = "Kapazitätsabhängige Leistungsgrenze des Batteriemodells";
  const description =
    "Stufenfunktion der maximalen Lade- und Entladeleistung über der nutzbaren Speicherkapazität von " +
    `${lower} bis ${upper} kWh. ` +
    segments
      .map(
        (segment, i) =>
          `${i === 0 ? "Bis" : "Über"} ${de(i === 0 ? segment.toKwh : segment.fromKwh)} kWh${
            i === 0 ? "" : " bis " + de(segment.toKwh) + " kWh"
          }: ${de(segment.powerKw)} kW.`
      )
      .join(" ") +
    ` Eingezeichnet sind die ${capacities.length} simulierten ganzzahligen Kapazitäten. ` +
    "Die Funktion ist eine Modellannahme und keine gemessene oder interpolierte Kennlinie.";

  return (
    <figure id="abbildung-5" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">Modellfunktion, keine Messdaten</p>
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-labelledby="abb5-title abb5-desc"
          className="mx-auto mt-3 block h-auto w-full max-w-[36rem]"
        >
          <title id="abb5-title">{title}</title>
          <desc id="abb5-desc">{description}</desc>

          {Y_TICKS_KW.map((kw) => (
            <g key={kw}>
              <line
                x1={LEFT}
                x2={RIGHT}
                y1={yOf(kw)}
                y2={yOf(kw)}
                stroke={LINE_SOFT}
                strokeWidth={kw === 0 ? 0 : 1}
              />
              <text
                x={LEFT - 8}
                y={yOf(kw) + 4}
                textAnchor="end"
                fontSize={13}
                fill={INK_MUTED}
                fontFamily="inherit"
              >
                {kw}
              </text>
            </g>
          ))}
          <line x1={LEFT} x2={RIGHT} y1={BOTTOM} y2={BOTTOM} stroke={LINE} />
          <line x1={LEFT} x2={LEFT} y1={TOP} y2={BOTTOM} stroke={LINE} />
          {X_TICKS_KWH.map((kwh) => (
            <g key={kwh}>
              <line x1={xOf(kwh)} x2={xOf(kwh)} y1={BOTTOM} y2={BOTTOM + 4} stroke={LINE} />
              <text
                x={xOf(kwh)}
                y={BOTTOM + 18}
                textAnchor="middle"
                fontSize={13}
                fill={INK_MUTED}
                fontFamily="inherit"
              >
                {kwh}
              </text>
            </g>
          ))}
          <text
            x={(LEFT + RIGHT) / 2}
            y={BOTTOM + 40}
            textAnchor="middle"
            fontSize={13}
            fill={INK_SECONDARY}
            fontFamily="inherit"
          >
            Nutzbare Speicherkapazität [kWh]
          </text>
          <text
            transform={`translate(13 ${(TOP + BOTTOM) / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize={13}
            fill={INK_SECONDARY}
            fontFamily="inherit"
          >
            Maximale Lade- und Entladeleistung [kW]
          </text>

          {/* Step function: horizontal runs and dashed jumps */}
          {segments.map((segment, i) => (
            <g key={segment.fromKwh}>
              <line
                x1={xOf(segment.fromKwh)}
                x2={xOf(segment.toKwh)}
                y1={yOf(segment.powerKw)}
                y2={yOf(segment.powerKw)}
                stroke={ACCENT}
                strokeWidth={2.5}
              />
              {i > 0 ? (
                <>
                  <line
                    x1={xOf(segment.fromKwh)}
                    x2={xOf(segment.fromKwh)}
                    y1={yOf(segments[i - 1].powerKw)}
                    y2={yOf(segment.powerKw)}
                    stroke={ACCENT}
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                  {/* the upper step does not include its lower bound */}
                  <circle
                    cx={xOf(segment.fromKwh)}
                    cy={yOf(segment.powerKw)}
                    r={4}
                    fill={SURFACE}
                    stroke={ACCENT}
                    strokeWidth={1.5}
                  />
                </>
              ) : null}
              <text
                x={i === 0 ? xOf(segments[1].fromKwh) + 10 : (xOf(segment.fromKwh) + xOf(segment.toKwh)) / 2}
                y={i === 0 ? yOf(segment.powerKw) + 4 : yOf(segment.powerKw) - 10}
                textAnchor={i === 0 ? "start" : "middle"}
                fontSize={13}
                fontWeight={600}
                fill={INK}
                fontFamily="inherit"
              >
                {i === 0
                  ? `${de(segment.powerKw)} kW (bis ${de(segment.toKwh)} kWh)`
                  : `${de(segment.powerKw)} kW (über ${de(segment.fromKwh)} kWh)`}
              </text>
            </g>
          ))}

          {/* Simulated integer capacities */}
          {capacities.map((c) => (
            <circle
              key={c}
              cx={xOf(c)}
              cy={yOf(maxPowerKw(c))}
              r={3.2}
              fill={ACCENT}
              stroke={SURFACE}
              strokeWidth={1}
            />
          ))}

        </svg>
        <p className="mx-auto mt-2 flex max-w-[36rem] flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 bg-accent" aria-hidden="true" />
            Modellfunktion P<sub>max</sub>(C), eigene Annahme
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            simulierte Kapazitäten (ganzzahlig, {lower}–{upper} kWh)
          </span>
        </p>
        <p className="mx-auto mt-2 max-w-[36rem] text-xs leading-relaxed text-ink-secondary">
          Die Kurve ist eine Modellfunktion. Sie ist weder aus Messdaten
          interpoliert noch an ein Gerät angepasst. Der offene Kreis bei {de(upperStep.fromKwh)} kWh
          kennzeichnet, dass die Stufe von {de(upperStep.powerKw)} kW erst
          oberhalb von {de(upperStep.fromKwh)} kWh gilt.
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
