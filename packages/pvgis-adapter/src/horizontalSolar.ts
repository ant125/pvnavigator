/**
 * One extra PVGIS-SARAH2 seriescalc for horizontal irradiance.
 *
 * Roof production stays in `buildSeriescalcUrl` (`pvcalculation=1`, no
 * `components`). This module never reads `P` and never writes a PV series.
 *
 * Time base matches `alignPvgisRowsToBerlinLocal8760`: UTC stamp →
 * Europe/Berlin → drop local 29 February → fixed non-leap hour index.
 * Irradiance energy of a repeated local hour is summed. Temperature, wind,
 * and sun elevation are not summed. A local hour with no sample stays null.
 */

import {
  HOURS_PER_NON_LEAP_YEAR,
  nonLeapCivilHourIndex,
  utcMsToBerlinLocalParts,
} from "./index";

const SERIES_CALC_URL = "https://re.jrc.ec.europa.eu/api/v5_2/seriescalc";
const RADIATION_DATABASE = "PVGIS-SARAH2";
const ATTEMPTS = 2;
const TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [500];

export type HorizontalSolarReason =
  | "timeout"
  | "request-failed"
  | "invalid-response";

export class HorizontalSolarError extends Error {
  readonly reason: HorizontalSolarReason;

  constructor(reason: HorizontalSolarReason, message: string) {
    super(message);
    this.name = "HorizontalSolarError";
    this.reason = reason;
  }
}

export type AlignedHorizontalHour = {
  /** kWh/m². Null when this local hour has no complete irradiance sample. */
  globalKwhM2: number | null;
  beamKwhM2: number | null;
  diffuseKwhM2: number | null;
  reflectedKwhM2: number | null;
  /**
   * Highest observed sun elevation in the local hour, degrees.
   * Null when H_sun was not observed.
   */
  sunElevationDeg: number | null;
  /**
   * Mean air temperature of the samples in this local hour, °C.
   * When any sample has H_sun > 0, only those samples are averaged.
   */
  temperatureC: number | null;
  /** Mean wind speed, m/s. Null when WS10m is absent or unobserved. */
  windSpeedMs: number | null;
  /**
   * True when any observed sample has Int other than 0.
   * Null when Int is absent from the response or this hour has no sample.
   */
  reconstructed: boolean | null;
  /** Complete irradiance samples that landed in this local hour. */
  irradianceSamples: number;
};

export type HorizontalSolarYear = {
  weatherYear: number;
  radiationDatabase: string;
  temperatureDatabase: string;
  windPresent: boolean;
  reconstructedPresent: boolean;
  hours: AlignedHorizontalHour[];
  /** Rows accepted from the response, including local 29 February rows. */
  rowCount: number;
};

type RawSolarRow = {
  time?: string;
  "Gb(i)"?: number;
  "Gd(i)"?: number;
  "Gr(i)"?: number;
  H_sun?: number;
  T2m?: number;
  WS10m?: number;
  Int?: number;
};

type Slot = {
  beam: number;
  diffuse: number;
  reflected: number;
  irradianceN: number;
  elevationMax: number;
  elevationSeen: boolean;
  tempSum: number;
  tempN: number;
  sunTempSum: number;
  sunTempN: number;
  windSum: number;
  windN: number;
  reconstructed: boolean;
  reconstructedSeen: boolean;
  sunAbove: boolean;
};

export function buildHorizontalSolarUrl(params: {
  latitude: number;
  longitude: number;
  year: number;
}): string {
  if (!Number.isInteger(params.year) || params.year < 1900 || params.year > 2100) {
    throw new HorizontalSolarError(
      "invalid-response",
      "The horizontal solar query needs a calendar year",
    );
  }
  const url = new URL(SERIES_CALC_URL);
  url.searchParams.set("lat", String(params.latitude));
  url.searchParams.set("lon", String(params.longitude));
  url.searchParams.set("raddatabase", RADIATION_DATABASE);
  url.searchParams.set("pvcalculation", "0");
  url.searchParams.set("angle", "0");
  url.searchParams.set("aspect", "0");
  url.searchParams.set("components", "1");
  url.searchParams.set("startyear", String(params.year));
  url.searchParams.set("endyear", String(params.year));
  url.searchParams.set("outputformat", "json");
  url.searchParams.set("hourly", "1");
  return url.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function requiredSample(row: RawSolarRow, key: "Gb(i)" | "Gd(i)" | "Gr(i)"): number | null {
  if (!Object.prototype.hasOwnProperty.call(row, key)) return null;
  const value = finiteNumber(row[key]);
  if (value === null) {
    throw new HorizontalSolarError(
      "invalid-response",
      `PVGIS horizontal field ${key} is not a number`,
    );
  }
  return value;
}

function optionalSample(
  row: RawSolarRow,
  key: "H_sun" | "T2m" | "WS10m" | "Int",
): number | null {
  if (!Object.prototype.hasOwnProperty.call(row, key)) return null;
  const value = finiteNumber(row[key]);
  if (value === null) {
    throw new HorizontalSolarError(
      "invalid-response",
      `PVGIS horizontal field ${key} is not a number`,
    );
  }
  return value;
}

function emptySlot(): Slot {
  return {
    beam: 0,
    diffuse: 0,
    reflected: 0,
    irradianceN: 0,
    elevationMax: Number.NEGATIVE_INFINITY,
    elevationSeen: false,
    tempSum: 0,
    tempN: 0,
    sunTempSum: 0,
    sunTempN: 0,
    windSum: 0,
    windN: 0,
    reconstructed: false,
    reconstructedSeen: false,
    sunAbove: false,
  };
}

function berlinIndexOfStamp(timeStr: string): number | "skip" | "invalid" {
  if (timeStr.length < 13) return "invalid";
  const year = Number(timeStr.slice(0, 4));
  const monthUtc = Number(timeStr.slice(4, 6));
  const dayUtc = Number(timeStr.slice(6, 8));
  const hour = Number(timeStr.slice(9, 11));
  const minute = Number(timeStr.slice(11, 13));
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(monthUtc) ||
    !Number.isFinite(dayUtc) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return "invalid";
  }
  const berlin = utcMsToBerlinLocalParts(
    Date.UTC(year, monthUtc - 1, dayUtc, hour, minute),
  );
  if (berlin.month === 2 && berlin.day === 29) return "skip";
  return nonLeapCivilHourIndex(berlin.month, berlin.day, berlin.hour);
}

