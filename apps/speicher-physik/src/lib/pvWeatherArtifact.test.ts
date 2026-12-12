import { describe, expect, it } from "vitest";

import {
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "../../../../packages/pv-core";
import {
  decodePvWeather,
  encodePvWeather,
  PvWeatherFormatError,
  type PvWeatherCapture,
} from "./pvWeatherArtifact";
import { PV_WEATHER_MAX_GZIP_BYTES } from "./pvWeatherFormat";

const STEPS = STEPS_PER_NON_LEAP_YEAR_15;

function capture(): PvWeatherCapture {
  const seriesByYear: Record<number, number[]> = {};
  for (const year of DEFAULT_MULTI_YEAR_YEARS) {
    const series = new Array<number>(STEPS);
    for (let step = 0; step < STEPS; step += 1) {
      const hour = Math.floor((step % 96) / 4);
      const day = Math.floor(step / 96);
      series[step] =
        hour >= 8 && hour < 17
          ? (hour - 7) * 0.137 + day * 1e-4 + (year - 2000) * 1e-6
          : 0;
    }
    series[0] = 0.1;
    series[STEPS - 1] = Number.MIN_VALUE;
    seriesByYear[year] = series;
  }
  return {
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
    latitude: 48.137154,
    longitude: 11.575382,
    surfaceCount: 5,
    seriesByYear,
  };
}

describe("pv weather artifact", () => {
  it("round-trips every Float64 sample of the 15 production years", () => {
    const source = capture();
    const encoded = encodePvWeather(source);
    expect(encoded.gzipBytes).toBeLessThan(PV_WEATHER_MAX_GZIP_BYTES);
    expect(encoded.sha256).toMatch(/^[0-9a-f]{64}$/);
    const decoded = decodePvWeather(encoded.bytes, {
      sha256: encoded.sha256,
      uncompressedBytes: encoded.uncompressedBytes,
    });
    expect(decoded.surfaceCount).toBe(5);
    expect(decoded.latitude).toBe(source.latitude);
    expect(decoded.longitude).toBe(source.longitude);
    expect(decoded.years).toEqual([...DEFAULT_MULTI_YEAR_YEARS]);
    for (const year of DEFAULT_MULTI_YEAR_YEARS) {
      const original = source.seriesByYear[year];
      const restored = decoded.seriesByYear[year];
      if (restored.length !== STEPS) {
        throw new Error(`year ${year} length ${restored.length}`);
      }
      for (let step = 0; step < STEPS; step += 1) {
        if (!Object.is(restored[step], original[step])) {
          throw new Error(`year ${year} step ${step}`);
        }
      }
    }
  });

  it("rejects a truncated gzip, a bad checksum, and a non-finite sample", () => {
    const encoded = encodePvWeather(capture());
    expect(() => decodePvWeather(encoded.bytes.subarray(0, 20))).toThrow(
      PvWeatherFormatError,
    );
    expect(() =>
      decodePvWeather(encoded.bytes, { sha256: "a".repeat(64) }),
    ).toThrow(PvWeatherFormatError);
    const broken = capture();
    const corrupted = broken.seriesByYear[2010].slice();
    corrupted[10] = Number.NaN;
    broken.seriesByYear[2010] = corrupted;
    expect(() => encodePvWeather(broken)).toThrow(PvWeatherFormatError);
  });
});
