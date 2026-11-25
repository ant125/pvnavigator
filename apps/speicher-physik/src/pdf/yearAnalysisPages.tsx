import React from "react";
import { Line, Link, Rect, Svg, Text, View } from "@react-pdf/renderer";

import { formatQuantityDe } from "@/lib/formatQuantityDe";

import type {
  PdfBarPattern,
  PdfDayPage,
  PdfFlowRow,
  PdfMonthPoint,
  PdfStackMonth,
  PdfYearPages,
} from "./yearAnalysisModel";

const SvgText = Text as unknown as React.ComponentType<Record<string, unknown>>;

const MM = 72 / 25.4;
const CONTENT_W = 210 * MM - 25 * MM - 20 * MM;
const ink = "#2c2c28";
const secondary = "#5c5a52";
const accent = "#2f4a3c";
const line = "#d9d2c4";
const grid = "#e4ddd0";
const PV_GREEN = "#3d6b54";
const CHARGE = "#2f4a3c";
const DISCHARGE = "#b45309";

const AXIS_LEFT = 36;
const AXIS_RIGHT = 2;
const PLOT_TOP = 8;
const LABEL_BAND = 16;
const PAGE6_PLOT = 214;
const FLOW_PLOT = 58;
const GAP_INTRO = 18;
const GAP_BETWEEN_CHARTS = 22;
const GAP_SOURCES = 14;
const GAP_FLOW = 14;
const SWATCH = 8;

function plain(value: string): string {
  return value.replaceAll("\u202F", "\u00A0");
}

const section = { marginTop: 0 };
const eyebrow = {
  fontFamily: "Plex",
  fontSize: 8,
  fontWeight: 600,
  letterSpacing: 1.3,
  textTransform: "uppercase" as const,
  color: accent,
  marginBottom: 2,
};
const title = {
  fontFamily: "Inter",
  fontSize: 15,
  fontWeight: 700,
  color: ink,
  marginBottom: 4,
};
const note = { fontSize: 8, lineHeight: 1.3, color: secondary, marginTop: 2 };
const rowLabel = { fontSize: 8, fontWeight: 600, color: ink };

function Heading({ eyebrowText, titleText }: { eyebrowText: string; titleText: string }) {
  return (
    <View>
      <Text style={eyebrow}>{eyebrowText}</Text>
      <Text style={title}>{titleText}</Text>
    </View>
  );
}

function Sources({ lines }: { lines: string[] }) {
  return (
    <View>
      {lines.map((entry) => (
        <Text key={entry} style={{ fontSize: 8, lineHeight: 1.3, color: secondary }}>
          {plain(entry)}
        </Text>
      ))}
    </View>
  );
}

function axisNumber(value: number): string {
  return plain(formatQuantityDe(value, 0));
}

const PATTERN_FILL: Record<PdfBarPattern, string> = {
  solid: "#2c2c28",
  hatch: "#b7c7bc",
  horizontal: "#efe6d4",
  vertical: "#8d928c",
};

function hatchSegment(
  x: number,
  y: number,
  width: number,
  height: number,
  offset: number,
): { x1: number; y1: number; x2: number; y2: number } | null {
  if (height <= 0) return null;
  const start = Math.max(0, -offset / height);
  const end = Math.min(1, (width - offset) / height);
  if (end <= start) return null;
  return {
    x1: x + offset + start * height,
    y1: y + height - start * height,
    x2: x + offset + end * height,
    y2: y + height - end * height,
  };
}

function PatternRect({
  x,
  y,
  width,
  height,
  pattern,
  fill,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  pattern: PdfBarPattern;
  fill?: string;
}) {
  if (width <= 0 || height <= 0.2) return null;
  const marks: React.ReactNode[] = [];
  if (pattern === "hatch") {
    for (let offset = -height; offset < width; offset += 3.2) {
      const segment = hatchSegment(x, y, width, height, offset);
      if (!segment) continue;
      marks.push(
        <Line
          key={`h-${offset}`}
          x1={segment.x1}
          y1={segment.y1}
          x2={segment.x2}
          y2={segment.y2}
          stroke={ink}
          strokeWidth={0.45}
        />,
      );
    }
  }
  if (pattern === "horizontal") {
    for (let yy = y + 2.2; yy < y + height; yy += 2.4) {
      marks.push(
        <Line
          key={`y-${yy}`}
          x1={x}
          x2={x + width}
          y1={yy}
          y2={yy}
          stroke={ink}
          strokeWidth={0.4}
        />,
      );
    }
  }
  if (pattern === "vertical") {
    for (let xx = x + 2; xx < x + width; xx += 2.6) {
      marks.push(
        <Line
          key={`x-${xx}`}
          x1={xx}
          x2={xx}
          y1={y}
          y2={y + height}
          stroke="#f7f4ef"
          strokeWidth={0.7}
        />,
      );
    }
  }
  return (
    <>
      <Rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={fill ?? PATTERN_FILL[pattern]}
        stroke={pattern === "solid" ? "none" : ink}
        strokeWidth={pattern === "solid" ? 0 : 0.4}
      />
      {marks}
    </>
  );
}

