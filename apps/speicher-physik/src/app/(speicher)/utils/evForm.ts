/**
 * EV v1 form helpers: parsing, window encoding, and mapping into
 * EvCalculationInput. No EV scheduling or feasibility math.
 *
 * Home windows use the same value-object shape as @ev-profile/loader
 * (`bounded` / clock `{ hour, minute }`). The package is not imported here
 * so the calculate form stays client-safe.
 */

import type { EvCalculationInput } from "@/load/resolveEvLoadComponent";
import {
  EV_HOME_CHARGE_POWER_KW,
  type EvHomeChargePowerKw,
  type EvHomeWindowForm,
  type SpeicherInput,
} from "../types/speicher";

export const EV_FORM_COPY = {
  enableQuestion: "Elektroauto vorhanden?",
  yes: "Ja",
  no: "Nein",
  annualKmLabel: "Jahresfahrleistung",
  annualKmUnit: "km/Jahr",
  consumptionLabel: "Verbrauch",
  consumptionUnit: "kWh/100 km",
  capacityLabel: "Nutzbare Batterie",
  capacityUnit: "kWh",
  typicalHeading: "Typische Fahrstrecken",
  typicalIntro: "Die Tageswerte beschreiben die typische Verteilung Ihrer Fahrten.",
  typicalWdLabel: "Mo–Fr",
  typicalSaLabel: "Sa",
  typicalSuLabel: "So",
  typicalWdAria: "Typische Fahrstrecke Montag bis Freitag",
  typicalSaAria: "Typische Fahrstrecke Samstag",
  typicalSuAria: "Typische Fahrstrecke Sonntag",
  typicalKmUnit: "km",
  homeHeading: "Laden zu Hause",
  strategyLegend: "Ladestrategie",
  strategyStandard: "Standardladen",
  strategySurplus: "PV-Überschussladen mit Bedarfsabsicherung",
  phaseLegend: "Lademodus der Wallbox",
  phaseSingle: "Einphasig",
  phaseThree: "Dreiphasig",
  phaseAutomatic: "Automatische Phasenumschaltung (1-/3-phasig)",
  homePowerLabel: "Max. Ladeleistung",
  homePowerPlaceholder: "Auswählen",
  homePowerTypicalNote: "typische Wallbox",
  homeWindowLabel: "Zu Hause angeschlossen",
  homeWindowHelp:
    "Zeitraum, in dem die Heimladung bei Bedarf beginnen darf.",
  homeWindowOvernightHelp: "Über Mitternacht möglich.",
  homeWindowTagLabel: "Tag",
  fromLabel: "Von",
  toLabel: "Bis",
  scheduleLegend: "Angabe der Anschlusszeiten",
  awayEntryLabel: "Wann ist das Auto unterwegs?",
  awayAssumption:
    "In der übrigen Zeit ist das Auto zu Hause angeschlossen.",
  departureLabel: "Abfahrt",
  returnLabel: "Rückkehr",
  boundedOption: "Zeitraum",
  awayBoundedOption: "Abfahrt und Rückkehr",
  allDayOption: "Ganztägig zu Hause angeschlossen",
  allDayAssumedCharge: "Angenommene Ladezeit: 11:00–16:00 Uhr",
  noneDayOption: "Keine Heimladung an diesem Tag",
  offGridMinuteHint: "Bitte 00, 15, 30 oder 45 wählen.",
  weekdayRow: "Mo–Fr",
  saturdayRow: "Sa",
  sundayRow: "So",
  weekdayAria: "Montag–Freitag",
  saturdayAria: "Samstag",
  sundayAria: "Sonntag",
  workplaceHeading: "Laden am Arbeitsplatz",
  workplaceQuestion:
    "Können Sie Ihr Elektroauto regelmäßig am Arbeitsplatz laden?",
  workplaceEnergyLabel: "Monatliche Ladung",
  workplaceEnergyUnit: "kWh/Monat",
  workplaceEnergyHelp: "Monatlich am Arbeitsplatz geladene Energie.",
  workplaceDaysLabel: "Ladetage",
  workplaceDaysUnit: "Tage/Monat",
  workplaceDaysHelp: "Anzahl der Ladetage pro Monat.",
} as const;

