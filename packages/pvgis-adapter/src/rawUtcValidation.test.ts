import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadPVGISHourlyProduction,
  loadPVGISHourlyProfile,
  loadPVGISHourlyProfilesByYear,
  nonLeapCivilHourIndex,
} from "./index";

const params = {
  latitude: 48.5, longitude: 10.8, systemSizeKwP: 10,
  tiltDeg: 30, azimuthDeg: 0, startYear: 2018,
};

function yearRows(year: number, minute = 10) {
  const end = Date.UTC(year + 1, 0, 1);
  const rows = [];
  for (let ms = Date.UTC(year, 0, 1, 0, minute); ms < end; ms += 3_600_000) {
    const iso = new Date(ms).toISOString();
    const date = iso.slice(0, 10).replaceAll("-", "");
    const time = iso.slice(11, 16).replace(":", "");
    rows.push({ time: `${date}:${time}`, P: 1000 });
  }
  return rows;
}

type Row = ReturnType<typeof yearRows>[number];

function mockOutput(outputs: unknown) {
  return vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true,
    json: async () => ({ outputs }),
  })));
}

function mockRows(rows: unknown[]) {
  return mockOutput({ hourly: rows });
}

describe("PVGIS raw UTC input integrity", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("accepts a complete ordinary UTC year", async () => {
    mockRows(yearRows(2018));
    expect((await loadPVGISHourlyProfilesByYear(params))[2018]).toHaveLength(8760);
  });

  it("accepts a complete leap UTC year", async () => {
    const raw = yearRows(2020);
    expect(raw).toHaveLength(8784);
    mockRows(raw);
    expect(await loadPVGISHourlyProfile({ ...params, startYear: 2020 })).toHaveLength(8760);
  });

  it("accepts the complete 2006–2020 dataset", async () => {
    const years = Array.from({ length: 15 }, (_, i) => 2006 + i);
    const raw = years.flatMap((year) => yearRows(year));
    expect(raw).toHaveLength(131496);
    mockRows(raw);
    const profiles = await loadPVGISHourlyProfilesByYear({ ...params, startYear: 2006, endYear: 2020 });
    expect(Object.keys(profiles).map(Number)).toEqual(years);
  });

  it("preserves actual P=0 and does not cap power at nameplate", async () => {
    const rows = yearRows(2018);
    rows[0].P = 0;
    rows[1].P = 15000;
    mockRows(rows);
    const { hourly } = await loadPVGISHourlyProduction(params);
    expect(hourly.slice(1, 3).map((r) => r.pvKWh)).toEqual([0, 15]);
  });

  const corruptions: [string, (rows: Row[]) => unknown[], RegExp][] = [
    ["empty hourly", () => [], /empty hourly rows/],
    ["missing daytime row", (r) => r.toSpliced(12, 1), /Missing UTC hour/],
    ["missing day", (r) => r.toSpliced(24, 24), /Missing UTC hour/],
    ["missing week", (r) => r.toSpliced(24, 168), /Missing UTC hour/],
    ["null P", (r) => [{ ...r[0], P: null }, ...r.slice(1)], /Invalid PV power/],
    ["absent P", (r) => [{ time: r[0].time }, ...r.slice(1)], /Invalid PV power/],
    ["NaN P", (r) => [{ ...r[0], P: NaN }, ...r.slice(1)], /Invalid PV power/],
    ["infinite P", (r) => [{ ...r[0], P: Infinity }, ...r.slice(1)], /Invalid PV power/],
    ["negative P", (r) => [{ ...r[0], P: -1 }, ...r.slice(1)], /Invalid PV power/],
    ["string P", (r) => [{ ...r[0], P: "1000" }, ...r.slice(1)], /Invalid PV power/],
    ["duplicate timestamp", (r) => [...r, r[0]], /Duplicate UTC hour/],
    ["duplicate UTC hour with different minutes", (r) => [...r, { ...r[0], time: "20180101:0059" }], /Duplicate UTC hour/],
    ["missing plus duplicate at unchanged length", (r) => [r[1], ...r.slice(1)], /Duplicate UTC hour/],
    ["invalid calendar date", (r) => [{ ...r[0], time: "20180229:0010" }, ...r.slice(1)], /Invalid UTC calendar/],
    ["out-of-range timestamp", (r) => [...r, { ...r[0], time: "20190101:0010" }], /outside requested period/],
  ];

  it.each(corruptions)("rejects %s without retry", async (_label, corrupt, reason) => {
    mockRows(corrupt(yearRows(2018)));
    await expect(loadPVGISHourlyProfilesByYear(params)).rejects.toThrow(/PV-Erzeugungsdaten/);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(
      "[PVGIS] Invalid hourly response",
      expect.objectContaining({ reason: expect.stringMatching(reason) }),
    );
  });

  it("rejects a missing requested year", async () => {
    mockRows(yearRows(2018));
    await expect(loadPVGISHourlyProfilesByYear({ ...params, endYear: 2019 })).rejects.toThrow(/PV-Erzeugungsdaten/);
    expect(console.error).toHaveBeenCalledWith(
      "[PVGIS] Invalid hourly response",
      expect.objectContaining({ reason: "Missing UTC hour 2019-01-01T00:00:00.000Z" }),
    );
  });

  it("preserves energy and hourly profiles for unordered timestamps", async () => {
    const rows = yearRows(2018);
    rows.forEach((row, i) => { row.P = i; });
    mockRows(rows);
    const sorted = await loadPVGISHourlyProfilesByYear(params);
    mockRows(rows.toReversed());
    expect(await loadPVGISHourlyProfilesByYear(params)).toEqual(sorted);
  });

  it.each([0, 10, 59])("accepts SARAH2 minute offset :%i", async (minute) => {
    mockRows(yearRows(2018, minute));
    expect((await loadPVGISHourlyProfilesByYear(params))[2018][1]).toBe(1);
  });

  it("preserves the Berlin spring DST gap after UTC validation", async () => {
    mockRows(yearRows(2018));
    const { hourly } = await loadPVGISHourlyProduction(params);
    const gap = nonLeapCivilHourIndex(3, 25, 2);
    expect(hourly.slice(gap - 1, gap + 2).map((r) => r.pvKWh)).toEqual([1, 0, 1]);
  });

  it("preserves the Berlin autumn DST sum after UTC validation", async () => {
    mockRows(yearRows(2018));
    const { hourly } = await loadPVGISHourlyProduction(params);
    const repeated = nonLeapCivilHourIndex(10, 28, 2);
    expect(hourly.slice(repeated - 1, repeated + 2).map((r) => r.pvKWh)).toEqual([1, 2, 1]);
  });

  it("requires raw leap-day hours before dropping local February 29", async () => {
    const rows = yearRows(2020);
    mockRows(rows);
    const profile = await loadPVGISHourlyProfile({ ...params, startYear: 2020 });
    expect(profile.reduce((sum, power) => sum + power, 0)).toBe(8760);
    mockRows(rows.filter((row) => row.time !== "20200229:1210"));
    await expect(loadPVGISHourlyProfile({ ...params, startYear: 2020 })).rejects.toThrow(/PV-Erzeugungsdaten/);
  });

  it.each(["hourly_fixed", "time_series"])("validates the %s alternative via the single-year loader", async (source) => {
    const rows = yearRows(2018);
    const wrap = (hourly: Row[]) => source === "hourly_fixed"
      ? { hourly_fixed: hourly }
      : { time_series: { data: hourly } };
    mockOutput(wrap(rows));
    expect(await loadPVGISHourlyProfile(params)).toHaveLength(8760);
    mockOutput(wrap(rows.slice(1)));
    await expect(loadPVGISHourlyProfile(params)).rejects.toThrow(/PV-Erzeugungsdaten/);
  });

  it.each([{}, { hourly: null }, { hourly: {} }])("rejects missing or malformed hourly data (%j)", async (outputs) => {
    mockOutput(outputs);
    await expect(loadPVGISHourlyProfilesByYear(params)).rejects.toThrow(/PV-Erzeugungsdaten/);
  });
});
