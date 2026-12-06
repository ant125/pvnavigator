import { describe, expect, it } from "vitest";

import {
  METHODIK_COMPUTE_VOLUME_OPTIONS,
  METHODIK_STORAGE_SCENARIOS,
  METHODIK_TIMESTEPS_PER_YEAR,
  METHODIK_WEATHER_YEARS,
  formatMethodikCountDe,
} from "./computeVolume";

describe("methodik compute volume demo", () => {
  it("uses the documented scenario, weather-year and timestep constants", () => {
    expect(METHODIK_STORAGE_SCENARIOS).toBe(29);
    expect(METHODIK_WEATHER_YEARS).toBe(15);
    expect(METHODIK_TIMESTEPS_PER_YEAR).toBe(35_040);
  });

  it("matches the published Jahresvarianten and Zeitintervalle for each option", () => {
    expect(METHODIK_COMPUTE_VOLUME_OPTIONS.map((option) => option.id)).toEqual([
      "hauptberechnung",
      "robustheit",
      "wasserwasser",
    ]);

    expect(METHODIK_COMPUTE_VOLUME_OPTIONS[0]).toMatchObject({
      loadProfiles: 1,
      jahresvarianten: 435,
      zeitintervalle: 15_242_400,
    });
    expect(METHODIK_COMPUTE_VOLUME_OPTIONS[1]).toMatchObject({
      loadProfiles: 28,
      jahresvarianten: 12_180,
      zeitintervalle: 426_787_200,
    });
    expect(METHODIK_COMPUTE_VOLUME_OPTIONS[2]).toMatchObject({
      loadProfiles: 52,
      jahresvarianten: 22_620,
      zeitintervalle: 792_604_800,
    });
  });

  it("formats counts for German documentation copy", () => {
    expect(formatMethodikCountDe(12_180)).toBe("12.180");
    expect(formatMethodikCountDe(426_787_200)).toBe("426.787.200");
  });
});