function MonthAxis({
  left,
  top,
  plotW,
  plotH,
  max,
  labels,
}: {
  left: number;
  top: number;
  plotW: number;
  plotH: number;
  max: number;
  labels: string[];
}) {
  const yOf = (value: number) => top + (1 - value / (max || 1)) * plotH;
  const slot = plotW / labels.length;
  const ticks = [max, max / 2, 0];
  return (
    <>
      {ticks.map((value) => (
        <Line
          key={value}
          x1={left}
          x2={left + plotW}
          y1={yOf(value)}
          y2={yOf(value)}
          stroke={grid}
          strokeWidth={0.6}
        />
      ))}
      {ticks.map((value) => (
        <SvgText
          key={`t-${value}`}
          x={left - 4}
          y={yOf(value) + (value === 0 ? -1 : 3)}
          textAnchor="end"
          style={{ fontFamily: "Plex", fontSize: 6.5, fill: secondary }}
        >
          {axisNumber(value)}
        </SvgText>
      ))}
      {labels.map((label, index) => (
        <SvgText
          key={label}
          x={left + slot * index + slot / 2}
          y={top + plotH + 12}
          textAnchor="middle"
          style={{ fontFamily: "Plex", fontSize: 6.5, fill: secondary }}
        >
          {label}
        </SvgText>
      ))}
    </>
  );
}

function chartHeight(plotH: number): number {
  return PLOT_TOP + plotH + LABEL_BAND;
}

function StackChart({
  months,
  legend,
  max,
  plotH,
}: {
  months: PdfStackMonth[];
  legend: { label: string; pattern: PdfBarPattern }[];
  max: number;
  plotH: number;
}) {
  const left = AXIS_LEFT;
  const plotW = CONTENT_W - left - AXIS_RIGHT;
  const slot = plotW / months.length;
  const barW = slot * 0.62;
  const yOf = (value: number) => PLOT_TOP + (1 - value / (max || 1)) * plotH;
  const keyPattern = new Map(
    months[0]?.segments.map((segment, index) => [
      segment.key,
      legend[index]?.pattern ?? "solid",
    ]) ?? [],
  );
  return (
    <Svg width={CONTENT_W} height={chartHeight(plotH)}>
      <MonthAxis
        left={left}
        top={PLOT_TOP}
        plotW={plotW}
        plotH={plotH}
        max={max}
        labels={months.map((month) => month.label)}
      />
      {months.map((month, index) => {
        let cursor = 0;
        const x = left + slot * index + (slot - barW) / 2;
        return month.segments.map((segment) => {
          const y = yOf(cursor + segment.kwh);
          const h = yOf(cursor) - y;
          cursor += segment.kwh;
          return (
            <PatternRect
              key={`${month.label}-${segment.key}`}
              x={x}
              y={y}
              width={barW}
              height={h}
              pattern={keyPattern.get(segment.key) ?? "solid"}
            />
          );
        });
      })}
    </Svg>
  );
}

function SingleChart({
  months,
  pattern,
  max,
  plotH,
  fill,
}: {
  months: PdfMonthPoint[];
  pattern: PdfBarPattern;
  max: number;
  plotH: number;
  fill?: string;
}) {
  const left = AXIS_LEFT;
  const plotW = CONTENT_W - left - AXIS_RIGHT;
  const slot = plotW / months.length;
  const barW = slot * 0.62;
  const yOf = (value: number) => PLOT_TOP + (1 - value / (max || 1)) * plotH;
  return (
    <Svg width={CONTENT_W} height={chartHeight(plotH)}>
      <MonthAxis
        left={left}
        top={PLOT_TOP}
        plotW={plotW}
        plotH={plotH}
        max={max}
        labels={months.map((month) => month.label)}
      />
      {months.map((month, index) => {
        const x = left + slot * index + (slot - barW) / 2;
        const y = yOf(month.kwh);
        return (
          <PatternRect
            key={month.label}
            x={x}
            y={y}
            width={barW}
            height={yOf(0) - y}
            pattern={pattern}
            fill={fill}
          />
        );
      })}
    </Svg>
  );
}

