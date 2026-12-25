/**
 * Live PVGIS integration test (moved unchanged from solarDaysReference.test.ts).
 * Calls the public PVGIS API (horizontal irradiance and two seriescalc requests).
 * Runs only with PVGIS_LIVE=1 (`npm run test:live --workspace=apps/speicher-physik`);
 * otherwise skipped. When enabled, an unavailable PVGIS service fails the test.
 */
import { describe, expect, it } from "vitest";
import {
  loadPVGISHourlyProfilesByYear,
  nonLeapCivilHourIndex,
} from "../../../../packages/pvgis-adapter";
import { loadHorizontalSolarYear } from "../../../../packages/pvgis-adapter/src/horizontalSolar";
import { toPVGISAspect } from "./toPVGISAspect";
import { decodeSolarDays, encodeSolarDays } from "./solarDaysArtifact";

const LATITUDE = 48.38067;
const LONGITUDE = 10.8742784;
const YEAR = 2006;

function dayPvKwh(hourly: readonly number[], month: number, day: number): number {
  const start = nonLeapCivilHourIndex(month, day, 0);
  let sum = 0;
  for (let hour = 0; hour < 24; hour++) sum += hourly[start + hour] ?? 0;
  return sum;
}

const live = process.env.PVGIS_LIVE === "1";

describe.skipIf(!live)("Augsburg horizontal solar reference, 2006", () => {
  it("matches the two December days and leaves the roof PV sums unchanged", async () => {
    const started = performance.now();
    const solar = await loadHorizontalSolarYear({
      latitude: LATITUDE,
      longitude: LONGITUDE,
      year: YEAR,
    });
    const fetchMs = performance.now() - started;

    expect(solar.radiationDatabase).toBe("PVGIS-SARAH2");
    expect(solar.temperatureDatabase.length).toBeGreaterThan(0);
    expect(solar.hours).toHaveLength(8760);
    const sampleKeysPresent = solar.windPresent && solar.reconstructedPresent;
    expect(sampleKeysPresent).toBe(true);

    const encoded = encodeSolarDays({
      weatherYear: solar.weatherYear,
      radiationDatabase: solar.radiationDatabase,
      temperatureDatabase: solar.temperatureDatabase,
      windPresent: solar.windPresent,
      reconstructedPresent: solar.reconstructedPresent,
      hours: solar.hours,
    });
    const document = decodeSolarDays(encoded.bytes, {
      expectedSha256: encoded.sha256,
    });
    expect(document.days).toHaveLength(365);
    expect(document.months).toHaveLength(12);
    expect(document.pvCalculation).toBe(false);
    expect(JSON.stringify(document)).not.toContain(String(LATITUDE));
    expect(JSON.stringify(document)).not.toContain(String(LONGITUDE));

    const day17 = document.days.find((day) => day.month === 12 && day.day === 17);
    const day20 = document.days.find((day) => day.month === 12 && day.day === 20);
    expect(day17?.globalKwhM2).toBeCloseTo(0.357, 3);
    expect(day17?.directFractionPercent).toBeCloseTo(2.8, 1);
    expect(day20?.globalKwhM2).toBeCloseTo(1.415, 3);
    expect(day20?.directFractionPercent).toBeCloseTo(67.6, 1);
    expect(day17?.sunElevationHours).toBe(7);
    expect(day20?.sunElevationHours).toBe(7);
    expect(day17?.unobservedIrradianceHours).toBe(0);
    expect(day20?.unobservedIrradianceHours).toBe(0);

    const unobserved = solar.hours.filter((hour) => hour.globalKwhM2 === null);
    expect(unobserved).toHaveLength(1);
    const springGap = nonLeapCivilHourIndex(3, 26, 2);
    expect(solar.hours[springGap]?.globalKwhM2).toBeNull();
    expect(solar.hours[springGap]?.temperatureC).toBeNull();
    const repeated = nonLeapCivilHourIndex(10, 29, 2);
    expect(solar.hours[repeated]?.irradianceSamples).toBe(2);

    const east = await loadPVGISHourlyProfilesByYear({
      latitude: LATITUDE,
      longitude: LONGITUDE,
      systemSizeKwP: 7,
      tiltDeg: 30,
      azimuthDeg: toPVGISAspect(90),
      startYear: YEAR,
      endYear: YEAR,
    });
    const west = await loadPVGISHourlyProfilesByYear({
      latitude: LATITUDE,
      longitude: LONGITUDE,
      systemSizeKwP: 7,
      tiltDeg: 30,
      azimuthDeg: toPVGISAspect(270),
      startYear: YEAR,
      endYear: YEAR,
    });
    const pv17 = dayPvKwh(east[YEAR], 12, 17) + dayPvKwh(west[YEAR], 12, 17);
    const pv20 = dayPvKwh(east[YEAR], 12, 20) + dayPvKwh(west[YEAR], 12, 20);
    expect(pv17).toBeCloseTo(2.979, 3);
    expect(pv20).toBeCloseTo(16.111, 3);

    console.info(
      "SOLAR_DAYS_MEASUREMENT",
      JSON.stringify({
        fetchMs: Math.round(fetchMs),
        gzipBytes: encoded.gzipBytes,
        jsonBytes: encoded.jsonBytes,
        temperatureDatabase: solar.temperatureDatabase,
        windPresent: solar.windPresent,
        reconstructedPresent: solar.reconstructedPresent,
        day17: {
          global: day17?.globalKwhM2,
          directPercent: day17?.directFractionPercent,
          sunHours: day17?.sunElevationHours,
          maxElevation: day17?.maxSunElevationDeg,
        },
        day20: {
          global: day20?.globalKwhM2,
          directPercent: day20?.directFractionPercent,
          sunHours: day20?.sunElevationHours,
          maxElevation: day20?.maxSunElevationDeg,
        },
        pv17,
        pv20,
      }),
    );
  }, 180_000);
});
