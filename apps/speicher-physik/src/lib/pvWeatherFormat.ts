/**
 * Identity of the stored PV weather document.
 * Kept free of Node APIs so client bundles can read the version string.
 * Format constants live in `@energy-simulation/core/pvWeatherFormat` (B9);
 * the German messages stay here.
 */
export {
  PV_WEATHER_FORMAT_VERSION,
  PV_WEATHER_MAX_GZIP_BYTES,
  PV_WEATHER_MAX_UNCOMPRESSED_BYTES,
} from "@energy-simulation/core/pvWeatherFormat";

export const PV_WEATHER_MISSING_MESSAGE =
  "Die Wetterdaten dieser Berechnung sind nicht gespeichert. Die Robustheitsanalyse fragt PVGIS nicht erneut an.";

export const PV_WEATHER_CORRUPT_MESSAGE =
  "Die gespeicherten Wetterdaten dieser Berechnung sind beschädigt. Die Robustheitsanalyse fragt PVGIS nicht erneut an.";
