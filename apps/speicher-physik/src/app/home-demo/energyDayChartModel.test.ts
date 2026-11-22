import { describe, expect, it } from "vitest";

import type { TechnicalDayProfilesReady } from "@/lib/technicalDayProfiles";
import {
  TECHNICAL_DAY_PROFILE_NOTE,
  TECHNICAL_DAY_PROFILE_UNITS,
} from "@/lib/technicalDayProfiles";

import {
  aggregateIntervalsToHourRows,
  demoRowsForSeason,
  formatChartKw,
  hasLoadBreakdown,
  kwhToKw,
  mapIndexAcrossResolution,
  resultRowsForSeason,
  rowsForSource,
  scaleForRows,
  socFractionToPercent,
} from "./energyDayChartModel";
import { DEMO } from "./model";

function makeProfiles(
  overrides?: Partial<TechnicalDayProfilesReady>,
  withLoadSplit = false
): TechnicalDayProfilesReady {
  const intervals = Array.from({ length: 96 }, (_, index) => {
    const hour = Math.floor(index / 4);
    const base = {
      index,
      yearIndex: 16320 + index,
      start: `${String(hour).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
      pvKwh: hour === 12 ? 1.5 : 0.1,
      loadKwh: 0.25,
      batteryChargeKwh: hour === 12 ? 0.5 : 0,
      batteryDischargeKwh: index === 10 ? 0.5 : 0,
      soc: 0.4 + index * 0.001,
      gridImportKwh: 0.05,
      gridExportKwh: 0.02,
    };
    if (!withLoadSplit) return base;
    return {
      ...base,
      householdLoadKwh: 0.1,
      heatPumpLoadKwh: 0.1,
      evLoadKwh: 0.05,
    };
  });
  const day = {
    label: "20. Juni",
    month: 6,
    day: 20,
    date: "2014-06-20",
    yearIndexStart: 16320,
    socStartKwh: 4,
    intervals,
  };
  return {
    status: "ready",
    note: TECHNICAL_DAY_PROFILE_NOTE,
    units: TECHNICAL_DAY_PROFILE_UNITS,
    weatherYear: 2014,
    weatherDatabase: "PVGIS-SARAH2",
    pvYieldKwh: 9000,
    averagePvYieldKwhAnnual: 9100,
    technicalCapacityKwh: 15,
    batteryModelVersion: "1.1.0",
    timeStepHours: 0.25,
    backupReserveKwh: 0,
    ...(withLoadSplit
      ? { loadComponents: { heatPumpEnabled: true, evEnabled: true } }
      : {}),
    days: {
      summer: day,
      winter: {
        ...day,
        label: "20. Dezember",
        month: 12,
        day: 20,
        date: "2014-12-20",
        yearIndexStart: 33888,
        intervals: intervals.map((step) => ({
          ...step,
          yearIndex: 33888 + step.index,
          pvKwh: step.pvKwh * 0.2,
        })),
      },
    },
    ...overrides,
  };
}

describe("energy day chart model", () => {
  it("keeps the homepage demo at the original fixed scale", () => {
    const rows = demoRowsForSeason("summer");
    expect(rows).toHaveLength(96);
    const scale = scaleForRows(rows, true);
    expect(scale.powerMaxKw).toBe(8);
    expect(scale.powerTicks).toEqual([0, 2, 4, 6, 8]);
    expect(scale.batteryMaxKw).toBe(DEMO.power);
    expect(scale.lockedDemo).toBe(true);
  });

  it("converts stored kWh intervals to mean kW and SOC percent", () => {
    const profiles = makeProfiles();
    const rows = resultRowsForSeason(profiles, "summer", "15min");
    expect(rows).toHaveLength(96);
    expect(kwhToKw(1.5)).toBe(6);
    expect(rows[48].pv).toBe(6);
    expect(rows[48].charge).toBe(2);
    expect(rows[10].discharge).toBe(2);
    expect(rows[0].soc).toBe(socFractionToPercent(0.4));
    expect(rows[0].imported).toBe(kwhToKw(0.05));
    expect(rows[0].exported).toBe(kwhToKw(0.02));
    expect(formatChartKw(rows[48].pv)).toBe("6,00");
  });

  it("aggregates four quarter-hours into one hour by energy, not power", () => {
    const profiles = makeProfiles();
    const hourRows = resultRowsForSeason(profiles, "summer", "1h");
    expect(hourRows).toHaveLength(24);

    const noon = hourRows[12];
    // Four × 1.5 kWh = 6 kWh → 6 kW mean over 1 h
    expect(noon.pv).toBeCloseTo(6, 10);
    // Four × 0.5 kWh charge = 2 kWh → 2 kW
    expect(noon.charge).toBeCloseTo(2, 10);
    // SOC at end of hour = last 15-min step (index 51)
    expect(noon.soc).toBeCloseTo(socFractionToPercent(0.4 + 51 * 0.001), 10);
    expect(noon.startLabel).toBe("12:00");
    expect(noon.endLabel).toBe("13:00");

    const quarter = resultRowsForSeason(profiles, "summer", "15min");
    const pvEnergy15 = quarter
      .slice(48, 52)
      .reduce((sum, row) => sum + row.pv * 0.25, 0);
    expect(noon.pv * 1).toBeCloseTo(pvEnergy15, 10);
  });

  it("preserves total day energy when switching resolution", () => {
    const profiles = makeProfiles();
    const q = resultRowsForSeason(profiles, "summer", "15min");
    const h = resultRowsForSeason(profiles, "summer", "1h");
    const sumEnergy = (
      rows: typeof q,
      field: "pv" | "load" | "charge" | "imported" | "exported",
      dt: number
    ) => rows.reduce((total, row) => total + row[field] * dt, 0);

    expect(sumEnergy(h, "pv", 1)).toBeCloseTo(sumEnergy(q, "pv", 0.25), 8);
    expect(sumEnergy(h, "load", 1)).toBeCloseTo(sumEnergy(q, "load", 0.25), 8);
    expect(sumEnergy(h, "charge", 1)).toBeCloseTo(
      sumEnergy(q, "charge", 0.25),
      8
    );
    expect(sumEnergy(h, "imported", 1)).toBeCloseTo(
      sumEnergy(q, "imported", 0.25),
      8
    );
    expect(sumEnergy(h, "exported", 1)).toBeCloseTo(
      sumEnergy(q, "exported", 0.25),
      8
    );
  });

  it("maps the selected clock time across resolutions", () => {
    expect(mapIndexAcrossResolution("15min", "1h", 48)).toBe(12);
    expect(mapIndexAcrossResolution("15min", "1h", 51)).toBe(12);
    expect(mapIndexAcrossResolution("1h", "15min", 12)).toBe(48);
    expect(mapIndexAcrossResolution("1h", "15min", 0)).toBe(0);
  });

  it("aggregates optional load components when present", () => {
    const profiles = makeProfiles(undefined, true);
    const hour = aggregateIntervalsToHourRows(profiles.days.summer.intervals)[9];
    expect(hasLoadBreakdown(hour)).toBe(true);
    expect(hour.household).toBeCloseTo(0.4, 10);
    expect(hour.heatPump).toBeCloseTo(0.4, 10);
    expect(hour.ev).toBeCloseTo(0.2, 10);
    expect(hour.household! + hour.heatPump! + hour.ev!).toBeCloseTo(
      hour.load,
      8
    );
  });

  it("omits load breakdown when component fields are missing", () => {
    const profiles = makeProfiles();
    const row = resultRowsForSeason(profiles, "summer", "15min")[0];
    expect(hasLoadBreakdown(row)).toBe(false);
  });

  it("raises the power axis so real peaks are not clipped", () => {
    const profiles = makeProfiles();
    const rows = resultRowsForSeason(profiles, "summer", "1h");
    const scale = scaleForRows(rows, false);
    expect(scale.powerMaxKw).toBeGreaterThanOrEqual(6);
    expect(scale.batteryMaxKw).toBeGreaterThanOrEqual(2);
    expect(Math.max(...rows.map((row) => row.pv))).toBeLessThanOrEqual(
      scale.powerMaxKw
    );
    expect(Math.max(...rows.map((row) => row.charge))).toBeLessThanOrEqual(
      scale.batteryMaxKw
    );
  });

  it("uses the same season switch for demo and result sources", () => {
    const profiles = makeProfiles();
    expect(rowsForSource({ kind: "demo" }, "winter")).toHaveLength(96);
    expect(
      rowsForSource({ kind: "result", profiles }, "winter", "15min")[48].pv
    ).toBeCloseTo(1.2, 10);
  });
});
