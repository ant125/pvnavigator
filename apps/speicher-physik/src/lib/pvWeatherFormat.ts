/**
 * Identity of the stored PV weather document.
 * Kept free of Node APIs so client bundles can read the version string.
 */
export const PV_WEATHER_FORMAT_VERSION = "speicher-grenze-pv-weather/v1" as const;

/** Gzip plaintext cap. The 15-year body is 4_204_800 bytes plus a short header. */
export const PV_WEATHER_MAX_UNCOMPRESSED_BYTES = 6 * 1024 * 1024;

/** Same gzip cap as the year-series function. */
export const PV_WEATHER_MAX_GZIP_BYTES = 5_000_000;

export const PV_WEATHER_MISSING_MESSAGE =
  "Die Wetterdaten dieser Berechnung sind nicht gespeichert. Die Robustheitsanalyse fragt PVGIS nicht erneut an.";

export const PV_WEATHER_CORRUPT_MESSAGE =
  "Die gespeicherten Wetterdaten dieser Berechnung sind beschädigt. Die Robustheitsanalyse fragt PVGIS nicht erneut an.";