export const EV_FIELD_MESSAGES = {
  evAnnualKm: "Bitte geben Sie Ihre jährliche Fahrleistung an.",
  evConsumptionKwhPer100Km:
    "Bitte geben Sie den Stromverbrauch Ihres Elektroautos an.",
  evUsableBatteryCapacityKwh:
    "Bitte geben Sie die nutzbare Batteriekapazität an.",
  evTypicalDailyKmWd:
    "Bitte geben Sie die typische Fahrstrecke für Montag bis Freitag an.",
  evTypicalDailyKmSa:
    "Bitte geben Sie die typische Fahrstrecke für Samstag an.",
  evTypicalDailyKmSu:
    "Bitte geben Sie die typische Fahrstrecke für Sonntag an.",
  evMaxHomeChargePowerKw:
    "Bitte wählen Sie die maximale Ladeleistung zu Hause.",
  evPhaseMode: "Bitte wählen Sie den Lademodus der Wallbox.",
  evChargePowerMode:
    "Diese Ladeleistung ist für den gewählten Lademodus nicht verfügbar.",
  evHomeWindowWd:
    "Bitte geben Sie ein gültiges Ladefenster für Montag bis Freitag an.",
  evHomeWindowSa: "Bitte geben Sie ein gültiges Ladefenster für Samstag an.",
  evHomeWindowSu: "Bitte geben Sie ein gültiges Ladefenster für Sonntag an.",
  evWorkplaceEnabled:
    "Bitte wählen Sie, ob Sie regelmäßig am Arbeitsplatz laden können.",
  evWorkplaceKwhPerMonth:
    "Bitte geben Sie die monatliche Arbeitsplatzladung an.",
  evWorkplaceChargingDaysPerMonth:
    "Bitte geben Sie die Anzahl der Ladetage pro Monat am Arbeitsplatz an.",
} as const;

export const EV_INFEASIBLE_MESSAGE =
  "Mit den angegebenen Fahrstrecken, Ladezeiten, der Ladeleistung und der verfügbaren Fahrzeugbatterie kann der benötigte Energiebedarf nicht vollständig abgedeckt werden. Bitte prüfen Sie Ihre Angaben.";

export function evChargePowerOptionsForStrategy(
  strategy: SpeicherInput["evChargingStrategy"],
  phaseMode: SpeicherInput["evPhaseMode"] | null
): typeof EV_HOME_CHARGE_POWER_OPTIONS {
  if (strategy !== "pv-surplus") return EV_HOME_CHARGE_POWER_OPTIONS;
  if (phaseMode === "single") {
    return EV_HOME_CHARGE_POWER_OPTIONS.filter(
      (option) => option.kw === 2.3 || option.kw === 3.7
    );
  }
  if (phaseMode === "three" || phaseMode === "automatic") {
    return EV_HOME_CHARGE_POWER_OPTIONS.filter(
      (option) => option.kw === 11 || option.kw === 22
    );
  }
  return EV_HOME_CHARGE_POWER_OPTIONS;
}

export function evChargePowerMatchesPhaseMode(
  strategy: SpeicherInput["evChargingStrategy"],
  phaseMode: SpeicherInput["evPhaseMode"],
  powerKw: number | undefined
): boolean {
  if (strategy !== "pv-surplus") return true;
  return evChargePowerOptionsForStrategy(strategy, phaseMode).some(
    (option) => option.kw === powerKw
  );
}

export const EV_HOME_CHARGE_POWER_OPTIONS: ReadonlyArray<{
  kw: EvHomeChargePowerKw;
  label: string;
  note?: string;
}> = [
  { kw: 2.3, label: "2,3 kW" },
  { kw: 3.7, label: "3,7 kW" },
  { kw: 7.4, label: "7,4 kW" },
  { kw: 11, label: "11 kW", note: EV_FORM_COPY.homePowerTypicalNote },
  { kw: 22, label: "22 kW" },
];

export type EvClockValue = { hour: number; minute: number };

export type EvHomeWindowValue =
  | { kind: "unavailable" }
  | { kind: "bounded"; start: EvClockValue; end: EvClockValue };

const EMPTY_WINDOW: EvHomeWindowForm = {
  start: "",
  end: "",
};

