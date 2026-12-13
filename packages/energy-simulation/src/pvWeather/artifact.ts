/**
 * Lossless document for the combined 15-minute PV series of one calculation.
 *
 * The kernel never sees the separate roof series. It sees one summed series
 * per weather year after the energy-conserving quarter-hour split. Those
 * Float64 samples are stored here, so a later robustness batch replays the
 * same values without calling PVGIS.
 *
 * Layout of the gzip plaintext, little-endian:
 * - uint32 header byte length
 * - uint32 zero
 * - UTF-8 JSON header
 * - zero padding to the next 8-byte boundary
 * - Float64 samples, years in header order, 35040 steps each
 *
 * Moved verbatim from apps/speicher-physik/src/lib/pvWeatherArtifact.ts in B9
 * (only the import paths changed). The app path is a re-export shim.
 */

import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

import {
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
} from "@pv-core/calculations";
import {
  PV_WEATHER_FORMAT_VERSION,
  PV_WEATHER_MAX_GZIP_BYTES,
  PV_WEATHER_MAX_UNCOMPRESSED_BYTES,
} from "./format";

export {
  PV_WEATHER_FORMAT_VERSION,
  PV_WEATHER_MAX_GZIP_BYTES,
  PV_WEATHER_MAX_UNCOMPRESSED_BYTES,
} from "./format";

const STEPS = STEPS_PER_NON_LEAP_YEAR_15;
const PRODUCTION_YEARS = DEFAULT_MULTI_YEAR_YEARS;

export class PvWeatherFormatError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "PvWeatherFormatError";
  }
}

export type PvWeatherCapture = {
  weatherDatabase: string;
  latitude: number;
  longitude: number;
  surfaceCount: number;
  seriesByYear: Record<number, readonly number[]>;
};

export type PvWeatherDocument = {
  formatVersion: typeof PV_WEATHER_FORMAT_VERSION;
  weatherDatabase: typeof DEFAULT_WEATHER_DATABASE;
  timeStepHours: typeof TIME_STEP_HOURS_15;
  stepsPerYear: typeof STEPS;
  years: number[];
  latitude: number;
  longitude: number;
  surfaceCount: number;
  seriesByYear: Record<number, number[]>;
};

export type EncodedPvWeather = {
  formatVersion: typeof PV_WEATHER_FORMAT_VERSION;
  bytes: Buffer;
  sha256: string;
  uncompressedBytes: number;
  gzipBytes: number;
  encodeMs: number;
};

function fail(detail: string): never {
  throw new PvWeatherFormatError(detail);
}

function sameProductionYears(years: readonly number[]): boolean {
  return (
    years.length === PRODUCTION_YEARS.length &&
    years.every((year, index) => year === PRODUCTION_YEARS[index])
  );
}

function headerObject(capture: PvWeatherCapture): {
  formatVersion: typeof PV_WEATHER_FORMAT_VERSION;
  weatherDatabase: typeof DEFAULT_WEATHER_DATABASE;
  timeStepHours: typeof TIME_STEP_HOURS_15;
  stepsPerYear: typeof STEPS;
  years: number[];
  latitude: number;
  longitude: number;
  surfaceCount: number;
} {
  if (capture.weatherDatabase !== DEFAULT_WEATHER_DATABASE) {
    fail("weather database");
  }
  if (
    !Number.isFinite(capture.latitude) ||
    capture.latitude < -90 ||
    capture.latitude > 90 ||
    !Number.isFinite(capture.longitude) ||
    capture.longitude < -180 ||
    capture.longitude > 180
  ) {
    fail("coordinates");
  }
  if (
    !Number.isInteger(capture.surfaceCount) ||
    capture.surfaceCount < 1 ||
    capture.surfaceCount > 64
  ) {
    fail("surface count");
  }
  const years = PRODUCTION_YEARS.slice();
  return {
    formatVersion: PV_WEATHER_FORMAT_VERSION,
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
    timeStepHours: TIME_STEP_HOURS_15,
    stepsPerYear: STEPS,
    years,
    latitude: capture.latitude,
    longitude: capture.longitude,
    surfaceCount: capture.surfaceCount,
  };
}

/**
 * Gzip the combined series. Sample values are copied with writeDoubleLE,
 * which keeps every Float64 bit.
 */
