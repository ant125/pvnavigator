import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import type { TechnicalDayProfilesReady } from "@/lib/technicalDayProfiles";
import {
  TECHNICAL_DAY_PROFILE_NOTE,
  TECHNICAL_DAY_PROFILE_UNITS,
} from "@/lib/technicalDayProfiles";

import EnergyDemo from "./EnergyDemo";

function readyProfiles(
  withLoadSplit = false
): TechnicalDayProfilesReady {
  const intervals = Array.from({ length: 96 }, (_, index) => {
    const base = {
      index,
      yearIndex: 16320 + index,
      start: "00:00",
      pvKwh: index === 48 ? 1 : 0,
      loadKwh: 0.1,
      batteryChargeKwh: 0,
      batteryDischargeKwh: 0,
      soc: 0.5,
      gridImportKwh: 0.1,
      gridExportKwh: 0,
    };
    if (!withLoadSplit) return base;
    return {
      ...base,
      householdLoadKwh: 0.06,
      heatPumpLoadKwh: 0.04,
      evLoadKwh: 0,
    };
  });
  return {
    status: "ready",
    note: TECHNICAL_DAY_PROFILE_NOTE,
    units: TECHNICAL_DAY_PROFILE_UNITS,
    weatherYear: 2012,
    weatherDatabase: "PVGIS-SARAH2",
    pvYieldKwh: 8000,
    averagePvYieldKwhAnnual: 8100,
    technicalCapacityKwh: 12,
    batteryModelVersion: "1.1.0",
    timeStepHours: 0.25,
    backupReserveKwh: 0,
    ...(withLoadSplit
      ? {
          loadComponents: {
            heatPumpEnabled: true,
            evEnabled: false,
          },
        }
      : {}),
    days: {
      summer: {
        label: "20. Juni",
        month: 6,
        day: 20,
        date: "2012-06-20",
        yearIndexStart: 16320,
        socStartKwh: 3,
        intervals,
      },
      winter: {
        label: "20. Dezember",
        month: 12,
        day: 20,
        date: "2012-12-20",
        yearIndexStart: 33888,
        socStartKwh: 1,
        intervals: intervals.map((step) => ({
          ...step,
          yearIndex: 33888 + step.index,
        })),
      },
    },
  };
}

describe("EnergyDemo", () => {
  it("keeps the homepage demonstration caption and assumptions", () => {
    const html = renderToStaticMarkup(<EnergyDemo />);
    expect(html).toContain("Modellbeispiel · 24 Stunden · 96 Intervalle");
    expect(html).toContain("Annahmen des Modellbeispiels");
    expect(html).toContain("Sommertag");
    expect(html).toContain("Wintertag");
    expect(html).toContain('max="95"');
    expect(html).toContain("max. 3 kW");
    expect(html).not.toContain("technische Speichergrenze");
    expect(html).not.toContain("15 Min.");
    expect(html).not.toContain("1 Std.");
    expect(html).not.toContain("Verbrauchsaufteilung");
  });

  it("defaults the result chart to the hourly view", () => {
    const html = renderToStaticMarkup(
      <EnergyDemo dayProfiles={readyProfiles()} />
    );
    expect(html).toContain("20. Juni · Wetterjahr 2012 · 24 Intervalle");
    expect(html).toContain("technische Speichergrenze");
    expect(html).toContain("2012");
    expect(html).toContain("12");
    expect(html).toContain('max="23"');
    expect(html).toContain("15 Min.");
    expect(html).toContain("1 Std.");
    expect(html).toContain(
      "Die Darstellung basiert auf modellierten Verbrauchsprofilen und PVGIS-Wetterdaten"
    );
    expect(html).not.toContain("Annahmen des Modellbeispiels");
    expect(html).not.toContain("Verbrauchsaufteilung");
  });

  it("shows the load breakdown when component fields are present", () => {
    const html = renderToStaticMarkup(
      <EnergyDemo dayProfiles={readyProfiles(true)} />
    );
    expect(html).toContain("Verbrauchsaufteilung");
    expect(html).toContain(">Haushalt</dt>");
    expect(html).toContain(">Wärmepumpe</dt>");
    expect(html).toContain(">Gesamtverbrauch</dt>");
    expect(html).not.toContain(">Elektroauto</dt>");
  });
});