/** Clears every EV field. Used when the user switches to Nein. */
export const DISABLED_EV_FORM_FIELDS: Partial<SpeicherInput> = {
  evEnabled: false,
  evAnnualKm: undefined,
  evConsumptionKwhPer100Km: undefined,
  evUsableBatteryCapacityKwh: undefined,
  evTypicalDailyKmWd: undefined,
  evTypicalDailyKmSa: undefined,
  evTypicalDailyKmSu: undefined,
  evMaxHomeChargePowerKw: undefined,
  evHomeWindowWd: undefined,
  evHomeWindowSa: undefined,
  evHomeWindowSu: undefined,
  evHomeScheduleEntry: undefined,
  evChargingStrategy: undefined,
  evPhaseMode: undefined,
  evWorkplaceEnabled: undefined,
  evWorkplaceKwhPerMonth: undefined,
  evWorkplaceChargingDaysPerMonth: undefined,
};

export function isEvHomeChargePowerKw(
  value: number | undefined
): value is EvHomeChargePowerKw {
  return (
    typeof value === "number" &&
    (EV_HOME_CHARGE_POWER_KW as readonly number[]).includes(value)
  );
}

/**
 * Parse a numeric form field. Digits only; German decimal comma allowed.
 * Units must not be typed.
 */
export function parseEvDecimalInput(raw: string): number | undefined {
  const s = raw.trim().replace(/ /g, "");
  if (s === "") return undefined;

  const commaCount = (s.match(/,/g) ?? []).length;
  const dotCount = (s.match(/\./g) ?? []).length;
  if (commaCount > 1 || dotCount > 1) return Number.NaN;
  if (commaCount >= 1 && dotCount >= 1) return Number.NaN;

  const normalized = commaCount === 1 ? s.replace(",", ".") : s;
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return Number.NaN;

  const n = Number.parseFloat(normalized);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** Digits-only integer (annual km, typical km, workplace days). */
export function parseEvIntegerInput(raw: string): number | undefined {
  const s = raw.trim();
  if (s === "") return undefined;
  if (!/^\d+$/.test(s)) return Number.NaN;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : Number.NaN;
}

export function isPresentFiniteNumber(
  value: number | undefined
): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isPresentNonNegativeNumber(
  value: number | undefined
): value is number {
  return isPresentFiniteNumber(value) && value >= 0;
}

export const EV_QUARTER_MINUTES = [0, 15, 30, 45] as const;

export function parseEvClockTime(raw: string): EvClockValue | null {
  const s = raw.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    (minute !== 0 && minute !== 15 && minute !== 30 && minute !== 45)
  ) {
    return null;
  }
  return { hour, minute };
}

/**
 * Read whatever `HH:MM` is currently stored, including minutes off the
 * 15-minute grid. Does not snap. Partial `HH:` / `:MM` stay partial so a
 * dropdown can show 14:19 until the user picks a quarter hour.
 */
export function readEvTimeParts(
  raw: string
): { hour: number | null; minute: number | null } | null {
  const s = raw.trim();
  if (!s) return null;
  const full = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (full) {
    const hour = Number.parseInt(full[1], 10);
    const minute = Number.parseInt(full[2], 10);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { hour, minute };
    }
    return null;
  }
  const hourOnly = /^(\d{1,2}):$/.exec(s);
  if (hourOnly) {
    const hour = Number.parseInt(hourOnly[1], 10);
    if (hour >= 0 && hour <= 23) return { hour, minute: null };
  }
  const minuteOnly = /^:(\d{2})$/.exec(s);
  if (minuteOnly) {
    const minute = Number.parseInt(minuteOnly[1], 10);
    if (minute >= 0 && minute <= 59) return { hour: null, minute };
  }
  return null;
}

export function formatEvClock(time: EvClockValue): string {
  return `${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}`;
}

export function homeWindowAvailability(
  window: EvHomeWindowForm | undefined
): "bounded" | "allDay" | "none" {
  if (window?.availability === "allDay" || window?.availability === "none") {
    return window.availability;
  }
  return "bounded";
}

export function scheduleEntryOf(
  input: Partial<SpeicherInput>
): "connected" | "away" {
  return input.evHomeScheduleEntry === "away" ? "away" : "connected";
}

function clockMinutes(time: EvClockValue): number {
  return time.hour * 60 + time.minute;
}

/**
 * Away [departure, return) leaves the car connected on the complement.
 * Swapping the clocks is that complement in the existing window encoding:
 * departure before return becomes an overnight connection window.
 */
export function homeClocksForEntry(
  entry: "connected" | "away",
  start: EvClockValue,
  end: EvClockValue
): { start: EvClockValue; end: EvClockValue } {
  if (entry === "away") return { start: end, end: start };
  return { start, end };
}

