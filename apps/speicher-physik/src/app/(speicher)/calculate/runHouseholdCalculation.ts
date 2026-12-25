import "server-only";

import { buildAddressString, geocodeAddress } from "@geocoding/core";
import {
  setVerifiedResult,
  type VerifiedResult,
} from "./verifiedResultStore.server";
import {
  calculateSpeicherResult,
  type SpeicherGrenzPayload,
} from "@/lib/calculateSpeicherResult";
import type {
  TechnicalDayProfiles,
  TechnicalYearSeriesCapture,
} from "@/lib/technicalDayProfiles";
import type { HouseholdLoadPipeline } from "@/lib/householdLoadPipeline";
import type { ZeroStorageBaselineVersion } from "@/lib/zeroStorageBaseline";
import type {
  RobustnessContinuation,
  WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import type { WwRobustnessPayload } from "@/lib/wpuqWwRobustnessStats";
import type { CalculationProgressHandler } from "@/lib/calculationProgress";
import type { SolarDaysPreparation } from "@/lib/prepareHorizontalSolarDays";
import type { PvWeatherCapture } from "@/lib/pvWeatherArtifact";
import type { PvSurfaceInput } from "../types/speicher";
import type {
  HeatPumpCalculationMeta,
  HeatPumpDhwService,
  HeatPumpTechnologyProduction,
} from "@/load/resolveHeatPumpLoadComponent";
import type {
  EvCalculationInput,
  EvCalculationMeta,
} from "@/load/resolveEvLoadComponent";
import { toGermanEvError } from "../utils/toGermanEvError";
import { withValidatedAnnualConsumption } from "../utils/annualConsumption";
import { assertValidHeatPumpConsumption } from "../utils/heatPumpConsumption";

export type HouseholdCalculationPayload = {
  verifiedResult: VerifiedResult;
  speicherGrenz: SpeicherGrenzPayload;
  robustness: WpuqRobustnessPayload | null;
  /**
   * Present when the 27 household profiles, and a Wasser/Wasser cohort,
   * are fetched in later requests. Absent once they are included.
   */
  robustnessContinuation?: RobustnessContinuation | null;
  /** Null unless production technology is Wasser/Wasser. */
  wasserWasserRobustness: WwRobustnessPayload | null;
  displayAddress: string;
  /** Resolved calculation metadata. Null when no heat-pump component was added. */
  heatPump: HeatPumpCalculationMeta | null;
  /** Per-weather-year EV metadata. Null when EV is absent/disabled. */
  ev: EvCalculationMeta | null;
  /**
   * Optional two-day slices at the technical Speichergrenze.
   * Missing on calculations stored before this field existed.
   */
  dayProfiles?: TechnicalDayProfiles;
  /**
   * H25 variant actually used for this run.
   * The public entry does not opt into Dynamisierung.
   */
  householdLoadPipeline: HouseholdLoadPipeline;
  /**
   * 0 kWh baseline rule; only for EV-first PV-Überschussladen. Written to
   * the snapshot as `zero_storage_baseline_version`.
   */
  zeroStorageBaselineVersion?: ZeroStorageBaselineVersion;
};

/**
 * Browser payload plus the quarter-hour year kept on the server.
 * `yearSeries` is never placed on `payload`.
 */
export type HouseholdCalculationRun = {
  payload: HouseholdCalculationPayload;
  yearSeries: TechnicalYearSeriesCapture | null;
  /**
   * Prepared horizontal solar artifact. Not placed on `payload` and not
   * persisted until a later local migration.
   */
  solarDays: SolarDaysPreparation;
  /**
   * Combined PV series for later robustness batches.
   * Not placed on `payload` and not written into the snapshot.
   */
  pvWeather: PvWeatherCapture | null;
};

function getGeocodeStatus(error: unknown): string | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "geocodeStatus" in error &&
    typeof (error as { geocodeStatus: unknown }).geocodeStatus === "string"
  ) {
    return (error as { geocodeStatus: string }).geocodeStatus;
  }

  return null;
}

export function toGermanGeocodeError(error: unknown): Error {
  const status = getGeocodeStatus(error);
  const message = error instanceof Error ? error.message : "";

  if (status === "ZERO_RESULTS") {
    return new Error(
      "Die Adresse konnte nicht gefunden werden. Bitte prüfen Sie Ihre Eingabe."
    );
  }

  if (status === "IMPRECISE_RESULT") {
    return new Error(
      "Die vollständige Adresse konnte nicht eindeutig gefunden werden. Bitte prüfen Sie Straße, Hausnummer, PLZ und Ort."
    );
  }

  if (status === "POSTAL_CODE_MISMATCH") {
    return new Error(
      "Die eingegebene PLZ stimmt nicht mit der gefundenen Adresse überein. Bitte prüfen Sie die PLZ."
    );
  }

  if (status === "INVALID_REQUEST") {
    return new Error("Bitte geben Sie eine vollständige Adresse ein.");
  }

  if (status === "REQUEST_DENIED" && message === "Server configuration error") {
    return new Error(
      "Die Geocodierung ist derzeit nicht verfügbar (Server-Konfiguration)."
    );
  }

  if (status === "UNKNOWN_ERROR" && message === "Geocoding request failed") {
    return new Error(
      "Die Adresse konnte nicht aufgelöst werden (Anfrage fehlgeschlagen). Bitte versuchen Sie es erneut."
    );
  }

  return new Error(
    "Die Adresse konnte nicht aufgelöst werden. Bitte versuchen Sie es erneut."
  );
}

