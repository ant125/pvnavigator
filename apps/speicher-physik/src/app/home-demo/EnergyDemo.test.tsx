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
    expect(html).toContain('for="speicher-demo-interval"');
    expect(html).toContain('id="speicher-demo-interval"');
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
    expect(html).toContain('for="speicher-day-interval"');
    expect(html).toContain('id="speicher-day-interval"');
    expect(html).not.toContain("speicher-demo-interval");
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

  it("shows the hourly peak and both battery flows for a mixed hour", () => {
    const profiles = readyProfiles();
    const steps = profiles.days.summer.intervals;
    steps[48] = { ...steps[48], loadKwh: 2, batteryDischargeKwh: 0.5 };
    steps[49] = { ...steps[49], batteryChargeKwh: 0.25 };

    const html = renderToStaticMarkup(<EnergyDemo dayProfiles={profiles} />);
    expect(html).toContain("Verbrauch · Ø der Stunde");
    expect(html).toContain("2,30 kW");
    expect(html).toContain("Verbrauchsspitze (15 Min.)");
    expect(html).toContain("8,00 kW");
    expect(html).toContain("Speicherladung");
    expect(html).toContain("0,25 kWh");
    expect(html).toContain("Speicherentladung");
    expect(html).toContain("0,50 kWh");
    expect(html).toContain("SOC · Stundenende");
    expect(html).toContain("Skala ±");
    expect(html).not.toContain("Batterie · Laden</dt>");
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

  it("shows one stored day without the summer and winter switch", () => {
    const intervals = Array.from({ length: 96 }, (_, index) => ({
      index,
      yearIndex: 16320 + index,
      start: "00:00",
      pvKwh: index === 48 ? 1 : 0,
      loadKwh: 0.1,
      householdLoadKwh: 0.1,
      heatPumpLoadKwh: 0,
      evLoadKwh: 0,
      batteryChargeKwh: 0,
      batteryDischargeKwh: 0,
      soc: 0.4,
      gridImportKwh: 0.1,
      gridExportKwh: 0,
    }));
    const html = renderToStaticMarkup(
      <EnergyDemo
        storedDay={{
          weatherYear: 2006,
          weatherDatabase: "PVGIS-SARAH2",
          technicalCapacityKwh: 8,
          note: "Ein Kalendertag aus der gespeicherten Jahressimulation.",
          loadComponents: { heatPumpEnabled: false, evEnabled: false },
          day: {
            label: "20. Juni",
            month: 6,
            day: 20,
            date: "2006-06-20",
            yearIndexStart: 16320,
            socStartKwh: 1.6,
            intervals,
          },
        }}
      />,
    );
    expect(html).toContain("20. Juni · Wetterjahr 2006 · 24 Intervalle");
    expect(html).toContain('id="speicher-day-interval"');
    expect(html).toContain("15 Min.");
    expect(html).toContain("1 Std.");
    expect(html).toContain(">Haushalt</dt>");
    expect(html).not.toContain("Sommertag");
    expect(html).not.toContain("Wintertag");
    expect(html).not.toContain(">Wärmepumpe</dt>");
    expect(html).not.toContain("speicher-demo-interval");
    expect(html.match(/id="speicher-day-interval"/g)).toHaveLength(1);
  });
});