/**
 * Align horizontal PVGIS rows onto the same 8760 Berlin hours as PV production.
 * Missing hours stay null. They are not written as zero.
 */
export function alignHorizontalSolarRows(
  raw: readonly RawSolarRow[],
  options: { windPresent: boolean; reconstructedPresent: boolean },
): AlignedHorizontalHour[] {
  const slots = Array.from({ length: HOURS_PER_NON_LEAP_YEAR }, emptySlot);

  for (const row of raw) {
    if (!row.time) continue;
    const index = berlinIndexOfStamp(row.time);
    if (index === "invalid" || index === "skip") continue;
    const slot = slots[index];

    const beam = requiredSample(row, "Gb(i)");
    const diffuse = requiredSample(row, "Gd(i)");
    const reflected = requiredSample(row, "Gr(i)");
    if (beam !== null && diffuse !== null && reflected !== null) {
      if (beam < 0 || diffuse < 0 || reflected < 0) {
        throw new HorizontalSolarError(
          "invalid-response",
          "Horizontal irradiance contains a negative value",
        );
      }
      slot.beam += beam / 1000;
      slot.diffuse += diffuse / 1000;
      slot.reflected += reflected / 1000;
      slot.irradianceN += 1;
    }

    const elevation = optionalSample(row, "H_sun");
    if (elevation !== null) {
      if (elevation < -1 || elevation > 90) {
        throw new HorizontalSolarError(
          "invalid-response",
          "Sun elevation is outside the expected range",
        );
      }
      slot.elevationSeen = true;
      if (elevation > slot.elevationMax) slot.elevationMax = elevation;
      if (elevation > 0) slot.sunAbove = true;
    }

    const temperature = optionalSample(row, "T2m");
    if (temperature !== null) {
      if (temperature < -80 || temperature > 60) {
        throw new HorizontalSolarError(
          "invalid-response",
          "Air temperature is outside the expected range",
        );
      }
      slot.tempSum += temperature;
      slot.tempN += 1;
      if (elevation !== null && elevation > 0) {
        slot.sunTempSum += temperature;
        slot.sunTempN += 1;
      }
    }

    if (options.windPresent) {
      const wind = optionalSample(row, "WS10m");
      if (wind !== null) {
        if (wind < 0 || wind > 80) {
          throw new HorizontalSolarError(
            "invalid-response",
            "Wind speed is outside the expected range",
          );
        }
        slot.windSum += wind;
        slot.windN += 1;
      }
    }

    if (options.reconstructedPresent) {
      const flag = optionalSample(row, "Int");
      if (flag !== null) {
        slot.reconstructedSeen = true;
        if (flag !== 0) slot.reconstructed = true;
      }
    }
  }

  return slots.map((slot) => {
    const complete = slot.irradianceN > 0;
    const temperature =
      slot.sunTempN > 0
        ? slot.sunTempSum / slot.sunTempN
        : slot.tempN > 0
          ? slot.tempSum / slot.tempN
          : null;
    return {
      globalKwhM2: complete
        ? slot.beam + slot.diffuse + slot.reflected
        : null,
      beamKwhM2: complete ? slot.beam : null,
      diffuseKwhM2: complete ? slot.diffuse : null,
      reflectedKwhM2: complete ? slot.reflected : null,
      sunElevationDeg: slot.elevationSeen ? slot.elevationMax : null,
      temperatureC: temperature,
      windSpeedMs:
        options.windPresent && slot.windN > 0 ? slot.windSum / slot.windN : null,
      reconstructed: options.reconstructedPresent
        ? slot.reconstructedSeen
          ? slot.reconstructed
          : null
        : null,
      irradianceSamples: slot.irradianceN,
    };
  });
}

