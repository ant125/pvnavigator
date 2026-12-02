/**
 * Shared day-chart rows for the homepage demo and result dayProfiles.
 * Display only: values are already simulated elsewhere.
 *
 * Hour mode is a pure aggregation of stored 15-minute energies. Mean power
 * for an hour is ΣkWh / 1 h. SOC is taken at the end of the hour.
 */

import type {
  TechnicalDayInterval,
  TechnicalDayProfilesReady,
  TechnicalDaySlice,
} from "@/lib/technicalDayProfiles";
import {
  STEPS_PER_DAY_15,
  STEPS_PER_HOUR_15,
  TIME_STEP_HOURS_15,
} from "../../../../../packages/pv-core";
import { DEMO, simulateDay, timeLabel, type Season } from "./model";

export type ChartResolution = "15min" | "1h";

/** One chart interval. Power fields are mean kW over the displayed step. */
export type EnergyDayChartRow = {
  index: number;
  /** Start clock label for the selected resolution. */
  startLabel: string;
  /** Exclusive end clock label for the selected resolution. */
  endLabel: string;
  pv: number;
  load: number;
  /** Highest 15-minute average load within a displayed hour, in kW. */
  loadPeakKw?: number;
  charge: number;
  discharge: number;
  soc: number;
  imported: number;
  exported: number;
  /**
   * Optional load split in mean kW. Present only when the stored intervals
   * carry household / heat-pump / EV energies.
   */
  household?: number;
  heatPump?: number;
  ev?: number;
};

export type EnergyDayChartScale = {
  powerMaxKw: number;
  powerTicks: number[];
  batteryMaxKw: number;
  /** Fixed homepage demo scale: matches the original SVG. */
  lockedDemo: boolean;
};

export type EnergyDayChartSource =
  | { kind: "demo" }
  | { kind: "result"; profiles: TechnicalDayProfilesReady }
  | { kind: "stored"; day: TechnicalDaySlice };

const DEMO_POWER_MAX_KW = 8;
const DEMO_POWER_TICKS = [0, 2, 4, 6, 8];
const DEMO_BATTERY_MAX_KW = DEMO.power;
const HOURS_PER_DAY = 24;
/** Duration of one displayed hour in hours (for kWh → kW). */
const HOUR_DURATION_HOURS = 1;

export function kwhToKw(kwh: number, stepHours: number = TIME_STEP_HOURS_15): number {
  return kwh / stepHours;
}

export function socFractionToPercent(soc: number): number {
  return soc * 100;
}

function niceCeil(value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) return 1;
  const padded = value * 1.05;
  const magnitude = 10 ** Math.floor(Math.log10(padded));
  const normalized = padded / magnitude;
  const nice =
    normalized <= 1
      ? 1
      : normalized <= 2
        ? 2
        : normalized <= 2.5
          ? 2.5
          : normalized <= 5
            ? 5
            : 10;
  return nice * magnitude;
}

function ticksForMax(max: number): number[] {
  const steps = 4;
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    out.push((max * i) / steps);
  }
  return out;
}

export function scaleForRows(
  rows: readonly EnergyDayChartRow[],
  lockedDemo: boolean
): EnergyDayChartScale {
  if (lockedDemo) {
    return {
      powerMaxKw: DEMO_POWER_MAX_KW,
      powerTicks: DEMO_POWER_TICKS,
      batteryMaxKw: DEMO_BATTERY_MAX_KW,
      lockedDemo: true,
    };
  }
  let powerPeak = 0;
  let batteryPeak = 0;
  for (const row of rows) {
    powerPeak = Math.max(powerPeak, row.pv, row.load);
    batteryPeak = Math.max(batteryPeak, row.charge, row.discharge);
  }
  const powerMaxKw = niceCeil(powerPeak);
  const batteryMaxKw = niceCeil(batteryPeak);
  return {
    powerMaxKw,
    powerTicks: ticksForMax(powerMaxKw),
    batteryMaxKw,
    lockedDemo: false,
  };
}

