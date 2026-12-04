import { describe, expect, it } from "vitest";
import {
  evWindowBounded,
  evClock,
  EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID,
} from "@ev-profile/loader";
import { commuterEvInput } from "@/test/evFixtures";
import {
  buildEvCalculationMeta,
  resolveEvLoadComponentForYear,
} from "@/load/resolveEvLoadComponent";
import {
  deriveEvReportView,
  formatEvChargePowerKw,
  formatEvHomeWindow,
} from "./evReportPresentation";

describe("EV window/power formatting", () => {
  it("formats same-day, overnight, and German charge-power labels", () => {
    expect(
      formatEvHomeWindow(evWindowBounded(evClock(10, 0), evClock(16, 0)))
    ).toBe("10:00–16:00");
    expect(
      formatEvHomeWindow(evWindowBounded(evClock(18, 0), evClock(7, 0)))
    ).toBe("18:00–07:00");
    expect(
      formatEvHomeWindow(evWindowBounded(evClock(0, 0), evClock(24, 0)))
    ).toBe("Ganztägig zu Hause angeschlossen");
    expect(formatEvHomeWindow({ kind: "unavailable" })).toBe(
      "Keine Heimladung an diesem Tag"
    );
    expect(formatEvChargePowerKw(2.3)).toBe("2,3\u00A0kW");
    expect(formatEvChargePowerKw(11)).toBe("11\u00A0kW");
  });
});

describe("deriveEvReportView", () => {
  it("shows the calculation inputs and multi-year derived energy", () => {
    const evInput = commuterEvInput();
    const y2018 = resolveEvLoadComponentForYear({ evInput, year: 2018 });
    const y2019 = resolveEvLoadComponentForYear({ evInput, year: 2019 });
    const ev = buildEvCalculationMeta(
      { 2018: y2018.meta, 2019: y2019.meta },
      [2018, 2019],
      evInput
    );
    const view = deriveEvReportView(ev);
    const byLabel = Object.fromEntries(
      view.inputRows.map((row) => [row.label, row.value])
    );

    expect(byLabel["Jahresfahrleistung"]).toBe("15\u202F000\u00A0km / Jahr");
    expect(byLabel["Stromverbrauch"]).toBe("18\u00A0kWh / 100 km");
    expect(byLabel["nutzbare Batteriekapazität"]).toBe("60\u00A0kWh");
    expect(byLabel["typische Fahrstrecke Montag–Freitag"]).toBe("40\u00A0km / Tag");
    expect(byLabel["typische Fahrstrecke Samstag"]).toBe("20\u00A0km");
    expect(byLabel["typische Fahrstrecke Sonntag"]).toBe("10\u00A0km");
    expect(byLabel["maximale Heimladeleistung"]).toBe("11\u00A0kW");
    expect(byLabel["Ladefenster Montag–Freitag"]).toBe("18:00–07:00");
    expect(byLabel["Ladefenster Samstag"]).toBe("10:00–16:00");
    expect(byLabel["Ladefenster Sonntag"]).not.toContain(
      "Angenommene Ladezeit"
    );
    expect(byLabel["Laden am Arbeitsplatz"]).toBe("Ja");
    expect(byLabel["kWh / Monat"]).toBe("80\u00A0kWh / Monat");
    expect(byLabel["Ladetage / Monat"]).toBe("8\u00A0Tage / Monat");

    const derived = Object.fromEntries(
      view.derivedRows.map((row) => [row.label, row.valueKwh])
    );
    expect(derived["Jährlicher EV-Energiebedarf"]).toBe(
      ev.annualDrivingDemandKwh
    );
    expect(derived["Davon am Arbeitsplatz geladen"]).toBe(
      ev.averageWorkplaceAcceptedKwh
    );
    expect(derived["Zu Hause geladen"]).toBe(ev.averageHomeChargedKwh);
    expect(derived["Zu Hause geladen"]).toBeGreaterThan(0);
    expect(derived["Davon am Arbeitsplatz geladen"]).toBe(
      ev.averageWorkplaceAcceptedKwh
    );
    expect(
      view.derivedRows.some((row) => row.label.includes("deklariert"))
    ).toBe(false);
    expect(
      view.derivedRows.some((row) => row.label.includes("Nicht gedeckter"))
    ).toBe(false);
  });

  it("does not present ohne-Speicher charging as an unsimulated capacity", () => {
    const evInput = commuterEvInput();
    const year = resolveEvLoadComponentForYear({ evInput, year: 2018 });
    year.meta.phaseMode = "automatic";
    const ev = buildEvCalculationMeta({ 2018: year.meta }, [2018], evInput, {
      averageHomeWithoutStorageKwh: 10,
      referenceStorageKwh: 38,
      referenceStorageSimulated: false,
    });
    const view = deriveEvReportView(ev);
    expect(view.derivedRows.map((row) => row.label)).toEqual([
      "Jährlicher EV-Energiebedarf",
    ]);
    expect(view.derivedRows.some((row) => row.label === "Zu Hause geladen")).toBe(
      false,
    );
    expect(
      view.inputRows.some((row) => row.value.includes("nicht simuliert")),
    ).toBe(true);
  });

  it("labels a new all-day window and shows unmet driving energy", () => {
    const window = evWindowBounded(evClock(0, 0), evClock(24, 0));
    const evInput = commuterEvInput({
      annualKm: 15 * 365,
      typicalDailyKm: { WD: 15, SA: 15, SU: 15 },
      workplace: { enabled: false },
      homeWindow: { WD: window, SA: window, SU: window },
    });
    const year = resolveEvLoadComponentForYear({ evInput, year: 2018 });
    expect(year.meta.methodologySourceIds).toContain(
      EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID
    );
    year.meta.drivingUnservedKwh = 4.5;
    const ev = buildEvCalculationMeta(
      { 2018: year.meta },
      [2018],
      evInput
    );
    const view = deriveEvReportView(ev);
    const byLabel = Object.fromEntries(
      view.inputRows.map((row) => [row.label, row.value])
    );
    expect(byLabel["Ladefenster Montag–Freitag"]).toBe(
      "Ganztägig zu Hause angeschlossen. Angenommene Ladezeit: 11:00–16:00 Uhr"
    );
    const unmet = view.derivedRows.find(
      (row) => row.label === "Nicht gedeckter Fahrenergiebedarf"
    );
    expect(unmet?.valueKwh).toBe(4.5);
  });
});
