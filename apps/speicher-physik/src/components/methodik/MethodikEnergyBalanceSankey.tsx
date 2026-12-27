import type { ReactNode } from "react";

import { chargeIntervalBalance } from "@/lib/methodik/speichermodellBattery";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

/**
 * Abbildung 9 of `/methodik/physikalisches-speichermodell`: complete energy
 * balance of the worked charging interval as a Sankey-style diagram.
 *
 * All values come from `chargeIntervalBalance()` (production constants,
 * cross-checked against the battery kernel in the tests). Band heights are
 * proportional to the energy; flows that would be thinner than
 * `MIN_BAND` are drawn with that minimum height so they stay visible, and
 * every flow carries its value as text. The battery charge path (1,25 kWh) is
 * an intermediate node: it splits into the stored energy and the charge losses.
 */

const VIEW_W = 480;
const VIEW_H = 304;
const TOP = 14;
const SCALE = 120; // px per kWh
const GAP = 12;
const MIN_BAND = 3;
const NODE_W = 10;
const X1 = 106; // PV bar
const X2 = 216; // destination bar
const X3 = 338; // battery-internal bar

const INK = "var(--color-ink)";
const INK_SECONDARY = "var(--color-ink-secondary)";
const SURFACE = "var(--color-surface)";

type Band = { id: string; value: number; h: number; y: number };

const bandHeight = (kwh: number) => Math.max(kwh * SCALE, MIN_BAND);

function ribbon(x0: number, y0: number, h0: number, x1: number, y1: number, h1: number): string {
  const mx = (x0 + x1) / 2;
  return (
    `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1} ` +
    `L${x1},${y1 + h1} C${mx},${y1 + h1} ${mx},${y0 + h0} ${x0},${y0 + h0} Z`
  );
}

function valueText(kwh: number): string {
  return `${formatDeNumber(kwh, 5)} kWh`;
}

const TEXT_STYLE = {
  fontFamily: "inherit",
  fill: INK,
  stroke: SURFACE,
  strokeWidth: 3.5,
  paintOrder: "stroke" as const,
  strokeLinejoin: "round" as const,
};

function Label({
  x,
  y,
  name,
  value,
  anchor = "start",
  bold = false,
}: {
  x: number;
  y: number;
  name: string;
  value: number;
  anchor?: "start" | "end";
  bold?: boolean;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={13.5} {...TEXT_STYLE}>
      <tspan x={x} fontWeight={bold ? 700 : 600}>
        {name}
      </tspan>
      <tspan x={x} dy={15.5} fill={INK_SECONDARY} className="tabular-nums">
        {valueText(value)}
      </tspan>
    </text>
  );
}