function readHourlyRows(data: unknown): {
  rows: RawSolarRow[];
  radiationDatabase: string;
  temperatureDatabase: string;
} {
  if (!isRecord(data)) {
    throw new HorizontalSolarError(
      "invalid-response",
      "PVGIS horizontal response is not a JSON object",
    );
  }
  const inputs = isRecord(data.inputs) ? data.inputs : null;
  const meteo = inputs && isRecord(inputs.meteo_data) ? inputs.meteo_data : null;
  const radiationDatabase = meteo ? meteo.radiation_db : null;
  const temperatureDatabase = meteo ? meteo.meteo_db : null;
  if (radiationDatabase !== RADIATION_DATABASE) {
    throw new HorizontalSolarError(
      "invalid-response",
      "PVGIS horizontal response is not PVGIS-SARAH2",
    );
  }
  if (typeof temperatureDatabase !== "string" || temperatureDatabase.length === 0) {
    throw new HorizontalSolarError(
      "invalid-response",
      "PVGIS horizontal response has no temperature database",
    );
  }

  const mounting =
    inputs && isRecord(inputs.mounting_system) ? inputs.mounting_system : null;
  const fixed = mounting && isRecord(mounting.fixed) ? mounting.fixed : null;
  if (fixed) {
    const slope = isRecord(fixed.slope) ? finiteNumber(fixed.slope.value) : null;
    const azimuth = isRecord(fixed.azimuth)
      ? finiteNumber(fixed.azimuth.value)
      : null;
    if (slope !== null && slope !== 0) {
      throw new HorizontalSolarError(
        "invalid-response",
        "PVGIS horizontal response used a non-zero slope",
      );
    }
    if (azimuth !== null && azimuth !== 0) {
      throw new HorizontalSolarError(
        "invalid-response",
        "PVGIS horizontal response used a non-zero aspect",
      );
    }
  }

  const outputs = isRecord(data.outputs) ? data.outputs : null;
  const hourly = outputs?.hourly ?? outputs?.hourly_fixed;
  if (!Array.isArray(hourly) || hourly.length === 0) {
    throw new HorizontalSolarError(
      "invalid-response",
      "PVGIS horizontal response has no hourly rows",
    );
  }

  const rows: RawSolarRow[] = [];
  for (const entry of hourly) {
    if (!isRecord(entry) || typeof entry.time !== "string") {
      throw new HorizontalSolarError(
        "invalid-response",
        "PVGIS horizontal row has no timestamp",
      );
    }
    rows.push(entry as RawSolarRow);
  }

  const sample = rows[0];
  for (const key of ["Gb(i)", "Gd(i)", "Gr(i)", "H_sun", "T2m"] as const) {
    if (!Object.prototype.hasOwnProperty.call(sample, key)) {
      throw new HorizontalSolarError(
        "invalid-response",
        `PVGIS horizontal response is missing ${key}`,
      );
    }
  }

  return { rows, radiationDatabase, temperatureDatabase };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTimeout(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = (error as { name?: string }).name;
  return name === "AbortError" || name === "TimeoutError";
}

async function requestJson(
  url: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, { signal: controller.signal });
      if (!response.ok) {
        throw new HorizontalSolarError(
          "request-failed",
          `PVGIS horizontal request failed with status ${response.status}`,
        );
      }
      return await response.json();
    } catch (error) {
      if (error instanceof HorizontalSolarError) throw error;
      lastError = error;
      const retry = attempt < ATTEMPTS - 1 && (isTimeout(error) || error instanceof TypeError);
      if (!retry) break;
      await sleep(RETRY_DELAYS_MS[attempt] ?? 500);
    } finally {
      clearTimeout(timer);
    }
  }
  if (isTimeout(lastError)) {
    throw new HorizontalSolarError(
      "timeout",
      "PVGIS horizontal request timed out",
    );
  }
  throw new HorizontalSolarError(
    "request-failed",
    "PVGIS horizontal request failed",
  );
}

export async function loadHorizontalSolarYear(params: {
  latitude: number;
  longitude: number;
  year: number;
  fetchImpl?: typeof fetch;
}): Promise<HorizontalSolarYear> {
  const url = buildHorizontalSolarUrl(params);
  const data = await requestJson(url, params.fetchImpl ?? fetch);
  const parsed = readHourlyRows(data);
  const windPresent = parsed.rows.some((row) =>
    Object.prototype.hasOwnProperty.call(row, "WS10m"),
  );
  const reconstructedPresent = parsed.rows.some((row) =>
    Object.prototype.hasOwnProperty.call(row, "Int"),
  );
  return {
    weatherYear: params.year,
    radiationDatabase: parsed.radiationDatabase,
    temperatureDatabase: parsed.temperatureDatabase,
    windPresent,
    reconstructedPresent,
    hours: alignHorizontalSolarRows(parsed.rows, {
      windPresent,
      reconstructedPresent,
    }),
    rowCount: parsed.rows.length,
  };
}
