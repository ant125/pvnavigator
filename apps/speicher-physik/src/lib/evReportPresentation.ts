/**
 * Result/report presentation for SpeicherGrenze EV v1.
 * Reads typed EvCalculationMeta only. No EV physics, no form-state fallback.
 */

import { EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID } from "@ev-profile/loader";
import type {
  EvCalculationMeta,
  EvHomeWindow,
  EvProfileMeta,
} from "@/load/resolveEvLoadComponent";
import { EV_FORM_COPY } from "@/app/(speicher)/utils/evForm";
import { formatQuantityDe } from "./formatQuantityDe";

export type EvReportInputRow = {
  label: string;
  value: string;
};

export type EvReportDerivedRow = {
  label: string;
  valueKwh: number;
  note?: string;
};

export type EvReportView = {
  inputRows: EvReportInputRow[];
  derivedRows: EvReportDerivedRow[];
  workplaceRejectedKwh: number;
};

function formatDeNumber(value: number, fractionDigits = 0): string {
  return formatQuantityDe(value, fractionDigits);
}

function formatDeQuantity(value: number, unit: string, fractionDigits = 0): string {
  return `${formatDeNumber(value, fractionDigits)}\u00A0${unit}`;
}

export function formatEvKwh(value: number): string {
  return formatDeQuantity(Math.round(value), "kWh");
}

export function formatEvChargePowerKw(kw: number): string {
  const digits = Number.isInteger(kw) ? 0 : 1;
  return formatDeQuantity(kw, "kW", digits);
}

function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function isAllDayWindow(window: EvHomeWindow): boolean {
  return (
    window.kind === "bounded" &&
    window.start.hour === 0 &&
    window.start.minute === 0 &&
    window.end.hour === 24 &&
    window.end.minute === 0
  );
}

export function formatEvHomeWindow(window: EvHomeWindow): string {
  if (window.kind === "unavailable") return "Keine Heimladung an diesem Tag";
  if (isAllDayWindow(window)) {
    return "Ganztägig zu Hause angeschlossen";
  }
  const end =
    window.end.hour === 24 && window.end.minute === 0
      ? "24:00"
      : formatClock(window.end.hour, window.end.minute);
  return `${formatClock(window.start.hour, window.start.minute)}–${end}`;
}

function formatReportedHomeWindow(
  window: EvHomeWindow,
  usesAssumedChargeWindow: boolean
): string {
  const base = formatEvHomeWindow(window);
  if (usesAssumedChargeWindow && isAllDayWindow(window)) {
    return `${base}. ${EV_FORM_COPY.allDayAssumedCharge}`;
  }
  return base;
}

function yearIndependent<T>(
  ev: EvCalculationMeta,
  read: (meta: EvProfileMeta) => T,
  equal: (a: T, b: T) => boolean,
  name: string
): T {
  const first = ev.byYear[ev.years[0]];
  if (!first) {
    throw new Error(`ev report: missing metadata for year ${ev.years[0]}`);
  }
  const expected = read(first);
  for (const year of ev.years) {
    const meta = ev.byYear[year];
    if (!meta) {
      throw new Error(`ev report: missing metadata for year ${year}`);
    }
    if (!equal(read(meta), expected)) {
      throw new Error(`ev report: ${name} differs across weather years`);
    }
  }
  return expected;
}