export function MethodikEnergyBalanceSankey({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const b = chargeIntervalBalance();

  // Column 2: destinations of the PV energy, top to bottom.
  const dest: Band[] = [];
  let y = TOP;
  for (const [id, value] of [
    ["load", b.loadKwh],
    ["aux", b.auxKwh],
    ["charge", b.chargePathKwh],
    ["export", b.exportKwh],
  ] as const) {
    const h = bandHeight(value);
    dest.push({ id, value, h, y });
    y += h + GAP;
  }
  const destById = Object.fromEntries(dest.map((d) => [d.id, d])) as Record<string, Band>;

  // Column 1: PV bar, centred against the column of destinations.
  const destSpan = y - GAP - TOP;
  const pvTotalH = b.pvKwh * SCALE;
  const pvY = TOP + (destSpan - pvTotalH) / 2;
  // Source slices of the PV bar (true proportion; the minimum band only applies to the destination).
  let sy = pvY;
  const source: Record<string, number> = {};
  const sourceH: Record<string, number> = {};
  for (const d of dest) {
    source[d.id] = sy;
    sourceH[d.id] = d.value * SCALE;
    sy += sourceH[d.id];
  }

  // Column 3: split of the charge path.
  const charge = destById.charge;
  const storedH = b.storedKwh * SCALE;
  const lossH = Math.max(b.chargeLossKwh * SCALE, MIN_BAND);
  const storedY = charge.y;
  const lossY = charge.y + storedH + 4;
  const chargeSrcStored = charge.y;
  const chargeSrcLoss = charge.y + storedH;

  const colors = {
    pv: "color-mix(in srgb, var(--color-chart-marker) 30%, var(--color-surface))",
    load: "color-mix(in srgb, var(--color-ink-secondary) 22%, var(--color-surface))",
    aux: "color-mix(in srgb, var(--color-ink-secondary) 55%, var(--color-surface))",
    charge: "color-mix(in srgb, var(--color-accent) 22%, var(--color-surface))",
    export: "color-mix(in srgb, var(--color-chart-marker) 20%, var(--color-surface))",
    stored: "color-mix(in srgb, var(--color-accent) 38%, var(--color-surface))",
    loss: "var(--color-danger)",
  };
  const bars = {
    pv: "var(--color-chart-marker)",
    load: "var(--color-ink-secondary)",
    aux: "var(--color-ink)",
    charge: "var(--color-accent)",
    export: "var(--color-chart-marker)",
    stored: "var(--color-accent)",
    loss: "var(--color-danger)",
  };

  const lines = [
    `PV-Erzeugung ${valueText(b.pvKwh)}`,
    `Verbraucher ${valueText(b.loadKwh)}`,
    `Hilfsenergie ${valueText(b.auxKwh)}`,
    `Batterieladepfad ${valueText(b.chargePathKwh)}`,
    `Netzeinspeisung ${valueText(b.exportKwh)}`,
    `davon intern gespeichert ${valueText(b.storedKwh)}`,
    `davon Ladeverluste ${valueText(b.chargeLossKwh)}`,
  ];
  const summary =
    `Energiebilanz eines 15-Minuten-Ladeintervalls. ${lines.join("; ")}. ` +
    `Der Batterieladepfad ist kein Endziel, er teilt sich in intern gespeicherte Energie und Ladeverluste.`;

  return (
    <figure id="abbildung-9" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Beispiel: Energiebilanz eines Ladeintervalls (15 Minuten, 10 kWh Speicher)
        </p>
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label={summary}
          className="mx-auto mt-3 block h-auto w-full max-w-[540px]"
        >
          {/* PV → destinations */}
          {dest.map((d) => (
            <path
              key={`pv-${d.id}`}
              d={ribbon(X1 + NODE_W, source[d.id], sourceH[d.id], X2, d.y, d.h)}
              fill={colors[d.id as keyof typeof colors]}
            />
          ))}
          {/* charge path → internal */}
          <path
            d={ribbon(X2 + NODE_W, chargeSrcStored, storedH, X3, storedY, storedH)}
            fill={colors.stored}
          />
          <path
            d={ribbon(X2 + NODE_W, chargeSrcLoss, b.chargeLossKwh * SCALE, X3, lossY, lossH)}
            fill={colors.loss}
            fillOpacity={0.35}
          />

          {/* bars */}
          <rect x={X1} y={pvY} width={NODE_W} height={pvTotalH} fill={bars.pv} />
          {dest.map((d) => (
            <rect
              key={`bar-${d.id}`}
              x={X2}
              y={d.y}
              width={NODE_W}
              height={d.h}
              fill={bars[d.id as keyof typeof bars]}
            />
          ))}
          <rect x={X3} y={storedY} width={NODE_W} height={storedH} fill={bars.stored} />
          <rect x={X3} y={lossY} width={NODE_W} height={lossH} fill={bars.loss} />

          {/* labels */}
          <Label x={X1 - 6} y={pvY + pvTotalH / 2 - 8} anchor="end" name="PV-Erzeugung" value={b.pvKwh} bold />
          <Label x={X2 + NODE_W + 6} y={destById.load.y + destById.load.h / 2 - 8} name="Verbraucher" value={b.loadKwh} />
          <Label x={X2 + NODE_W + 6} y={destById.aux.y + destById.aux.h / 2 - 3} name="Hilfsenergie" value={b.auxKwh} />
          <Label x={X2 + NODE_W + 6} y={destById.export.y + destById.export.h / 2 - 8} name="Netzeinspeisung" value={b.exportKwh} />
          <Label x={X2 + NODE_W + 8} y={charge.y + 26} name="Batterieladepfad" value={b.chargePathKwh} bold />
          <Label x={X3 + NODE_W + 6} y={storedY + storedH / 2 - 8} name="Intern gespeichert" value={b.storedKwh} />
          <Label x={X3 + NODE_W + 6} y={lossY + lossH / 2 - 3} name="Ladeverluste" value={b.chargeLossKwh} />
        </svg>
        <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
          Bandhöhen maßstäblich zur Energie. Sehr kleine Flüsse (Hilfsenergie, Ladeverluste) sind
          mit einer Mindesthöhe gezeichnet und tragen ihren Zahlenwert im Text. Der
          Batterieladepfad ist ein Zwischenknoten, kein Endziel: seine {formatDeNumber(b.chargePathKwh, 5)}&nbsp;kWh
          teilen sich in die intern gespeicherte Energie und die Ladeverluste.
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
