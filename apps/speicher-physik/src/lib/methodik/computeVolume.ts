/**
 * Documented compute-volume arithmetic for the Methodik Übersicht demo.
 * Counts Jahresvarianten as Speicherszenarien × Wetterjahre × Lastprofilvarianten
 * for one pass of PV-Überschussladen mit Bedarfsabsicherung (no EV solver iterations).
 */

export const METHODIK_STORAGE_SCENARIOS = 29;
export const METHODIK_WEATHER_YEARS = 15;
export const METHODIK_TIMESTEPS_PER_YEAR = 35_040;

export type MethodikComputeVolumeOptionId =
  | "hauptberechnung"
  | "robustheit"
  | "wasserwasser";

export type MethodikComputeVolumeOption = {
  id: MethodikComputeVolumeOptionId;
  label: string;
  loadProfilesLabel: string;
  loadProfiles: number;
  jahresvarianten: number;
  zeitintervalle: number;
};

function volumeForLoadProfiles(loadProfiles: number): {
  jahresvarianten: number;
  zeitintervalle: number;
} {
  const jahresvarianten =
    METHODIK_STORAGE_SCENARIOS * METHODIK_WEATHER_YEARS * loadProfiles;
  return {
    jahresvarianten,
    zeitintervalle: jahresvarianten * METHODIK_TIMESTEPS_PER_YEAR,
  };
}

export const METHODIK_COMPUTE_VOLUME_OPTIONS: readonly MethodikComputeVolumeOption[] =
  [
    {
      id: "hauptberechnung",
      label: "Nur Hauptberechnung",
      loadProfilesLabel: "1 Lastprofil",
      loadProfiles: 1,
      ...volumeForLoadProfiles(1),
    },
    {
      id: "robustheit",
      label: "Mit Robustheitsanalyse",
      loadProfilesLabel: "28 Lastprofile",
      loadProfiles: 28,
      ...volumeForLoadProfiles(28),
    },
    {
      id: "wasserwasser",
      label: "Mit zusätzlichen Wasser/Wasser-Referenzprofilen",
      loadProfilesLabel: "52 Lastprofilvarianten",
      loadProfiles: 52,
      ...volumeForLoadProfiles(52),
    },
  ] as const;

export function formatMethodikCountDe(value: number): string {
  return new Intl.NumberFormat("de-DE").format(value);
}
