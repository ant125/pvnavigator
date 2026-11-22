import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { nonLeapCivilHourIndex } from "../../../../packages/pvgis-adapter";
import { getMethodologySourceById } from "@pv-methodology/registry";
import { getReportMethodologySources } from "./reportMethodologySources";
import { prepareHorizontalSolarDays } from "./prepareHorizontalSolarDays";
import {
  decodeSolarDays,
  encodeSolarDays,
  SOLAR_DAYS_FORMAT_VERSION,
  type SolarHourInput,
} from "./solarDaysArtifact";
import { YEAR_SERIES_FORMAT_VERSION } from "./yearSeriesArtifact";

function measuredHour(input: Partial<SolarHourInput> = {}): SolarHourInput {
  const beam = input.beamKwhM2 ?? 0;
  const diffuse = input.diffuseKwhM2 ?? 0;
  const reflected = input.reflectedKwhM2 ?? 0;
  return {
    globalKwhM2: input.globalKwhM2 ?? beam + diffuse + reflected,
    beamKwhM2: beam,
    diffuseKwhM2: diffuse,
    reflectedKwhM2: reflected,
    sunElevationDeg: input.sunElevationDeg ?? 0,
    temperatureC: input.temperatureC ?? 0,
    windSpeedMs: input.windSpeedMs ?? null,
    reconstructed: input.reconstructed ?? false,
  };
}

function yearOf(fill: SolarHourInput): SolarHourInput[] {
  return Array.from({ length: 8760 }, () => ({ ...fill }));
}