function sameJson<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function deriveEvReportView(ev: EvCalculationMeta): EvReportView {
  const annualKm = yearIndependent(
    ev,
    (meta) => meta.annualKm,
    (a, b) => a === b,
    "annualKm"
  );
  const consumption = yearIndependent(
    ev,
    (meta) => meta.consumptionKwhPer100Km,
    (a, b) => a === b,
    "consumptionKwhPer100Km"
  );
  const capacity = yearIndependent(
    ev,
    (meta) => meta.usableBatteryCapacityKwh,
    (a, b) => a === b,
    "usableBatteryCapacityKwh"
  );
  const power = yearIndependent(
    ev,
    (meta) => meta.maxHomeChargePowerKw,
    (a, b) => a === b,
    "maxHomeChargePowerKw"
  );
  const usesAssumedChargeWindow = ev.methodologySourceIds.includes(
    EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID
  );
  const windows = yearIndependent(
    ev,
    (meta) => meta.windows,
    sameJson,
    "windows"
  );
  const workplace = yearIndependent(
    ev,
    (meta) => meta.workplace,
    sameJson,
    "workplace"
  );

  const inputRows: EvReportInputRow[] = [
    {
      label: "Jahresfahrleistung",
      value: formatDeQuantity(annualKm, "km / Jahr"),
    },
    {
      label: "Stromverbrauch",
      value: formatDeQuantity(
        consumption,
        "kWh / 100 km",
        Number.isInteger(consumption) ? 0 : 1
      ),
    },
    {
      label: "nutzbare Batteriekapazität",
      value: formatDeQuantity(
        capacity,
        "kWh",
        Number.isInteger(capacity) ? 0 : 1
      ),
    },
    {
      label: "typische Fahrstrecke Montag–Freitag",
      value: formatDeQuantity(ev.typicalDailyKm.WD, "km / Tag"),
    },
    {
      label: "typische Fahrstrecke Samstag",
      value: formatDeQuantity(ev.typicalDailyKm.SA, "km"),
    },
    {
      label: "typische Fahrstrecke Sonntag",
      value: formatDeQuantity(ev.typicalDailyKm.SU, "km"),
    },
    {
      label: "maximale Heimladeleistung",
      value: formatEvChargePowerKw(power),
    },
    ...(ev.phaseMode
      ? [
          {
            label: "Ladestrategie",
            value: "PV-Überschussladen mit Bedarfsabsicherung",
          },
          {
            label: "Lademodus der Wallbox",
            value:
              ev.phaseMode === "single"
                ? "Einphasig"
                : ev.phaseMode === "three"
                  ? "Dreiphasig"
                  : "Automatische Phasenumschaltung (1-/3-phasig)",
          },
        ]
      : []),
    {
      label: "Ladefenster Montag–Freitag",
      value: formatReportedHomeWindow(windows.WD, usesAssumedChargeWindow),
    },
    {
      label: "Ladefenster Samstag",
      value: formatReportedHomeWindow(windows.SA, usesAssumedChargeWindow),
    },
    {
      label: "Ladefenster Sonntag",
      value: formatReportedHomeWindow(windows.SU, usesAssumedChargeWindow),
    },
    {
      label: "Laden am Arbeitsplatz",
      value: workplace.enabled ? "Ja" : "Nein",
    },
  ];

  if (workplace.enabled) {
    inputRows.push(
      {
        label: "kWh / Monat",
        value: formatDeQuantity(
          workplace.kwhPerMonth,
          "kWh / Monat",
          Number.isInteger(workplace.kwhPerMonth) ? 0 : 1
        ),
      },
      {
        label: "Ladetage / Monat",
        value: formatDeQuantity(workplace.chargingDaysPerMonth, "Tage / Monat"),
      }
    );
  }

  let unservedKwh = 0;
  for (const year of ev.years) {
    unservedKwh += ev.byYear[year]?.drivingUnservedKwh ?? 0;
  }
  unservedKwh /= ev.years.length;

  const chargingFiguresMissing = ev.referenceStorageSimulated === false;
  const derivedRows: EvReportDerivedRow[] = [
    {
      label: "Jährlicher EV-Energiebedarf",
      valueKwh: ev.annualDrivingDemandKwh,
    },
  ];
  if (chargingFiguresMissing) {
    inputRows.push({
      label: "Ladungsaufteilung",
      value:
        "Für die empfohlene Anfangskapazität nicht simuliert. Diese Kapazität liegt außerhalb der untersuchten Speichergrößen.",
    });
  } else {
    derivedRows.push(
      {
        label: "Davon am Arbeitsplatz geladen",
        valueKwh: ev.averageWorkplaceAcceptedKwh,
      },
      {
        label: "Zu Hause geladen",
        valueKwh: ev.averageHomeChargedKwh,
      },
    );
  }
  if (
    !chargingFiguresMissing &&
    ev.phaseMode &&
    typeof ev.averageSurplusChargedKwh === "number" &&
    typeof ev.averageGridChargedKwh === "number"
  ) {
    const home = ev.averageHomeChargedKwh;
    const pvShare = home > 0 ? (ev.averageSurplusChargedKwh / home) * 100 : 0;
    const gridShare = home > 0 ? (ev.averageGridChargedKwh / home) * 100 : 0;
    const reference =
      typeof ev.referenceStorageKwh === "number"
        ? "Bezogen auf die empfohlene Heimspeicherkapazität."
        : "Bezogen auf die Berechnung ohne Heimspeicher.";
    inputRows.push(
      {
        label: "PV-Ladeanteil",
        value: `${formatDeNumber(Math.round(pvShare))}\u00A0%`,
      },
      {
        label: "Netzladeanteil",
        value: `${formatDeNumber(Math.round(gridShare))}\u00A0%`,
      }
    );
    derivedRows.push(
      {
        label: "PV-Ladung",
        valueKwh: ev.averageSurplusChargedKwh,
        note: reference,
      },
      {
        label: "Netzladung",
        valueKwh: ev.averageGridChargedKwh,
      }
    );
  }
  if (unservedKwh > 1e-6) {
    derivedRows.push({
      label: "Nicht gedeckter Fahrenergiebedarf",
      valueKwh: unservedKwh,
    });
  }

  return {
    inputRows,
    derivedRows,
    workplaceRejectedKwh: ev.averageWorkplaceRejectedKwh,
  };
}

export const EV_REPORT_COPY = {
  heading: "Ihre Angaben zum Elektroauto",
  derivedHeading: "Berechneter EV-Energiebedarf",
  basedOnInputs: "Die Berechnung basiert auf den oben angegebenen Eingabedaten.",
  sizeMayChange:
    "Ändern sich diese Eingabedaten, kann sich auch die empfohlene Speichergröße ändern.",
  workplaceRejected:
    "Ein Teil der angegebenen Arbeitsplatzladung konnte nicht aufgenommen werden, weil die Fahrzeugbatterie bereits voll war.",
  householdLoad: "Haushaltsverbrauch",
  heatPumpLoad: "Wärmepumpe",
  evHomeLoad: "EV-Heimladung",
  modelledLoadTotal: "Gesamte modellierte Last",
} as const;