export function encodePvWeather(capture: PvWeatherCapture): EncodedPvWeather {
  const started = performance.now();
  const header = headerObject(capture);
  const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
  if (headerBytes.length > 65536) fail("header");
  const sampleCount = header.years.length * STEPS;
  const bodyStart = (8 + headerBytes.length + 7) & ~7;
  const plain = Buffer.alloc(bodyStart + sampleCount * 8);
  plain.writeUInt32LE(headerBytes.length, 0);
  plain.writeUInt32LE(0, 4);
  headerBytes.copy(plain, 8);
  let offset = bodyStart;
  for (const year of header.years) {
    const series = capture.seriesByYear[year];
    if (!series || series.length !== STEPS) fail(`year ${year}`);
    for (let step = 0; step < STEPS; step += 1) {
      const value = series[step];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        fail(`sample ${year}:${step}`);
      }
      plain.writeDoubleLE(value, offset);
      offset += 8;
    }
  }
  if (plain.length > PV_WEATHER_MAX_UNCOMPRESSED_BYTES) fail("uncompressed size");
  const bytes = gzipSync(plain);
  if (bytes.length > PV_WEATHER_MAX_GZIP_BYTES) fail("gzip size");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    formatVersion: PV_WEATHER_FORMAT_VERSION,
    bytes,
    sha256,
    uncompressedBytes: plain.length,
    gzipBytes: bytes.length,
    encodeMs: performance.now() - started,
  };
}

function readHeader(plain: Buffer): {
  header: Record<string, unknown>;
  bodyStart: number;
} {
  if (plain.length < 8) fail("truncated");
  const headerLength = plain.readUInt32LE(0);
  if (plain.readUInt32LE(4) !== 0) fail("reserved");
  if (headerLength < 2 || headerLength > 65536 || 8 + headerLength > plain.length) {
    fail("header length");
  }
  let header: unknown;
  try {
    header = JSON.parse(plain.subarray(8, 8 + headerLength).toString("utf8"));
  } catch {
    fail("header json");
  }
  if (!header || typeof header !== "object" || Array.isArray(header)) fail("header");
  const bodyStart = (8 + headerLength + 7) & ~7;
  return { header: header as Record<string, unknown>, bodyStart };
}

/**
 * Reverse of {@link encodePvWeather}. Rejects a different version, year
 * list, step count, checksum, or non-finite sample.
 */
export function decodePvWeather(
  gzipBytes: Buffer,
  expected?: { sha256?: string; uncompressedBytes?: number },
): PvWeatherDocument & { sha256: string } {
  if (gzipBytes.length < 2 || gzipBytes[0] !== 0x1f || gzipBytes[1] !== 0x8b) {
    fail("gzip");
  }
  if (gzipBytes.length > PV_WEATHER_MAX_GZIP_BYTES) fail("gzip size");
  const sha256 = createHash("sha256").update(gzipBytes).digest("hex");
  if (expected?.sha256 && expected.sha256 !== sha256) fail("checksum");
  let plain: Buffer;
  try {
    plain = gunzipSync(gzipBytes, {
      maxOutputLength: PV_WEATHER_MAX_UNCOMPRESSED_BYTES,
    });
  } catch {
    fail("gunzip");
  }
  if (
    expected?.uncompressedBytes != null &&
    expected.uncompressedBytes !== plain.length
  ) {
    fail("uncompressed size");
  }
  const { header, bodyStart } = readHeader(plain);
  if (header.formatVersion !== PV_WEATHER_FORMAT_VERSION) fail("format");
  if (header.weatherDatabase !== DEFAULT_WEATHER_DATABASE) fail("weather database");
  if (header.timeStepHours !== TIME_STEP_HOURS_15) fail("time step");
  if (header.stepsPerYear !== STEPS) fail("steps");
  if (!Array.isArray(header.years) || !sameProductionYears(header.years as number[])) {
    fail("years");
  }
  const latitude = header.latitude;
  const longitude = header.longitude;
  const surfaceCount = header.surfaceCount;
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== "number" ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    fail("coordinates");
  }
  if (
    typeof surfaceCount !== "number" ||
    !Number.isInteger(surfaceCount) ||
    surfaceCount < 1 ||
    surfaceCount > 64
  ) {
    fail("surface count");
  }
  const years = (header.years as number[]).slice();
  const sampleCount = years.length * STEPS;
  if (plain.length !== bodyStart + sampleCount * 8) fail("body length");
  const seriesByYear: Record<number, number[]> = {};
  let offset = bodyStart;
  for (const year of years) {
    const series = new Array<number>(STEPS);
    for (let step = 0; step < STEPS; step += 1) {
      const value = plain.readDoubleLE(offset);
      if (!Number.isFinite(value)) fail(`sample ${year}:${step}`);
      series[step] = value;
      offset += 8;
    }
    seriesByYear[year] = series;
  }
  return {
    formatVersion: PV_WEATHER_FORMAT_VERSION,
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
    timeStepHours: TIME_STEP_HOURS_15,
    stepsPerYear: STEPS,
    years,
    latitude,
    longitude,
    surfaceCount,
    seriesByYear,
    sha256,
  };
}