describe("speicher-grenze-solar-days/v1", () => {
  it("encodes 365 days, conserves irradiance, and round-trips gzip plus SHA-256", () => {
    const hours = yearOf(measuredHour());
    const noon = nonLeapCivilHourIndex(6, 21, 12);
    hours[noon] = measuredHour({
      beamKwhM2: 0.4,
      diffuseKwhM2: 0.2,
      reflectedKwhM2: 0.02,
      sunElevationDeg: 60,
      temperatureC: 22,
      windSpeedMs: 3,
      reconstructed: true,
    });
    const missing = nonLeapCivilHourIndex(3, 26, 2);
    hours[missing] = {
      globalKwhM2: null,
      beamKwhM2: null,
      diffuseKwhM2: null,
      reflectedKwhM2: null,
      sunElevationDeg: null,
      temperatureC: null,
      windSpeedMs: null,
      reconstructed: null,
    };
    const encoded = encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: true,
      reconstructedPresent: true,
      hours,
    });
    expect(encoded.formatVersion).toBe(SOLAR_DAYS_FORMAT_VERSION);
    expect(encoded.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(encoded.gzipBytes).toBeLessThan(encoded.jsonBytes);

    const document = decodeSolarDays(encoded.bytes, {
      expectedSha256: encoded.sha256,
    });
    expect(document.days).toHaveLength(365);
    expect(document.months).toHaveLength(12);
    expect(document.hourly.globalKwhM2).toHaveLength(8760);
    expect(document.timeBasis).toBe("Europe/Berlin");
    expect(document.timeStepHours).toBe(1);
    expect(document.pvCalculation).toBe(false);
    const june = document.days.find((day) => day.month === 6 && day.day === 21);
    expect(june?.globalKwhM2).toBeCloseTo(0.62, 9);
    expect(june?.directFractionPercent).toBeCloseTo((0.4 / 0.62) * 100, 9);
    expect(june?.daylightMeanTemperatureC).toBeCloseTo(22, 9);
    expect(june?.maxSunElevationDeg).toBe(60);
    expect(june?.sunElevationHours).toBe(1);
    const spring = document.days.find((day) => day.month === 3 && day.day === 26);
    expect(spring?.unobservedIrradianceHours).toBe(1);
    expect(spring?.daylightMeanTemperatureC).not.toBe(0);
    expect(document.hourly.temperatureC[missing]).toBeNull();
    expect(document.months[5]?.globalKwhM2).toBeCloseTo(june?.globalKwhM2 ?? 0, 9);

    const tampered = Buffer.from(encoded.bytes);
    tampered[10] ^= 0xff;
    expect(() =>
      decodeSolarDays(tampered, { expectedSha256: encoded.sha256 }),
    ).toThrow(/checksum/);
  });

  it("keeps a zero global day free of a direct-fraction value", () => {
    const document = decodeSolarDays(
      encodeSolarDays({
        weatherYear: 2006,
        radiationDatabase: "PVGIS-SARAH2",
        temperatureDatabase: "ERA5",
        windPresent: false,
        reconstructedPresent: false,
        hours: yearOf(measuredHour()),
      }).bytes,
    );
    expect(document.days[0]?.globalKwhM2).toBe(0);
    expect(document.days[0]?.directFractionPercent).toBeNull();
    expect(document.days[0]?.reconstructedHours).toBeNull();
    expect(document.hourly.windSpeedMs).toBeUndefined();
    expect(document.optionalFields).toEqual({
      windSpeed: false,
      reconstructedFlag: false,
    });
  });

  it("rejects an unknown field and any address-like key", () => {
    const encoded = encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: false,
      reconstructedPresent: false,
      hours: yearOf(measuredHour({ sunElevationDeg: 10, temperatureC: 5, beamKwhM2: 1 })),
    });
    const document = decodeSolarDays(encoded.bytes);
    const extra = { ...document, latitude: 48.38 };
    expect(() => decodeSolarDays(gzipSync(JSON.stringify(extra)))).toThrow(/latitude/);
    expect(JSON.stringify(document)).not.toContain("latitude");
    expect(JSON.stringify(document)).not.toContain("pvKwh");
  });

  it("stays outside the year-series artifact, the snapshot, and the customer source list", () => {
    expect(YEAR_SERIES_FORMAT_VERSION).toBe("speicher-grenze-year-series/v1");
    expect(SOLAR_DAYS_FORMAT_VERSION).not.toBe(YEAR_SERIES_FORMAT_VERSION);
    const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
    expect(read("src/lib/yearSeriesArtifact.ts")).not.toContain(SOLAR_DAYS_FORMAT_VERSION);
    expect(read("src/lib/persistCompletedCalculation.ts")).not.toContain("solarDays");
    const calculateRoute = read("src/app/api/calculate/route.ts");
    expect(calculateRoute).toContain("storeRecordedSolarDays");
    expect(calculateRoute).not.toContain("payload_base64");
    expect(calculateRoute).not.toContain(SOLAR_DAYS_FORMAT_VERSION);
    expect(getMethodologySourceById("pvgis-sarah2-horizontal")?.id).toBe(
      "pvgis-sarah2-horizontal",
    );
    expect(getReportMethodologySources().map((source) => source.id)).not.toContain(
      "pvgis-sarah2-horizontal",
    );
  });
});

describe("prepareHorizontalSolarDays", () => {
  it("reports a failed extra query without inventing values", async () => {
    const pv = [2.979, 16.111];
    const prepared = await prepareHorizontalSolarDays({
      latitude: 48.38,
      longitude: 10.87,
      weatherYear: 2006,
      fetchImpl: async () => {
        throw new Error("down");
      },
    });
    expect(prepared.status).toBe("unavailable");
    if (prepared.status === "unavailable") {
      expect(prepared.reason).toBe("request-failed");
    }
    expect(pv).toEqual([2.979, 16.111]);
  });

  it("does not call PVGIS when the weather year is missing", async () => {
    let called = false;
    const prepared = await prepareHorizontalSolarDays({
      latitude: 48.38,
      longitude: 10.87,
      weatherYear: null,
      fetchImpl: async () => {
        called = true;
        throw new Error("should not run");
      },
    });
    expect(called).toBe(false);
    expect(prepared).toMatchObject({
      status: "unavailable",
      reason: "weather-year-missing",
    });
  });
});