/** Human intervals of a bounded connection window. End is exclusive. */
export function formatHeimladenMoeglich(
  start: EvClockValue,
  end: EvClockValue
): string {
  const startMin = clockMinutes(start);
  const endMin = clockMinutes(end);
  if (endMin > startMin) {
    return `Heimladen möglich: ${formatEvClock(start)}–${formatEvClock(end)}`;
  }
  const parts: string[] = [];
  if (endMin > 0) parts.push(`00:00–${formatEvClock(end)}`);
  if (startMin < 24 * 60) parts.push(`${formatEvClock(start)}–24:00`);
  return `Heimladen möglich: ${parts.join(" und ")}`;
}

/**
 * Weekday availability as the two periods inside each weekday.
 * Hours are the connection clocks, including the complement of Abfahrt/Rückkehr.
 * Weekend days keep their own windows. This note does not say Folgetag.
 */
export function weekdayOwnPeriodsNote(
  start: EvClockValue,
  end: EvClockValue
): string | null {
  if (clockMinutes(end) >= clockMinutes(start)) return null;
  if (end.hour === 0 && end.minute === 0) return null;
  return `Mo–Fr jeweils 00:00–${formatEvClock(end)} und ${formatEvClock(start)}–24:00. Samstag und Sonntag haben eigene Ladezeiten.`;
}

export type EvWindowDay = "WD" | "SA" | "SU";

/**
 * Overnight end is the next calendar morning only while the next day
 * still uses this day type. Mo–Do therefore run until the end time on
 * Di–Fr. Friday, Saturday and Sunday stop at 24:00; the next morning
 * belongs to the next day type's own window. End 00:00 adds no morning
 * slots, so it is not a Folgetag.
 */
export function overnightEndNote(
  day: EvWindowDay,
  start: EvClockValue,
  end: EvClockValue
): string | null {
  if (end.hour === 0 && end.minute === 0) return null;
  if (clockMinutes(end) >= clockMinutes(start)) return null;
  const endText = formatEvClock(end);
  if (day === "WD") {
    return `Bis ${endText} am Folgetag (Di–Fr). Freitag endet um 24:00; Samstagmorgen folgt dem Samstagsfenster.`;
  }
  if (day === "SA") {
    return `${endText} gilt am Samstagmorgen. Samstagabend endet um 24:00; Sonntagmorgen folgt dem Sonntagsfenster.`;
  }
  return `${endText} gilt am Sonntagmorgen. Sonntagabend endet um 24:00; Montagmorgen folgt dem Fenster Mo–Fr.`;
}

export function clocksEqual(a: EvClockValue, b: EvClockValue): boolean {
  return a.hour === b.hour && a.minute === b.minute;
}

export function emptyHomeWindow(): EvHomeWindowForm {
  return { ...EMPTY_WINDOW };
}

export function mergeHomeWindow(
  current: EvHomeWindowForm | undefined,
  patch: Partial<EvHomeWindowForm>
): EvHomeWindowForm {
  return {
    ...(current ?? emptyHomeWindow()),
    ...patch,
  };
}

export type EvHomeWindowValidation = "ok" | "missing" | "invalid";

export function validateHomeWindowForm(
  window: EvHomeWindowForm | undefined
): EvHomeWindowValidation {
  if (window == null) return "missing";
  const availability = homeWindowAvailability(window);
  if (availability === "allDay" || availability === "none") return "ok";
  if (!window.start.trim() || !window.end.trim()) return "missing";
  const start = parseEvClockTime(window.start);
  const end = parseEvClockTime(window.end);
  if (!start || !end) return "invalid";
  if (clocksEqual(start, end)) return "invalid";
  return "ok";
}

function evClock(hour: number, minute: number): EvClockValue {
  return { hour, minute };
}

function evWindowBounded(
  start: EvClockValue,
  end: EvClockValue
): EvHomeWindowValue {
  return { kind: "bounded", start, end };
}

export function mapHomeWindowForm(
  window: EvHomeWindowForm | undefined,
  entry: "connected" | "away" = "connected"
): EvHomeWindowValue {
  const availability = homeWindowAvailability(window);
  if (availability === "none") return { kind: "unavailable" };
  if (availability === "allDay") {
    return evWindowBounded(evClock(0, 0), evClock(24, 0));
  }
  const start = parseEvClockTime(window?.start ?? "");
  const end = parseEvClockTime(window?.end ?? "");
  if (!start || !end) {
    throw new Error("ev: home window times are missing or invalid");
  }
  if (clocksEqual(start, end)) {
    throw new Error("ev: home window start and end must differ");
  }
  const home = homeClocksForEntry(entry, start, end);
  return evWindowBounded(
    evClock(home.start.hour, home.start.minute),
    evClock(home.end.hour, home.end.minute)
  );
}