function intervalHasLoadSplit(step: TechnicalDayInterval): boolean {
  return (
    typeof step.householdLoadKwh === "number" &&
    typeof step.heatPumpLoadKwh === "number" &&
    typeof step.evLoadKwh === "number"
  );
}

function quarterHourRow(step: TechnicalDayInterval): EnergyDayChartRow {
  const row: EnergyDayChartRow = {
    index: step.index,
    startLabel: timeLabel(step.index),
    endLabel: timeLabel(step.index + 1),
    pv: kwhToKw(step.pvKwh),
    load: kwhToKw(step.loadKwh),
    charge: kwhToKw(step.batteryChargeKwh),
    discharge: kwhToKw(step.batteryDischargeKwh),
    soc: socFractionToPercent(step.soc),
    imported: kwhToKw(step.gridImportKwh),
    exported: kwhToKw(step.gridExportKwh),
  };
  if (intervalHasLoadSplit(step)) {
    row.household = kwhToKw(step.householdLoadKwh!);
    row.heatPump = kwhToKw(step.heatPumpLoadKwh!);
    row.ev = kwhToKw(step.evLoadKwh!);
  }
  return row;
}

/**
 * Aggregate four consecutive 15-minute energies into one hour.
 * Mean power = ΣkWh / 1 h. SOC = value at the end of the hour.
 */
export function aggregateIntervalsToHourRows(
  intervals: readonly TechnicalDayInterval[]
): EnergyDayChartRow[] {
  if (intervals.length !== STEPS_PER_DAY_15) {
    throw new Error(
      `Expected ${STEPS_PER_DAY_15} day-profile intervals, got ${intervals.length}`
    );
  }
  const rows: EnergyDayChartRow[] = [];
  for (let hour = 0; hour < HOURS_PER_DAY; hour++) {
    const start = hour * STEPS_PER_HOUR_15;
    const steps = intervals.slice(start, start + STEPS_PER_HOUR_15);
    if (steps.length !== STEPS_PER_HOUR_15) {
      throw new Error(`Hour ${hour} is missing quarter-hour steps`);
    }
    let pvKwh = 0;
    let loadKwh = 0;
    let loadPeakKw = 0;
    let chargeKwh = 0;
    let dischargeKwh = 0;
    let importKwh = 0;
    let exportKwh = 0;
    let householdKwh = 0;
    let heatPumpKwh = 0;
    let evKwh = 0;
    let hasSplit = true;
    for (const step of steps) {
      pvKwh += step.pvKwh;
      loadKwh += step.loadKwh;
      loadPeakKw = Math.max(loadPeakKw, kwhToKw(step.loadKwh));
      chargeKwh += step.batteryChargeKwh;
      dischargeKwh += step.batteryDischargeKwh;
      importKwh += step.gridImportKwh;
      exportKwh += step.gridExportKwh;
      if (!intervalHasLoadSplit(step)) {
        hasSplit = false;
      } else {
        householdKwh += step.householdLoadKwh!;
        heatPumpKwh += step.heatPumpLoadKwh!;
        evKwh += step.evLoadKwh!;
      }
    }
    const last = steps[STEPS_PER_HOUR_15 - 1];
    const row: EnergyDayChartRow = {
      index: hour,
      startLabel: timeLabel(start),
      endLabel: timeLabel(start + STEPS_PER_HOUR_15),
      pv: kwhToKw(pvKwh, HOUR_DURATION_HOURS),
      load: kwhToKw(loadKwh, HOUR_DURATION_HOURS),
      loadPeakKw,
      charge: kwhToKw(chargeKwh, HOUR_DURATION_HOURS),
      discharge: kwhToKw(dischargeKwh, HOUR_DURATION_HOURS),
      soc: socFractionToPercent(last.soc),
      imported: kwhToKw(importKwh, HOUR_DURATION_HOURS),
      exported: kwhToKw(exportKwh, HOUR_DURATION_HOURS),
    };
    if (hasSplit) {
      row.household = kwhToKw(householdKwh, HOUR_DURATION_HOURS);
      row.heatPump = kwhToKw(heatPumpKwh, HOUR_DURATION_HOURS);
      row.ev = kwhToKw(evKwh, HOUR_DURATION_HOURS);
    }
    rows.push(row);
  }
  return rows;
}

