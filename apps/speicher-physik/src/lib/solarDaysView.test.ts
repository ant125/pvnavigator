import { describe, expect, it } from "vitest";
import { nonLeapCivilHourIndex } from "../../../../packages/pvgis-adapter";
import { encodeSolarDays, decodeSolarDays, type SolarHourInput } from "./solarDaysArtifact";
import { buildSolarDayView } from "./solarDaysView";

function quietHour(): SolarHourInput {
  return {
    globalKwhM2: 0,
    beamKwhM2: 0,
    diffuseKwhM2: 0,
    reflectedKwhM2: 0,
    sunElevationDeg: 0,
    temperatureC: 1,
    windSpeedMs: null,
    reconstructed: null,
  };
}

function energyHour(
  beam: number,
  diffuse: number,
  reflected: number,
  elevation: number,
  temperature: number,
): SolarHourInput {
  return {
    globalKwhM2: beam + diffuse + reflected,
    beamKwhM2: beam,
    diffuseKwhM2: diffuse,
    reflectedKwhM2: reflected,
    sunElevationDeg: elevation,
    temperatureC: temperature,
    windSpeedMs: null,
    reconstructed: null,
  };
}

function referenceYear(): SolarHourInput[] {
  const hours = Array.from({ length: 8760 }, quietHour);
  const december17 = nonLeapCivilHourIndex(12, 17, 0);
  hours[december17 + 10] = energyHour(0.01, 0.347, 0, 18.27, 4.75);
  for (let hour = 11; hour <= 16; hour++) {
    hours[december17 + hour] = energyHour(0, 0, 0, 1, 4.75);
  }
  const december20 = nonLeapCivilHourIndex(12, 20, 0);
  hours[december20 + 10] = energyHour(0.95707, 0.45, 0.008, 18.19, 1.59);
  for (let hour = 11; hour <= 16; hour++) {
    hours[december20 + hour] = energyHour(0, 0, 0, 1, 1.59);
  }
  const springGap = nonLeapCivilHourIndex(3, 26, 2);
  hours[springGap] = {
    globalKwhM2: null,
    beamKwhM2: null,
    diffuseKwhM2: null,
    reflectedKwhM2: null,
    sunElevationDeg: null,
    temperatureC: null,
    windSpeedMs: null,
    reconstructed: null,
  };
  return hours;
}

describe("buildSolarDayView", () => {
  const document = decodeSolarDays(
    encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: false,
      reconstructedPresent: false,
      hours: referenceYear(),
    }).bytes,
  );

  it("returns the December reference day without the rest of the year", () => {
    const day17 = buildSolarDayView(document, 12, 17);
    const day20 = buildSolarDayView(document, 12, 20);
    expect(document.days).toHaveLength(365);
    expect(document.months).toHaveLength(12);
    expect(document.hourly.globalKwhM2).toHaveLength(8760);
    expect(day17.date).toBe("2006-12-17");
    expect(day17.globalKwhM2).toBeCloseTo(0.357, 6);
    expect(day17.beamKwhM2).toBeCloseTo(0.01, 6);
    expect(day17.directFractionPercent).toBeCloseTo(2.801120448179272, 6);
    expect(day17.daylightMeanTemperatureC).toBeCloseTo(4.75, 6);
    expect(day17.maxSunElevationDeg).toBeCloseTo(18.27, 6);
    expect(day17.sunElevationHours).toBe(7);
    expect(day17.sunHourNote).toContain("Keine gemessene Sonnenscheindauer");
    expect(day17.reconstructedHours).toBeNull();
    expect(day20.globalKwhM2).toBeCloseTo(1.41507, 6);
    expect(day20.directFractionPercent).toBeCloseTo(67.6341099733582, 6);
    expect(day20.sunElevationHours).toBe(7);
    expect(JSON.stringify(day17)).not.toContain("hourly");
    expect(JSON.stringify(day17).length).toBeLessThan(2000);
  });

  it("adds only the 24 local hours when they are requested", () => {
    const day = buildSolarDayView(document, 3, 26, { includeHours: true });
    expect(day.hours).toHaveLength(24);
    expect(day.hours?.[2]?.globalKwhM2).toBeNull();
    expect(day.hours?.[2]?.temperatureC).toBeNull();
    expect(day.unobservedIrradianceHours).toBe(1);
    expect(JSON.stringify(day)).not.toContain(document.hourly.globalKwhM2.join(","));
  });
});
