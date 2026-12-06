import { describe, expect, it } from "vitest";

import {
  PV_ERZEUGUNG_REFERENCE_QUERY_URL,
  PV_ERZEUGUNG_WEATHER_YEARS,
  computePvErzeugungWeatherStats,
  formatPvErzeugungNumberDe,
} from "./pvErzeugungWeatherYears";

describe("pvErzeugungWeatherYears", () => {
  it("contains exactly the audited 15 reference years", () => {
    expect(PV_ERZEUGUNG_WEATHER_YEARS).toHaveLength(15);
    expect(PV_ERZEUGUNG_WEATHER_YEARS.map((row) => row.year)).toEqual([
      2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017,
      2018, 2019, 2020,
    ]);
    expect(PV_ERZEUGUNG_WEATHER_YEARS[0]?.yieldKwh).toBe(11081.856);
    expect(PV_ERZEUGUNG_WEATHER_YEARS[14]?.yieldKwh).toBe(11815.776);
  });

  it("matches the documented statistical summary", () => {
    const stats = computePvErzeugungWeatherStats();
    expect(stats.meanKwh).toBeCloseTo(11019.52, 1);
    expect(stats.medianKwh).toBeCloseTo(11095.4, 1);
    expect(stats.minKwh).toBeCloseTo(10050.25, 1);
    expect(stats.maxKwh).toBeCloseTo(11815.78, 1);
    expect(stats.populationStdDevKwh).toBeCloseTo(532.5, 1);
    expect(stats.coefficientOfVariationPct).toBeCloseTo(4.83, 2);
    expect(stats.specificYieldKwhPerKwp).toBeCloseTo(1101.95, 1);
    expect(stats.rangeKwh).toBeCloseTo(1765.53, 1);
    expect(stats.representativeYear).toBe(2008);
    expect(stats.representativeYieldKwh).toBeCloseTo(11003.85, 1);
    expect(stats.representativeDeltaKwh).toBeCloseTo(-15.66, 1);
    expect(stats.representativeRelativeDeltaPct).toBeCloseTo(-0.142, 2);
  });

  it("formats German numbers and keeps the static API query", () => {
    expect(formatPvErzeugungNumberDe(11019.5175, 2)).toBe("11.019,52");
    expect(PV_ERZEUGUNG_REFERENCE_QUERY_URL).toContain("api/v5_2/seriescalc");
    expect(PV_ERZEUGUNG_REFERENCE_QUERY_URL).toContain("raddatabase=PVGIS-SARAH2");
  });
});