export type HouseholdCalculationInput = {
  annualConsumptionKWh: number;
  pvSystemKwP: number;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  tiltDeg: number;
  azimuthDeg: number;
  pvSurfaces?: readonly PvSurfaceInput[] | undefined;
  heatPumpEnabled?: boolean;
  heatPumpConsumptionKWh?: number;
  heatPumpTechnology?: HeatPumpTechnologyProduction;
  heatPumpDhwService?: HeatPumpDhwService;
  ev?: EvCalculationInput;
  backupReserveKwh?: number;
};

/**
 * PV-Überschussladen mit Phasenzuteilung defers the 27-household cohort.
 * Standardladen and a surplus profile without a wallbox mode stay in the
 * main request.
 */
export function defersHouseholdRobustness(
  ev: EvCalculationInput | null | undefined,
): boolean {
  return (
    ev?.enabled === true &&
    ev.chargingStrategy === "pv-surplus" &&
    (ev.phaseMode === "single" ||
      ev.phaseMode === "three" ||
      ev.phaseMode === "automatic")
  );
}

/**
 * Same calculation as the server action. Optional onProgress is reporting only.
 */
export async function runHouseholdCalculation(
  params: HouseholdCalculationInput,
  onProgress?: CalculationProgressHandler
): Promise<HouseholdCalculationRun> {
  params = assertValidHeatPumpConsumption(withValidatedAnnualConsumption(params));

  const addressString = buildAddressString({
    street: params.street,
    houseNumber: params.houseNumber,
    postalCode: params.postalCode,
    city: params.city,
  });

  if (!addressString) {
    throw new Error("Bitte geben Sie eine vollständige Adresse ein.");
  }

  let latitude: number;
  let longitude: number;
  let displayAddress: string;

  try {
    const geocoded = await geocodeAddress(addressString, {
      requireExactAddress: true,
      expectedPostalCode: params.postalCode,
    });
    latitude = geocoded.latitude;
    longitude = geocoded.longitude;
    displayAddress = geocoded.formattedAddress || addressString;
  } catch (error) {
    throw toGermanGeocodeError(error);
  }

  await onProgress?.({ stage: "location" });

  try {
    const deferRobustness = defersHouseholdRobustness(params.ev);
    const calculationInput = {
      annualConsumptionKWh: params.annualConsumptionKWh,
      pvSystemKwP: params.pvSystemKwP,
      latitude,
      longitude,
      tiltDeg: params.tiltDeg,
      azimuthDeg: params.azimuthDeg,
      pvSurfaces: params.pvSurfaces,
      heatPumpEnabled: params.heatPumpEnabled,
      heatPumpConsumptionKWh: params.heatPumpConsumptionKWh,
      heatPumpTechnology: params.heatPumpTechnology,
      heatPumpDhwService: params.heatPumpDhwService,
      ev: params.ev,
      backupReserveKwh: params.backupReserveKwh,
      onProgress,
      includeHorizontalSolar: true as const,
    };
    const {
      verifiedResult,
      speicherGrenz,
      robustness,
      robustnessContinuation,
      wasserWasserRobustness,
      heatPump,
      ev,
      dayProfiles,
      yearSeries,
      householdLoadPipeline,
      solarDays,
      pvWeather,
      zeroStorageBaselineVersion,
    } = deferRobustness
      ? await calculateSpeicherResult({
          ...calculationInput,
          householdRobustness: "separate",
        })
      : await calculateSpeicherResult({
          ...calculationInput,
          householdRobustness: "included",
        });

    if (solarDays.status === "ready") {
      console.info(
        `[speicher] horizontale Solardaten bereit Jahr=${solarDays.weatherYear} gzipBytes=${solarDays.encoded.gzipBytes} fetchMs=${Math.round(solarDays.fetchMs)}`,
      );
    } else if (solarDays.status === "unavailable") {
      console.warn(
        `[speicher] horizontale Solardaten fehlen Grund=${solarDays.reason}`,
      );
    }

    return {
      payload: {
        verifiedResult: setVerifiedResult(verifiedResult),
        speicherGrenz,
        robustness,
        ...(robustnessContinuation ? { robustnessContinuation } : {}),
        wasserWasserRobustness,
        displayAddress,
        heatPump,
        ev,
        dayProfiles,
        householdLoadPipeline,
        ...(zeroStorageBaselineVersion ? { zeroStorageBaselineVersion } : {}),
      },
      yearSeries,
      solarDays,
      pvWeather,
    };
  } catch (error) {
    throw toGermanEvError(error);
  }
}
