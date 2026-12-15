"use client";

import {
  CartesianGrid,
  Label,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  useChartWidth,
  usePlotArea,
  type LabelProps,
} from "recharts";

import { formatEur, formatNumberDe } from "./format";

/** Chart tokens from globals.css; Recharts forwards `var(...)` unchanged. */
const CHART = {
  grid: "var(--color-chart-grid)",
  axis: "var(--color-chart-axis)",
  line15: "var(--color-chart-line)",
  line10: "var(--color-chart-line-secondary)",
  reference: "var(--color-chart-reference)",
  surface: "var(--color-surface)",
} as const;

/** Same box as the SPEICHERGRENZE capacity chart. */
const CHART_BOX_CLASS = "h-[392px] w-full min-w-0 max-w-full lg:h-[267px]";
const CHART_MARGIN = { top: 32, right: 24, left: 8, bottom: 12 } as const;
const LABEL_FONT_PX = 12;

export type BenefitChartPoint = {
  capacityKwh: number;
  after10YearsEur: number;
  after15YearsEur: number;
};

/** Display-only euro axis: one step size, zero included, at most 5 intervals. */
function buildYAxisScale(values: number[]): { domain: [number, number]; ticks: number[] } {
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const candidates = [500, 1000, 2000, 2500, 5000, 10000, 20000];
  const step =
    candidates.find((s) => Math.ceil(rawMax / s) - Math.floor(rawMin / s) <= 5) ?? 50000;
  const min = Math.floor(rawMin / step) * step;
  const max = Math.max(Math.ceil(rawMax / step) * step, min + step);
  const ticks: number[] = [];
  for (let value = min; value <= max; value += step) ticks.push(value);
  return { domain: [min, max], ticks };
}

/**
 * Conservative text width for 12px Inter; enough to decide placement.
 * Capitals (the SPEICHERGRENZE brand) are wider than lower case.
 */
function estimateWidth(text: string): number {
  let em = 0;
  for (const ch of text) em += ch === " " ? 0.3 : ch !== ch.toLowerCase() ? 0.72 : 0.58;
  return em * LABEL_FONT_PX;
}

/**
 * Marker caption, placed like the SPEICHERGRENZE boundary label: to the side
 * with room, inside the chart. The marker is always named in full; when one
 * line does not fit (narrow screens) the caption wraps onto two lines above
 * the plot instead of being shortened.
 */