type LegendSample =
  | { kind: "bar"; pattern: PdfBarPattern; fill?: string }
  | { kind: "line"; dashed?: boolean };

const legendText = {
  fontSize: 8,
  lineHeight: 1,
  color: ink,
  paddingTop: 0.7,
};

function Legend({ items }: { items: { label: string; sample: LegendSample }[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {items.map((item) => (
        <View key={item.label} style={{ flexDirection: "row", alignItems: "center" }}>
          <Svg width={item.sample.kind === "line" ? 14 : SWATCH} height={SWATCH} style={{ marginRight: 4 }}>
            {item.sample.kind === "line" ? (
              <Line
                x1={0}
                x2={14}
                y1={SWATCH / 2}
                y2={SWATCH / 2}
                stroke={item.sample.dashed ? secondary : ink}
                strokeWidth={item.sample.dashed ? 0.8 : 1.15}
                strokeDasharray={item.sample.dashed ? "2 1.6" : undefined}
              />
            ) : (
              <PatternRect
                x={0}
                y={0}
                width={SWATCH}
                height={SWATCH}
                pattern={item.sample.pattern}
                fill={item.sample.fill}
              />
            )}
          </Svg>
          <Text style={legendText}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

function FlowChart({ row, max }: { row: PdfFlowRow; max: number }) {
  return (
    <View wrap={false}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 1 }}>
        <Text style={rowLabel}>{row.label}</Text>
        <Text style={{ fontFamily: "Plex", fontSize: 8, lineHeight: 1, color: ink }}>
          {plain(row.yearTotal)}
        </Text>
      </View>
      <SingleChart months={row.months} pattern={row.pattern} max={max} plotH={FLOW_PLOT} />
    </View>
  );
}

function DayCharts({ day }: { day: PdfDayPage }) {
  const left = 26;
  const plotW = CONTENT_W - left - 2;
  const powerH = 118;
  const batteryH = 108;
  const slot = plotW / 24;
  const barW = slot * 0.55;
  const powerY = (value: number) => 8 + (1 - value / (day.powerMaxKw || 1)) * (powerH - 22);
  const mid = 8 + (batteryH - 22) / 2;
  const batterySpan = (batteryH - 22) / 2;
  const batteryY = (value: number) => mid - (value / (day.batteryMaxKw || 1)) * batterySpan;
  const ticks = [0, 6, 12, 18, 24];
  return (
    <View>
      <Text style={{ fontSize: 8, color: secondary, marginBottom: 1 }}>
        {`PV-Erzeugung und Gesamtverbrauch, 0 bis ${plain(formatKw(day.powerMaxKw))}`}
      </Text>
      <Svg width={CONTENT_W} height={powerH}>
        <Line x1={left} x2={left + plotW} y1={powerY(0)} y2={powerY(0)} stroke={line} strokeWidth={0.6} />
        <SvgText x={left - 3} y={powerY(day.powerMaxKw) + 3} textAnchor="end" style={{ fontFamily: "Plex", fontSize: 6.5, fill: secondary }}>
          {plain(formatKw(day.powerMaxKw))}
        </SvgText>
        {day.hours.map((hour, index) => {
          const x = left + slot * index + (slot - barW) / 2;
          const y = powerY(hour.pvKw);
          return (
            <PatternRect
              key={hour.label}
              x={x}
              y={y}
              width={barW}
              height={Math.max(0, powerY(0) - y)}
              pattern="solid"
              fill={PV_GREEN}
            />
          );
        })}
        <StepLine
          left={left}
          slot={slot}
          values={day.hours.map((hour) => hour.loadKw)}
          yOf={powerY}
        />
        {ticks.map((hour) => (
          <SvgText
            key={hour}
            x={hour === 24 ? left + plotW : left + slot * hour}
            y={powerH - 2}
            textAnchor={hour === 0 ? "start" : hour === 24 ? "end" : "middle"}
            style={{ fontFamily: "Plex", fontSize: 6.5, fill: secondary }}
          >
            {`${hour} h`}
          </SvgText>
        ))}
      </Svg>
      <View style={{ marginTop: 1, marginBottom: 8 }}>
        <Legend
          items={[
            { label: "PV-Erzeugung", sample: { kind: "bar", pattern: "solid", fill: PV_GREEN } },
            { label: "Gesamtverbrauch", sample: { kind: "line" } },
          ]}
        />
      </View>
      {day.showStorage ? (
        <>
          <Text style={{ fontSize: 8, color: secondary, marginTop: 3 }}>
            {`Laden über null, Entladen unter null, ±${plain(formatKw(day.batteryMaxKw))}`}
            {day.powerLimitLabel ? ` · ${day.powerLimitLabel}` : ""}
          </Text>
          <Svg width={CONTENT_W} height={batteryH}>
            <Line x1={left} x2={left + plotW} y1={mid} y2={mid} stroke={ink} strokeWidth={0.6} />
            {day.powerLimitKw !== null ? (
              <>
                <Line
                  x1={left}
                  x2={left + plotW}
                  y1={batteryY(day.powerLimitKw)}
                  y2={batteryY(day.powerLimitKw)}
                  stroke={secondary}
                  strokeWidth={0.6}
                  strokeDasharray="2 2"
                />
                <Line
                  x1={left}
                  x2={left + plotW}
                  y1={batteryY(-day.powerLimitKw)}
                  y2={batteryY(-day.powerLimitKw)}
                  stroke={secondary}
                  strokeWidth={0.6}
                  strokeDasharray="2 2"
                />
              </>
            ) : null}
            {day.hours.map((hour, index) => {
              const x = left + slot * index + (slot - barW) / 2;
              return (
                <React.Fragment key={hour.label}>
                  <PatternRect
                    x={x}
                    y={batteryY(hour.chargeKw)}
                    width={barW}
                    height={Math.max(0, mid - batteryY(hour.chargeKw))}
                    pattern="solid"
                    fill={CHARGE}
                  />
                  <PatternRect
                    x={x}
                    y={mid}
                    width={barW}
                    height={Math.max(0, batteryY(-hour.dischargeKw) - mid)}
                    pattern="hatch"
                    fill={DISCHARGE}
                  />
                </React.Fragment>
              );
            })}
          </Svg>
          <View style={{ marginTop: 1 }}>
            <Legend
              items={[
                { label: "Laden", sample: { kind: "bar", pattern: "solid", fill: CHARGE } },
                { label: "Entladen", sample: { kind: "bar", pattern: "hatch", fill: DISCHARGE } },
                ...(day.powerLimitLabel
                  ? [{ label: "Leistungsgrenze", sample: { kind: "line" as const, dashed: true } }]
                  : []),
              ]}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

function formatKw(value: number): string {
  return `${Number.isInteger(value) ? String(value) : value.toLocaleString("de-DE", { maximumFractionDigits: 1 })} kW`;
}

function StepLine({
  left,
  slot,
  values,
  yOf,
}: {
  left: number;
  slot: number;
  values: number[];
  yOf: (value: number) => number;
}) {
  const points: React.ReactNode[] = [];
  values.forEach((value, index) => {
    const y = yOf(value);
    const x1 = left + slot * index;
    const x2 = x1 + slot;
    points.push(
      <Line key={`h-${index}`} x1={x1} x2={x2} y1={y} y2={y} stroke={ink} strokeWidth={1.1} />,
    );
    if (index > 0) {
      const previous = yOf(values[index - 1]);
      points.push(
        <Line key={`v-${index}`} x1={x1} x2={x1} y1={previous} y2={y} stroke={ink} strokeWidth={1.1} />,
      );
    }
  });
  return <>{points}</>;
}

function Facts({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={{ marginTop: 3 }}>
      {items.map((item) => (
        <View
          key={item.label}
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            borderBottomWidth: 0.4,
            borderBottomColor: line,
            paddingVertical: 1,
          }}
        >
          <Text style={{ fontSize: 8, color: secondary }}>{item.label}</Text>
          <Text style={{ fontFamily: "Plex", fontSize: 8, color: ink }}>{plain(item.value)}</Text>
        </View>
      ))}
    </View>
  );
}

function scaleSentence(max: number): string {
  return `Gemeinsame Skala 0 bis ${axisNumber(max)} kWh je Monat`;
}

export function YearAnalysisPdfPages({ pages }: { pages: PdfYearPages }) {
  const loadLegend = pages.consumption.loadLegend.map((item) => {
    const total = pages.consumption.componentTotals.find((entry) => entry.label === item.label);
    return {
      label: total ? `${item.label} ${plain(total.value)}` : item.label,
      sample: { kind: "bar" as const, pattern: item.pattern },
    };
  });
  return (
    <>
      <View break wrap={false} style={section}>
        <Heading eyebrowText="Jahresenergie" titleText="Verbrauch und PV-Erzeugung" />
        <Text style={note}>{plain(pages.consumption.scenario)}</Text>
        <Text style={note}>{pages.consumption.timeBasis}</Text>
        <View style={{ marginTop: GAP_INTRO }}>
          <Text style={rowLabel}>
            {`${pages.consumption.loadTitle} · Jahr ${plain(pages.consumption.loadYear)}`}
          </Text>
          <Text style={note}>{scaleSentence(pages.consumption.scaleMaxKwh)}</Text>
          <StackChart
            months={pages.consumption.loadMonths}
            legend={pages.consumption.loadLegend}
            max={pages.consumption.scaleMaxKwh}
            plotH={PAGE6_PLOT}
          />
          <Legend items={loadLegend} />
        </View>
        <View style={{ marginTop: GAP_BETWEEN_CHARTS }}>
          <Text style={rowLabel}>
            {`${pages.consumption.pvTitle} · Jahr ${plain(pages.consumption.pvYear)}`}
          </Text>
          <SingleChart
            months={pages.consumption.pvMonths}
            pattern="solid"
            fill={PV_GREEN}
            max={pages.consumption.scaleMaxKwh}
            plotH={PAGE6_PLOT}
          />
          <Legend
            items={[
              {
                label: "PV-Erzeugung",
                sample: { kind: "bar", pattern: "solid", fill: PV_GREEN },
              },
            ]}
          />
        </View>
        <View style={{ marginTop: GAP_SOURCES }}>
          <Sources lines={pages.consumption.sources} />
        </View>
      </View>

      <View break wrap={false} style={section}>
        <Heading eyebrowText="Jahresenergie" titleText="Energieflüsse" />
        <Text style={note}>{plain(pages.flows.scenario)}</Text>
        <Text style={note}>
          {`${scaleSentence(pages.flows.scaleMaxKwh)}. ${pages.flows.note}`}
        </Text>
        <View style={{ marginTop: GAP_FLOW }}>
          {pages.flows.rows.map((row, index) => (
            <View key={row.key} style={index === 0 ? undefined : { marginTop: GAP_FLOW }}>
              <FlowChart row={row} max={pages.flows.scaleMaxKwh} />
            </View>
          ))}
        </View>
        <Link
          src="#anhang-monate"
          style={{ fontSize: 9, color: accent, marginTop: 16, textDecoration: "underline" }}
        >
          {`Die zwölf Monatswerte stehen im Anhang${
            pages.monthTablePage ? ` (Seite ${pages.monthTablePage})` : ""
          }.`}
        </Link>
        <View
          style={{
            marginTop: 10,
            paddingTop: 6,
            borderTopWidth: 0.6,
            borderTopColor: line,
          }}
        >
          {pages.flows.rows.map((row) => (
            <Text
              key={row.definition}
              style={{ fontSize: 8, lineHeight: 1.3, color: secondary, marginBottom: 1 }}
            >
              {`${row.label}: ${row.definition}`}
            </Text>
          ))}
        </View>
        <View style={{ marginTop: GAP_SOURCES }}>
          <Text style={{ fontSize: 8, lineHeight: 1.3, color: secondary }}>{pages.flows.timeBasis}</Text>
          <View style={{ marginTop: 4 }}>
            <Sources lines={pages.flows.sources} />
          </View>
        </View>
      </View>

      {pages.days.map((day) => (
        <View break wrap={false} key={day.title} style={section}>
          <Heading eyebrowText="Tagesverlauf" titleText={day.title} />
          <Text style={note}>{plain(day.dateLine)}</Text>
          <Text style={note}>{plain(day.scenario)}</Text>
          <DayCharts day={day} />
          <Text style={{ ...rowLabel, marginTop: 12 }}>Tagesenergiebilanz</Text>
          <Facts items={day.balance} />
          {day.solar ? (
            <>
              <Text style={{ ...rowLabel, marginTop: 4 }}>Solarbedingungen</Text>
              <Facts items={day.solar} />
            </>
          ) : null}
          {day.notes.map((entry) => (
            <Text key={entry} style={note}>
              {entry}
            </Text>
          ))}
          <View style={{ marginTop: 4 }}>
            <Sources lines={day.sources} />
          </View>
        </View>
      ))}
    </>
  );
}