/**
 * Map form state to the calculation EV input.
 * Disabled / legacy → `{ enabled: false }`. Does not invent defaults.
 */
export function mapEvFormToCalculationInput(
  input: Partial<SpeicherInput>
): EvCalculationInput {
  if (input.evEnabled !== true) {
    return { enabled: false };
  }

  const annualKm = input.evAnnualKm;
  const consumptionKwhPer100Km = input.evConsumptionKwhPer100Km;
  const usableBatteryCapacityKwh = input.evUsableBatteryCapacityKwh;
  const typicalWd = input.evTypicalDailyKmWd;
  const typicalSa = input.evTypicalDailyKmSa;
  const typicalSu = input.evTypicalDailyKmSu;
  const maxHomeChargePowerKw = input.evMaxHomeChargePowerKw;

  if (
    input.evChargingStrategy === "pv-surplus" &&
    (input.evPhaseMode !== "single" &&
      input.evPhaseMode !== "three" &&
      input.evPhaseMode !== "automatic")
  ) {
    throw new Error("ev: PV-Überschussladen requires a wallbox phase mode");
  }
  if (
    input.evChargingStrategy === "pv-surplus" &&
    !evChargePowerMatchesPhaseMode(
      input.evChargingStrategy,
      input.evPhaseMode,
      maxHomeChargePowerKw
    )
  ) {
    throw new Error("ev: Ladeleistung is not available for the wallbox mode");
  }

  if (
    !isPresentFiniteNumber(annualKm) ||
    !isPresentFiniteNumber(consumptionKwhPer100Km) ||
    !isPresentFiniteNumber(usableBatteryCapacityKwh) ||
    !isPresentFiniteNumber(typicalWd) ||
    !isPresentFiniteNumber(typicalSa) ||
    !isPresentFiniteNumber(typicalSu) ||
    !isEvHomeChargePowerKw(maxHomeChargePowerKw)
  ) {
    throw new Error("ev: enabled form is missing required fields");
  }

  if (
    validateHomeWindowForm(input.evHomeWindowWd) !== "ok" ||
    validateHomeWindowForm(input.evHomeWindowSa) !== "ok" ||
    validateHomeWindowForm(input.evHomeWindowSu) !== "ok"
  ) {
    throw new Error("ev: enabled form has an invalid home window");
  }

  const workplace =
    input.evWorkplaceEnabled === true
      ? mapEnabledWorkplace(input)
      : { enabled: false as const };

  const entry = scheduleEntryOf(input);

  return {
    enabled: true,
    annualKm,
    consumptionKwhPer100Km,
    usableBatteryCapacityKwh,
    typicalDailyKm: {
      WD: typicalWd,
      SA: typicalSa,
      SU: typicalSu,
    },
    maxHomeChargePowerKw,
    homeWindow: {
      WD: mapHomeWindowForm(input.evHomeWindowWd, entry),
      SA: mapHomeWindowForm(input.evHomeWindowSa),
      SU: mapHomeWindowForm(input.evHomeWindowSu),
    },
    workplace,
    ...(input.evChargingStrategy === "pv-surplus"
      ? {
          chargingStrategy: "pv-surplus" as const,
          phaseMode: input.evPhaseMode,
          reserveKwh: 0,
        }
      : {}),
  };
}

function mapEnabledWorkplace(
  input: Partial<SpeicherInput>
): Extract<EvCalculationInput, { enabled: true }>["workplace"] {
  const kwhPerMonth = input.evWorkplaceKwhPerMonth;
  const chargingDaysPerMonth = input.evWorkplaceChargingDaysPerMonth;
  if (
    !isPresentFiniteNumber(kwhPerMonth) ||
    !isPresentFiniteNumber(chargingDaysPerMonth) ||
    !Number.isInteger(chargingDaysPerMonth)
  ) {
    throw new Error("ev: workplace fields are missing");
  }
  return {
    enabled: true,
    kwhPerMonth,
    chargingDaysPerMonth,
  };
}