function ReferenceCaption({
  viewBox,
  name,
  value,
}: LabelProps & { name: string; value: string }) {
  const plot = usePlotArea();
  const chartWidth = useChartWidth();
  if (!viewBox || typeof viewBox !== "object" || !("width" in viewBox)) return null;
  const { x, y, width } = viewBox as { x: number; y: number; width: number };
  if (![x, y, width].every(Number.isFinite) || !plot || typeof chartWidth !== "number") return null;
  const markerX = x + width / 2;
  const left = plot.x;
  const right = chartWidth - 4;
  const fits = (lines: string[], anchor: "start" | "end") => {
    const w = Math.max(...lines.map(estimateWidth));
    return anchor === "start" ? markerX + 6 + w <= right : markerX - 6 - w >= left;
  };
  const oneLine = [`${name} · ${value}`];
  const twoLines = [name, value];
  const options: Array<[string[], "start" | "end"]> = [
    [oneLine, "start"],
    [oneLine, "end"],
    [twoLines, "start"],
    [twoLines, "end"],
  ];
  const placed = options.find(([l, a]) => fits(l, a));
  const [lines, anchor] = placed ?? [twoLines, "start" as const];
  // Very narrow charts: keep both lines whole by shifting them left, still
  // above the plot (they never cross the marker line, which starts at the
  // plot top).
  const textX = placed
    ? anchor === "start"
      ? markerX + 6
      : markerX - 6
    : Math.max(2, Math.min(markerX + 6, right - Math.max(...twoLines.map(estimateWidth))));
  const lineHeight = LABEL_FONT_PX + 2;
  return (
    <text
      x={textX}
      // Two lines sit closer to the plot so both stay inside the top margin.
      y={lines.length === 1 ? y - 10 : y - 6 - lineHeight}
      textAnchor={anchor}
      fill={CHART.reference}
      fontSize={LABEL_FONT_PX}
    >
      {lines.map((line, i) => (
        <tspan key={line} x={textX} dy={i === 0 ? 0 : lineHeight}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function BenefitChart({
  data,
  planningCapacityKwh,
  selectedCapacityKwh,
  onSelectCapacity,
}: {
  data: BenefitChartPoint[];
  /** Null: no planning size available for this report; no marker is drawn. */
  planningCapacityKwh: number | null;
  selectedCapacityKwh: number;
  onSelectCapacity: (capacityKwh: number) => void;
}) {
  const { domain, ticks } = buildYAxisScale(
    data.flatMap((p) => [p.after10YearsEur, p.after15YearsEur]),
  );
  const markerName = "Planungsgröße aus SPEICHERGRENZE";
  const markerValue =
    planningCapacityKwh === null ? "" : `${formatNumberDe(planningCapacityKwh)}\u00a0kWh`;

  function renderDot(
    series: "10" | "15",
    props: { cx?: number; cy?: number; payload?: BenefitChartPoint; index?: number },
  ) {
    const { cx, cy, payload, index } = props;
    if (typeof cx !== "number" || typeof cy !== "number" || !payload) {
      return <g key={`${series}-${index}`} />;
    }
    const selected = payload.capacityKwh === selectedCapacityKwh;
    const color = series === "15" ? CHART.line15 : CHART.line10;
    return (
      <circle
        key={`${series}-${payload.capacityKwh}`}
        cx={cx}
        cy={cy}
        r={selected ? 6 : 3}
        fill={color}
        stroke={selected ? CHART.surface : "none"}
        strokeWidth={selected ? 2 : 0}
      />
    );
  }

  return (
    <div className="w-full min-w-0 max-w-full">
      <ul className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-secondary">
        <li className="inline-flex items-center gap-2">
          <span className="h-[3px] w-5 bg-chart-line" aria-hidden />
          Nach 15 Jahren
        </li>
        <li className="inline-flex items-center gap-2">
          <span className="h-[3px] w-5 bg-chart-line-secondary" aria-hidden />
          Nach 10 Jahren
        </li>
        {planningCapacityKwh !== null ? (
          <li className="inline-flex items-center gap-2">
            <span className="h-3 w-px bg-chart-reference" aria-hidden />
            {markerName}
          </li>
        ) : null}
      </ul>
      <div className={`${CHART_BOX_CLASS} cursor-pointer`}>
        <ResponsiveContainer>
          <LineChart
            data={data}
            margin={CHART_MARGIN}
            onClick={(state) => {
              const label = Number(state?.activeLabel);
              if (Number.isFinite(label)) onSelectCapacity(label);
            }}
          >
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis
              dataKey="capacityKwh"
              stroke={CHART.axis}
              tick={{ fill: CHART.axis, fontSize: 12 }}
              tickMargin={6}
              padding={{ left: 8, right: 8 }}
              tickFormatter={(value: number) => formatNumberDe(Number(value))}
            />
            <YAxis
              domain={domain}
              ticks={ticks}
              stroke={CHART.axis}
              tick={{ fill: CHART.axis, fontSize: 12 }}
              tickMargin={8}
              width={56}
              tickFormatter={(value: number) => formatNumberDe(Number(value))}
            />
            {planningCapacityKwh !== null ? (
              <ReferenceLine
                x={planningCapacityKwh}
                stroke={CHART.reference}
                strokeWidth={2}
                label={
                  <Label
                    position="top"
                    content={<ReferenceCaption name={markerName} value={markerValue} />}
                  />
                }
              />
            ) : null}
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const point = payload[0]?.payload as BenefitChartPoint | undefined;
                if (!point) return null;
                return (
                  <div className="rounded-md border border-tooltip-border bg-tooltip-bg px-3 py-2 text-sm text-tooltip-ink shadow-sm">
                    <div className="font-semibold">Speichergröße: {label} kWh</div>
                    <div>Nach 10 Jahren: {formatEur(point.after10YearsEur)}</div>
                    <div>Nach 15 Jahren: {formatEur(point.after15YearsEur)}</div>
                  </div>
                );
              }}
              cursor={{ stroke: CHART.axis, strokeWidth: 1, strokeDasharray: "4 4", opacity: 0.4 }}
            />
            <Line
              type="monotone"
              dataKey="after10YearsEur"
              name="Nach 10 Jahren"
              stroke={CHART.line10}
              strokeWidth={2}
              dot={(props) => renderDot("10", props)}
              activeDot={{ r: 5, stroke: CHART.line10, strokeWidth: 2, fill: CHART.surface }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="after15YearsEur"
              name="Nach 15 Jahren"
              stroke={CHART.line15}
              strokeWidth={3}
              dot={(props) => renderDot("15", props)}
              activeDot={{ r: 6, stroke: CHART.line15, strokeWidth: 2, fill: CHART.surface }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        Speichergröße in kWh nutzbarer Kapazität beim Kauf · Nutzen in Euro, kumuliert
      </p>
    </div>
  );
}
