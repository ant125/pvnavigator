/**
 * Fetches and encodes horizontal solar days for one weather year.
 *
 * A failed extra query returns `unavailable`. It does not invent values and
 * it does not decide whether the PV report can be saved.
 */

import {
  HorizontalSolarError,
  loadHorizontalSolarYear,
} from "../../../../packages/pvgis-adapter/src/horizontalSolar";
import {
  encodeSolarDays,
  type EncodedSolarDays,
} from "./solarDaysArtifact";

export type SolarDaysUnavailableReason =
  | "timeout"
  | "request-failed"
  | "invalid-response"
  | "weather-year-missing"
  | "unexpected";

export type SolarDaysPreparation =
  | {
      status: "ready";
      weatherYear: number;
      encoded: EncodedSolarDays;
      fetchMs: number;
      radiationDatabase: string;
      temperatureDatabase: string;
      optionalFields: {
        windSpeed: boolean;
        reconstructedFlag: boolean;
      };
    }
  | {
      status: "unavailable";
      reason: SolarDaysUnavailableReason;
      message: string;
    }
  | { status: "not-requested" };

const MESSAGES: Record<SolarDaysUnavailableReason, string> = {
  timeout: "Die zusätzliche horizontale PVGIS-Abfrage hat das Zeitlimit erreicht.",
  "request-failed": "Die zusätzliche horizontale PVGIS-Abfrage ist fehlgeschlagen.",
  "invalid-response":
    "Die zusätzliche horizontale PVGIS-Antwort enthält nicht die erwarteten Strahlungsfelder.",
  "weather-year-missing":
    "Für diese Berechnung liegt kein repräsentatives Wetterjahr vor.",
  unexpected: "Die zusätzlichen Solardaten konnten nicht aufbereitet werden.",
};

export async function prepareHorizontalSolarDays(params: {
  latitude: number;
  longitude: number;
  weatherYear: number | null;
  fetchImpl?: typeof fetch;
}): Promise<SolarDaysPreparation> {
  if (params.weatherYear === null) {
    return {
      status: "unavailable",
      reason: "weather-year-missing",
      message: MESSAGES["weather-year-missing"],
    };
  }
  const started = performance.now();
  try {
    const year = await loadHorizontalSolarYear({
      latitude: params.latitude,
      longitude: params.longitude,
      year: params.weatherYear,
      fetchImpl: params.fetchImpl,
    });
    const fetchMs = performance.now() - started;
    const encoded = encodeSolarDays({
      weatherYear: year.weatherYear,
      radiationDatabase: year.radiationDatabase,
      temperatureDatabase: year.temperatureDatabase,
      windPresent: year.windPresent,
      reconstructedPresent: year.reconstructedPresent,
      hours: year.hours,
    });
    return {
      status: "ready",
      weatherYear: year.weatherYear,
      encoded,
      fetchMs,
      radiationDatabase: year.radiationDatabase,
      temperatureDatabase: year.temperatureDatabase,
      optionalFields: {
        windSpeed: year.windPresent,
        reconstructedFlag: year.reconstructedPresent,
      },
    };
  } catch (error) {
    const reason: SolarDaysUnavailableReason =
      error instanceof HorizontalSolarError
        ? error.reason
        : "unexpected";
    return {
      status: "unavailable",
      reason,
      message: MESSAGES[reason],
    };
  }
}
