"use client";

import { useId, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  PV_ERZEUGUNG_REFERENCE_QUERY_URL,
  PV_ERZEUGUNG_WEATHER_YEARS,
  computePvErzeugungWeatherStats,
  formatPvErzeugungNumberDe,
} from "@/lib/methodik/pvErzeugungWeatherYears";
import { MethodikTable } from "@/components/methodik/MethodikTable";

type ChartRow = {
  year: number;
  yieldKwh: number;
  deltaKwh: number;
};

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly { payload: ChartRow }[];
}) {
  if (!active || !payload?.[0]) return null;
  const row = payload[0].payload;
  return (
    <div
      className="border px-3 py-2 text-xs shadow-sm"
      style={{
        background: "var(--color-tooltip-bg)",
        borderColor: "var(--color-tooltip-border)",
        color: "var(--color-tooltip-ink)",
      }}
    >
      <p className="font-semibold">Wetterjahr {row.year}</p>
      <p className="mt-1">
        Jahresertrag: {formatPvErzeugungNumberDe(row.yieldKwh, 3)} kWh
      </p>
      <p>
        Abweichung vom Mittelwert:{" "}
        {formatPvErzeugungNumberDe(row.deltaKwh, 2)} kWh
      </p>
    </div>
  );
}

export function MethodikWetterjahreChart() {
  const labelId = useId();
  const [showTable, setShowTable] = useState(false);
  const [showQuery, setShowQuery] = useState(false);
  const stats = useMemo(() => computePvErzeugungWeatherStats(), []);
  const data = useMemo<ChartRow[]>(
    () =>
      PV_ERZEUGUNG_WEATHER_YEARS.map((row) => ({
        year: row.year,
        yieldKwh: row.yieldKwh,
        deltaKwh: row.yieldKwh - stats.meanKwh,
      })),
    [stats.meanKwh]
  );

  return (
    <figure
      id="historische-wetterjahre-chart"
      className="my-6 border border-line bg-surface px-3 py-4 sm:px-5"
      aria-labelledby={labelId}
    >
      <figcaption id={labelId} className="methodik-kicker-muted">
        Historische Wetterjahre der Referenzabfrage
      </figcaption>
      <div className="mt-4 h-72 w-full min-w-0 sm:h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 12, right: 8, left: 4, bottom: 8 }}
          >
            <CartesianGrid
              stroke="var(--color-chart-grid)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="year"
              tick={{ fill: "var(--color-chart-axis)", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "var(--color-chart-axis)" }}
            />
            <YAxis
              domain={[0, "auto"]}
              tick={{ fill: "var(--color-chart-axis)", fontSize: 11 }}
              tickFormatter={(value: number) =>
                formatPvErzeugungNumberDe(value, 0)
              }
              width={56}
              label={{
                value: "kWh",
                angle: -90,
                position: "insideLeft",
                fill: "var(--color-ink-muted)",
                fontSize: 11,
              }}
            />
            <Tooltip content={<ChartTooltip />} />
            <ReferenceLine
              y={stats.meanKwh}
              stroke="var(--color-ink)"
              strokeDasharray="4 4"
              label={{
                value: "Mittelwert",
                position: "insideTopRight",
                fill: "var(--color-ink-muted)",
                fontSize: 11,
              }}
            />
            <Bar dataKey="yieldKwh" name="Jahresertrag" maxBarSize={28}>
              {data.map((row) => {
                const isRep = row.year === stats.representativeYear;
                const isExt =
                  row.yieldKwh === stats.minKwh || row.yieldKwh === stats.maxKwh;
                return (
                  <Cell
                    key={row.year}
                    fill={
                      isRep
                        ? "var(--color-accent)"
                        : isExt
                          ? "var(--color-ink)"
                          : "var(--color-chart-line)"
                    }
                    opacity={isRep || isExt ? 1 : 0.72}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
        Accent: ertragsbezogen repräsentatives Wetterjahr {stats.representativeYear}.
        Dunkle Balken: Minimum und Maximum. Y-Achse beginnt bei 0.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="border border-line px-3 py-1.5 text-sm text-ink-secondary hover:border-line-strong"
          onClick={() => setShowTable((value) => !value)}
        >
          {showTable ? "Tabelle ausblenden" : "Tabelle der 15 Wetterjahre"}
        </button>
        <button
          type="button"
          className="border border-line px-3 py-1.5 text-sm text-ink-secondary hover:border-line-strong"
          onClick={() => setShowQuery((value) => !value)}
        >
          {showQuery ? "API-Abfrage ausblenden" : "Technische API-Abfrage"}
        </button>
      </div>
      {showTable ? (
        <div className="mt-4">
          <MethodikTable
            columns={[
              { key: "year", header: "Wetterjahr", numeric: true },
              { key: "yield", header: "Jahresertrag in kWh", numeric: true },
            ]}
            rows={PV_ERZEUGUNG_WEATHER_YEARS.map((row) => [
              String(row.year),
              formatPvErzeugungNumberDe(row.yieldKwh, 3),
            ])}
          />
        </div>
      ) : null}
      {showQuery ? (
        <div className="mt-4 border border-line-soft bg-surface-muted px-3 py-3">
          <p className="text-xs font-semibold text-ink">
            PVGIS-5.2-Referenzabfrage (statische Dokumentation)
          </p>
          <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-ink-secondary">
            {PV_ERZEUGUNG_REFERENCE_QUERY_URL}
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            Die Seite lädt keine Live-Daten von PVGIS. Der Graph verwendet den
            geprüften statischen Datensatz.
          </p>
        </div>
      ) : null}
    </figure>
  );
}