export function demoRowsForSeason(season: Season): EnergyDayChartRow[] {
  return simulateDay(season).map((row) => ({
    index: row.index,
    startLabel: timeLabel(row.index),
    endLabel: timeLabel(row.index + 1),
    pv: row.pv,
    load: row.load,
    charge: row.charge,
    discharge: row.discharge,
    soc: row.soc,
    imported: row.imported,
    exported: row.exported,
  }));
}

function sliceToRows(
  slice: TechnicalDaySlice,
  resolution: ChartResolution
): EnergyDayChartRow[] {
  if (slice.intervals.length !== STEPS_PER_DAY_15) {
    throw new Error(
      `Expected ${STEPS_PER_DAY_15} day-profile intervals, got ${slice.intervals.length}`
    );
  }
  if (resolution === "1h") {
    return aggregateIntervalsToHourRows(slice.intervals);
  }
  return slice.intervals.map(quarterHourRow);
}

export function resultRowsForSeason(
  profiles: TechnicalDayProfilesReady,
  season: Season,
  resolution: ChartResolution = "15min"
): EnergyDayChartRow[] {
  return sliceToRows(profiles.days[season], resolution);
}

export function rowsForStoredDay(
  day: TechnicalDaySlice,
  resolution: ChartResolution = "15min"
): EnergyDayChartRow[] {
  return sliceToRows(day, resolution);
}

export function rowsForSource(
  source: EnergyDayChartSource,
  season: Season,
  resolution: ChartResolution = "15min"
): EnergyDayChartRow[] {
  if (source.kind === "demo") return demoRowsForSeason(season);
  if (source.kind === "stored") return rowsForStoredDay(source.day, resolution);
  return resultRowsForSeason(source.profiles, season, resolution);
}

/** Keep the same clock hour when switching between 15 min and 1 h. */
export function mapIndexAcrossResolution(
  from: ChartResolution,
  to: ChartResolution,
  index: number
): number {
  if (from === to) return index;
  if (from === "15min" && to === "1h") {
    return Math.min(
      HOURS_PER_DAY - 1,
      Math.max(0, Math.floor(index / STEPS_PER_HOUR_15))
    );
  }
  return Math.min(
    STEPS_PER_DAY_15 - 1,
    Math.max(0, index * STEPS_PER_HOUR_15)
  );
}

export function maxIndexForResolution(resolution: ChartResolution): number {
  return resolution === "1h" ? HOURS_PER_DAY - 1 : STEPS_PER_DAY_15 - 1;
}

export function intervalCountForResolution(resolution: ChartResolution): number {
  return resolution === "1h" ? HOURS_PER_DAY : STEPS_PER_DAY_15;
}

/** SVG x spacing: 96×9 px or 24×36 px — same chart width. */
export function chartStepPx(resolution: ChartResolution): number {
  return resolution === "1h" ? 36 : 9;
}

export function chartBarWidth(resolution: ChartResolution): number {
  return resolution === "1h" ? 30 : 7;
}

export function chartBarInset(resolution: ChartResolution): number {
  return resolution === "1h" ? 3 : 1;
}

export function hasLoadBreakdown(row: EnergyDayChartRow): boolean {
  return (
    typeof row.household === "number" &&
    typeof row.heatPump === "number" &&
    typeof row.ev === "number"
  );
}

export function formatChartKw(value: number): string {
  return value.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatChartTick(value: number): string {
  if (Number.isInteger(value) || Math.abs(value - Math.round(value)) < 1e-9) {
    return String(Math.round(value));
  }
  return value.toLocaleString("de-DE", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });
}
