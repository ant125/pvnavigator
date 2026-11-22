import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { SolarConditionsPanel } from "./SolarConditions";
import type { StoredSolarDay } from "@/lib/storedSolarDay";

function day(overrides: Partial<StoredSolarDay> = {}): StoredSolarDay {
  return {
    weatherYear: 2006,
    date: "2006-12-20",
    month: 12,
    day: 20,
    globalKwhM2: 1.41507,
    beamKwhM2: 0.95707,
    diffuseKwhM2: 0.458,
    reflectedKwhM2: 0,
    directFractionPercent: 67.6341099733582,
    daylightMeanTemperatureC: -1.2,
    maxSunElevationDeg: 18.19,
    sunElevationHours: 7,
    sunHourNote: "Anzahl lokaler Stunden mit Sonnenhöhe über 0°. Keine gemessene Sonnenscheindauer.",
    reconstructedHours: 2,
    ...overrides,
  };
}

describe("Solarbedingungen", () => {
  it("shows the stored day and keeps reflection when it is above zero", () => {
    const html = renderToStaticMarkup(
      <SolarConditionsPanel
        day={day({
          globalKwhM2: 1.35,
          beamKwhM2: 0.7,
          diffuseKwhM2: 0.2,
          reflectedKwhM2: 0.1,
          directFractionPercent: 36.64,
          daylightMeanTemperatureC: 11.94,
        })}
      />,
    );
    expect(html).toContain("Solarbedingungen");
    expect(html).toContain("Direktstrahlung");
    expect(html).toContain("36,6 %");
    expect(html).toContain("Diffusstrahlung");
    expect(html).toContain("1,35");
    expect(html).toContain("kWh/m²");
    expect(html).toContain("11,9");
    expect(html).toContain("Sonneneinstrahlung");
    expect(html).toContain("Temperatur tagsüber");
    expect(html).toContain("Horizontale Globalstrahlung auf die Erdoberfläche.");
    expect(html).toContain("Reflektierte Strahlung");
    expect(html).not.toContain("Weitere Angaben");
    expect(html).not.toContain("Methodik & Quellen");
    expect(html).not.toContain("Maximale Sonnenhöhe");
    expect(html).not.toContain("PV-Erzeugung");
    expect(html).not.toContain("Wetterjahr");
    expect(html).not.toContain("Sonnig");
    expect(html).not.toContain("bewölkt");
    expect(html).not.toContain("Regen");
    expect(html).not.toContain("Schnee");
    expect(html).not.toContain("Wolkenbedeckung");
  });

  it("omits the bar when the day has no horizontal radiation", () => {
    const html = renderToStaticMarkup(
      <SolarConditionsPanel
        day={day({
          globalKwhM2: 0,
          beamKwhM2: 0,
          diffuseKwhM2: 0,
          reflectedKwhM2: 0,
          directFractionPercent: null,
          reconstructedHours: 0,
        })}
      />,
    );
    expect(html).not.toContain("Verteilung der horizontalen Strahlung");
    expect(html).not.toContain("Reflektierte Strahlung");
    expect(html).not.toContain("rekonstruierte Strahlung");
    expect(html).toContain(">—<");
  });
});
