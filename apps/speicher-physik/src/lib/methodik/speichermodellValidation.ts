/**
 * Numerical-validation and sensitivity data of
 * `/methodik/physikalisches-speichermodell` (Abschnitte 13 und 14).
 *
 * These are results of the owner's own numerical investigations (internal
 * studies V1 to V3), not production constants and not published literature.
 * Every value was checked against the original research results; the
 * trace (file, scenario, unit, rounding) is recorded in
 * `docs/internal/speichermodell-numerical-evidence.md`. The evidence ids below
 * (`E-…`) are the claim ids of that manifest; `speichermodellValidation.test.ts`
 * checks that each id exists there.
 *
 * Nothing here is simulated at build time. The figures show exactly these
 * numbers; no value is interpolated or invented.
 */

export type StudyId = "V1" | "V2" | "V3";

export type NumericalStudy = {
  id: StudyId;
  /** Anchor of the entry in section 16 (`studie-v1`). */
  anchor: string;
  title: string;
  /** "Datum" or "Zeitraum", as given by the owner. */
  periodLabel: "Datum" | "Zeitraum";
  period: string;
  /** Battery model version(s) the study investigated. */
  modelLabel: "Batteriemodell" | "Modellversionen";
  models: string;
  content: string;
};

/** Internal study identifiers; not external scientific source numbers. */
export const NUMERICAL_STUDIES: readonly NumericalStudy[] = [
  {
    id: "V1",
    anchor: "studie-v1",
    title: "Numerische Grunduntersuchung und Sensitivitätsanalyse",
    periodLabel: "Datum",
    period: "26. Dezember 2026",
    modelLabel: "Batteriemodell",
    models: "1.2.0",
    content:
      "Energiebilanz, Referenzszenarien, 96 zusätzliche Systemkonfigurationen, Parameteruntersuchungen, Jahresrandbedingungen und ursprüngliche Reservebehandlung.",
  },
  {
    id: "V2",
    anchor: "studie-v2",
    title: "Reserve-additive Dimensionierung und Reservenerhaltung",
    periodLabel: "Zeitraum",
    period: "Dezember 2026",
    modelLabel: "Modellversionen",
    models: "1.2.0 und 1.3.0",
    content:
      "Vergleich der ursprünglichen und reserve-additiven Dimensionierung, Prüfung der automatischen Reservenerhaltung und unabhängige numerische Vergleichsrechnungen.",
  },
  {
    id: "V3",
    anchor: "studie-v3",
    title: "Korrektur und abschließende Prüfung der Ladebegrenzung",
    periodLabel: "Zeitraum",
    period: "Dezember 2026",
    modelLabel: "Batteriemodell",
    models: "1.3.1",
    content:
      "450 Jahresläufe, Vergleich mit separater Referenzimplementierung, Überprüfung der energetischen Bilanz und der technischen Dimensionierung.",
  },
] as const;

export function studyAnchor(id: StudyId): string {
  const study = NUMERICAL_STUDIES.find((s) => s.id === id);
  if (!study) throw new Error(`speichermodellValidation: unknown study ${id}`);
  return study.anchor;
}

// ——— Inline study references ([V1] … [V3]) ———

/**
 * Stable ids of the inline study references. Each place has one backlink in
 * section 16 (reading order is checked in the article test). The prefix
 * `studyref-` keeps them apart from the numbered literature cites (`cite-…`).
 */
export const STUDY_REF_IDS = {
  scopeIntro: "v-umfang",
  scenarios: "v-referenzszenarien",
  scenarioEv: "v-referenzszenarien-ev",
  balanceError: "v-bilanzfehler",
  versionTable: "v-modellversionen",
  grid96: "v-96-konfigurationen",
  grid96Result: "v-96-ergebnis",
  reserve242: "v-242-pruefungen",
  reserve242Result: "v-242-ergebnis",
  reserve420: "v-420-kombinationen",
  reserve420Deviation: "v-420-abweichung",
  charge450: "v-450-jahreslaeufe",
  charge450Deviation: "v-450-abweichung",
  charge450Balance: "v-450-bilanzfehler",
  figure11: "v-abbildung-11",
  stabilityIntro: "v-stabilitaet",
  stabilityNoChange: "v-stabilitaet-unveraendert",
  stabilityTable: "v-stabilitaet-tabelle",
  stabilityCycles: "v-stabilitaet-zyklen",
  sensIntro: "v-sensitivitaet",
  cStar: "v-c-stern",
  efficiencyTable: "v-wirkungsgrade-tabelle",
  efficiency: "v-wirkungsgrade",
  efficiencyScenarioE: "v-wirkungsgrade-szenario-e",
  power: "v-leistung",
  powerOutlier: "v-leistung-ausnahme",
  auxTable: "v-hilfsenergie-tabelle",
  aux: "v-hilfsenergie",
  figure12: "v-abbildung-12",
  selfDischarge: "v-selbstentladung",
  selfDischargeLoss: "v-selbstentladung-verluste",
  topology: "v-topologie",
  boundary: "v-jahresrandbedingung",
  boundaryEnergy: "v-jahresrandbedingung-energie",
  summaryTable: "v-zusammenfassung",
  figure13: "v-abbildung-13",
  reserveOld: "v-reserve-ursprung",
  reserveAdditive: "v-reserve-additiv",
  figure14: "v-abbildung-14",
  weather: "v-wetterjahre",
  weatherBelow: "v-wetterjahre-schwelle",
  figure15: "v-abbildung-15",
} as const;

export type StudyRefId = (typeof STUDY_REF_IDS)[keyof typeof STUDY_REF_IDS];

export type StudyRefSite = {
  refId: StudyRefId;
  studies: readonly StudyId[];
  /** Label of the backlink in section 16 ("13 Datengrundlage …"). */
  label: string;
  /** Claim ids of the evidence manifest this reference supports. */
  evidence: readonly string[];
};

const R = STUDY_REF_IDS;

/**
 * Every place with a study reference, in reading order. The order is the
 * order of the backlinks in section 16 and is checked against the page.
 */
export const STUDY_REF_SITES: readonly StudyRefSite[] = [
  { refId: R.scopeIntro, studies: ["V1", "V2", "V3"], label: "13 Zielsetzung der numerischen Untersuchungen", evidence: ["E-13-01"] },
  { refId: R.scenarios, studies: ["V1"], label: "13 Referenzszenarien (Tabelle)", evidence: ["E-13-02"] },
  { refId: R.scenarioEv, studies: ["V1"], label: "13 Referenzszenarien (Wärmepumpe und Elektrofahrzeug)", evidence: ["E-13-03"] },
  { refId: R.balanceError, studies: ["V1", "V2", "V3"], label: "13 Prüfung der energetischen Konsistenz", evidence: ["E-13-04"] },
  { refId: R.versionTable, studies: ["V1", "V2", "V3"], label: "13 Entwicklung und Prüfung der Modellversionen", evidence: ["E-13-05"] },
  { refId: R.grid96, studies: ["V1"], label: "13 Überprüfung der ursprünglichen Modellstruktur (96 Konfigurationen)", evidence: ["E-13-06", "E-13-07"] },
  { refId: R.grid96Result, studies: ["V1"], label: "13 Überprüfung der ursprünglichen Modellstruktur (Ergebnis)", evidence: ["E-13-06"] },
  { refId: R.reserve242, studies: ["V2"], label: "13 Überprüfung der automatischen Reservenerhaltung (242 Einzelprüfungen)", evidence: ["E-13-08"] },
  { refId: R.reserve242Result, studies: ["V2"], label: "13 Überprüfung der automatischen Reservenerhaltung (Ergebnis der Einzelprüfungen)", evidence: ["E-13-08"] },
  { refId: R.reserve420, studies: ["V2"], label: "13 Überprüfung der automatischen Reservenerhaltung (420 Kombinationen)", evidence: ["E-13-09"] },
  { refId: R.reserve420Deviation, studies: ["V2"], label: "13 Überprüfung der automatischen Reservenerhaltung (Abweichung)", evidence: ["E-13-10"] },
  { refId: R.charge450, studies: ["V3"], label: "13 Überprüfung der korrigierten Ladebegrenzung (450 Jahresläufe)", evidence: ["E-13-11"] },
  { refId: R.charge450Deviation, studies: ["V3"], label: "13 Überprüfung der korrigierten Ladebegrenzung (Abweichung je Intervall)", evidence: ["E-13-12"] },
  { refId: R.charge450Balance, studies: ["V3"], label: "13 Überprüfung der korrigierten Ladebegrenzung (jährlicher Bilanzfehler)", evidence: ["E-13-13"] },
  { refId: R.figure11, studies: ["V1", "V2", "V3"], label: "13 Abbildung 11", evidence: ["E-13-06", "E-13-08", "E-13-09", "E-13-11", "E-13-14"] },
  { refId: R.stabilityIntro, studies: ["V3"], label: "13 Stabilität der technischen Dimensionierung (20 Konfigurationen)", evidence: ["E-13-14"] },
  { refId: R.stabilityNoChange, studies: ["V3"], label: "13 Stabilität der technischen Dimensionierung (unveränderte Ergebnisse)", evidence: ["E-13-15"] },
  { refId: R.stabilityTable, studies: ["V3"], label: "13 Stabilität der technischen Dimensionierung (Tabelle)", evidence: ["E-13-16"] },
  { refId: R.stabilityCycles, studies: ["V3"], label: "13 Stabilität der technischen Dimensionierung (Zyklenzahl)", evidence: ["E-13-17"] },
  { refId: R.sensIntro, studies: ["V1"], label: "14 Zielsetzung", evidence: ["E-14-01"] },
  { refId: R.cStar, studies: ["V1"], label: "14 Bewertungsgrößen", evidence: ["E-14-02"] },
  { refId: R.efficiencyTable, studies: ["V1"], label: "14 Einfluss der Wirkungsgrade (Tabelle)", evidence: ["E-14-03"] },
  { refId: R.efficiency, studies: ["V1"], label: "14 Einfluss der Wirkungsgrade (Änderung ΔC*)", evidence: ["E-14-03"] },
  { refId: R.efficiencyScenarioE, studies: ["V1"], label: "14 Einfluss der Wirkungsgrade (Szenario E)", evidence: ["E-14-04"] },
  { refId: R.power, studies: ["V1"], label: "14 Einfluss der Lade- und Entladeleistung", evidence: ["E-14-05"] },
  { refId: R.powerOutlier, studies: ["V1"], label: "14 Einfluss der Lade- und Entladeleistung (Szenario D)", evidence: ["E-14-06"] },
  { refId: R.auxTable, studies: ["V1"], label: "14 Einfluss des Hilfsenergiebedarfs (Tabelle)", evidence: ["E-14-07"] },
  { refId: R.aux, studies: ["V1"], label: "14 Einfluss des Hilfsenergiebedarfs (Änderung ΔC*)", evidence: ["E-14-07"] },
  { refId: R.figure12, studies: ["V1"], label: "14 Abbildung 12", evidence: ["E-14-07"] },
  { refId: R.selfDischarge, studies: ["V1"], label: "14 Einfluss der Selbstentladung", evidence: ["E-14-08"] },
  { refId: R.selfDischargeLoss, studies: ["V1"], label: "14 Einfluss der Selbstentladung (jährliche Verluste)", evidence: ["E-14-08"] },
  { refId: R.topology, studies: ["V1"], label: "14 Einfluss der energetischen Systemtopologie", evidence: ["E-14-09"] },
  { refId: R.boundary, studies: ["V1"], label: "14 Einfluss der Jahresrandbedingungen", evidence: ["E-14-10"] },
  { refId: R.boundaryEnergy, studies: ["V1"], label: "14 Einfluss der Jahresrandbedingungen (Eigenverbrauch)", evidence: ["E-14-10"] },
  { refId: R.summaryTable, studies: ["V1"], label: "14 Zusammenfassung der Parameteruntersuchungen", evidence: ["E-14-11"] },
  { refId: R.figure13, studies: ["V1"], label: "14 Abbildung 13", evidence: ["E-14-11"] },
  { refId: R.reserveOld, studies: ["V1", "V2"], label: "14 Notstromreserve als eigenständiger Kapazitätsbedarf (ursprüngliches Kriterium)", evidence: ["E-14-12"] },
  { refId: R.reserveAdditive, studies: ["V2"], label: "14 Notstromreserve als eigenständiger Kapazitätsbedarf (reserve-additive Dimensionierung)", evidence: ["E-14-13"] },
  { refId: R.figure14, studies: ["V1", "V2"], label: "14 Abbildung 14", evidence: ["E-14-12", "E-14-13"] },
  { refId: R.weather, studies: ["V1"], label: "14 Bedeutung historischer Wettervariabilität", evidence: ["E-14-14"] },
  { refId: R.weatherBelow, studies: ["V1"], label: "14 Bedeutung historischer Wettervariabilität (Wetterjahre unter dem Schwellenwert)", evidence: ["E-14-14"] },
  { refId: R.figure15, studies: ["V1"], label: "14 Abbildung 15", evidence: ["E-14-14"] },
] as const;

export function studyRefSite(refId: StudyRefId): StudyRefSite {
  const site = STUDY_REF_SITES.find((s) => s.refId === refId);
  if (!site) throw new Error(`speichermodellValidation: unknown study reference ${refId}`);
  return site;
}

// ——— Referenzszenarien (Abschnitt 13) ———

export type ReferenceScenario = {
  id: "A" | "B" | "C" | "D" | "E";
  pvKwp: number;
  orientation: string;
  householdKwhPerYear: number;
  loads: string;
};

export const REFERENCE_SCENARIOS: readonly ReferenceScenario[] = [
  { id: "A", pvKwp: 5, orientation: "Süd", householdKwhPerYear: 3000, loads: "Keine" },
  { id: "B", pvKwp: 10, orientation: "Süd", householdKwhPerYear: 4500, loads: "Keine" },
  { id: "C", pvKwp: 10, orientation: "Süd", householdKwhPerYear: 4500, loads: "Wärmepumpe" },
  { id: "D", pvKwp: 10, orientation: "Süd", householdKwhPerYear: 4500, loads: "Elektroauto, Standardladen" },
  {
    id: "E",
    pvKwp: 12,
    orientation: "Ost/West",
    householdKwhPerYear: 4500,
    loads: "Wärmepumpe und Elektroauto, PV-Überschussladen mit Bedarfsabsicherung",
  },
] as const;

// ——— Abbildung 11: Umfang der numerischen Untersuchungen ———

export type ValidationScopeCard = {
  /** Count as published; the counts are never added. */
  count: number;
  label: string;
  /** Battery model(s) or model comparison. */
  model: string;
  study: StudyId;
  evidence: string;
};

export const VALIDATION_SCOPE_CARDS: readonly ValidationScopeCard[] = [
  { count: 96, label: "zusätzliche Systemkonfigurationen", model: "Modell 1.2.0", study: "V1", evidence: "E-13-06" },
  { count: 242, label: "unabhängige Einzelprüfungen", model: "Modell 1.3.0", study: "V2", evidence: "E-13-08" },
  { count: 420, label: "Kapazitäts-Wetterjahr-Kombinationen eines Referenzfalls", model: "Modell 1.3.0", study: "V2", evidence: "E-13-09" },
  { count: 450, label: "Jahresläufe zur korrigierten Ladebegrenzung", model: "Modell 1.3.1", study: "V3", evidence: "E-13-11" },
  { count: 20, label: "Vergleichskonfigurationen der technischen Dimensionierung", model: "Vergleich 1.3.0 / 1.3.1", study: "V3", evidence: "E-13-14" },
] as const;

// ——— Matrix of the 450 annual runs (Abschnitt 13) ———

export const CHARGE_BOUNDARY_MATRIX = {
  systems: 5,
  weatherYears: 15,
  capacitiesKwh: [5, 10, 15],
  reservesKwh: [0, 2],
} as const;

/** N = 5 · 15 · 3 · 2 */
export function chargeBoundaryRunCount(): number {
  const m = CHARGE_BOUNDARY_MATRIX;
  return m.systems * m.weatherYears * m.capacitiesKwh.length * m.reservesKwh.length;
}

// ——— Stabilität der technischen Dimensionierung (Abschnitt 13) ———

export const STABILITY_RESERVES_KWH = [0, 1.5, 2, 3] as const;

export type DimensioningRow = {
  scenario: ReferenceScenario["id"];
  technicalLimitKwh: number;
  /** Initial capacity for reserve 0, 1.5, 2 and 3 kWh (same order as `STABILITY_RESERVES_KWH`). */
  initialCapacityKwh: readonly [number, number, number, number];
};

export const DIMENSIONING_STABILITY: readonly DimensioningRow[] = [
  { scenario: "A", technicalLimitKwh: 4, initialCapacityKwh: [5, 7, 8, 9] },
  { scenario: "B", technicalLimitKwh: 7, initialCapacityKwh: [9, 11, 12, 13] },
  { scenario: "C", technicalLimitKwh: 9, initialCapacityKwh: [12, 14, 14, 15] },
  { scenario: "D", technicalLimitKwh: 10, initialCapacityKwh: [13, 15, 15, 17] },
  { scenario: "E", technicalLimitKwh: 8, initialCapacityKwh: [10, 12, 13, 14] },
] as const;

/** 5 scenarios · 4 reserve specifications */
export function stabilityConfigurationCount(): number {
  return DIMENSIONING_STABILITY.length * STABILITY_RESERVES_KWH.length;
}

// ——— Wirkungsgrade (Abschnitt 14) ———

export type EfficiencySet = {
  id: "Referenz" | "Variante B" | "Variante C";
  /** Conversion efficiency per direction (PV→Bat and Bat→AC). */
  conversion: number;
  /** Internal (chemical) efficiency per direction. */
  internal: number;
  /** Text of the internal efficiency as given in the approved table. */
  internalLabel: string;
};

export const EFFICIENCY_SETS: readonly EfficiencySet[] = [
  { id: "Referenz", conversion: 0.98, internal: 0.99, internalLabel: "99 %" },
  { id: "Variante B", conversion: 0.96, internal: Math.sqrt(0.96), internalLabel: "√0,96" },
  { id: "Variante C", conversion: 0.94, internal: Math.sqrt(0.94), internalLabel: "√0,94" },
] as const;

/** Round trip = (η_conv · η_int)² · … = conversion² · internal², i.e. 0,98·0,99·0,99·0,98 for the reference. */
export function efficiencySetRoundTrip(set: EfficiencySet): number {
  return set.conversion * set.internal * set.internal * set.conversion;
}

// ——— Hilfsleistung (Abschnitt 14, Abbildung 12) ———

export const AUX_SENSITIVITY_POWERS_W = [0, 15, 60] as const;
export const AUX_PRODUCTION_POWER_W = 15;

export type AuxSensitivityRow = {
  scenario: ReferenceScenario["id"];
  /** Technical limit [kWh] for 0 W, 15 W and 60 W (battery model 1.2.0, no reserve). */
  limitKwh: readonly [number, number, number];
};

export const AUX_SENSITIVITY: readonly AuxSensitivityRow[] = [
  { scenario: "A", limitKwh: [4, 4, 5] },
  { scenario: "B", limitKwh: [7, 7, 8] },
  { scenario: "C", limitKwh: [9, 9, 10] },
  { scenario: "D", limitKwh: [10, 10, 10] },
  { scenario: "E", limitKwh: [7, 8, 8] },
] as const;

// ——— Abbildung 13: Spannen der interpolierten Kapazitätsgrenze ———

export type SensitivityRange = {
  id: string;
  label: string;
  /**
   * "observed": smallest and largest observed ΔC* [kWh].
   * "bound": only an absolute bound is documented; the envelope ±bound
   * ("maximaler Betrag") does not claim that both extremes occurred.
   */
  kind: "observed" | "bound";
  minKwh?: number;
  maxKwh?: number;
  boundKwh?: number;
  /** Strict inequality: |ΔC*| < bound. */
  strict?: boolean;
  /** A single distinct outlier outside the bound [kWh]. */
  outlierKwh?: number;
  outlierNote?: string;
};

export const SENSITIVITY_RANGES: readonly SensitivityRange[] = [
  { id: "aux", label: "Hilfsenergie (0–60 W)", kind: "observed", minKwh: -0.2, maxKwh: 0.6 },
  {
    id: "power",
    label: "Leistungsmodell",
    kind: "bound",
    boundKwh: 0.25,
    outlierKwh: -1.13,
    outlierNote: "Szenario D, konstant 2,5 kW",
  },
  { id: "efficiency", label: "Wirkungsgrade", kind: "observed", minKwh: -0.2, maxKwh: 0.15 },
  { id: "topology", label: "Topologievariante", kind: "observed", minKwh: 0.02, maxKwh: 0.12 },
  { id: "boundary", label: "Jahresrandbedingung", kind: "bound", boundKwh: 0.03 },
  { id: "selfDischarge", label: "Selbstentladung (0–2 %/Monat)", kind: "bound", boundKwh: 0.01, strict: true },
] as const;

// ——— Abbildung 14: Reserve-Dimensionierung ———

export const RESERVE_DIMENSIONING_CONFIGURATIONS = 15;

export type ReserveDimensioningBar = {
  id: "ursprünglich" | "reserve-additiv";
  label: string;
  /** Battery model(s) of the investigation. */
  model: string;
  determined: number;
  notDetermined: number;
};

export const RESERVE_DIMENSIONING_BARS: readonly ReserveDimensioningBar[] = [
  { id: "ursprünglich", label: "Ursprüngliche Methodik", model: "Batteriemodell 1.2.0", determined: 1, notDetermined: 14 },
  { id: "reserve-additiv", label: "Reserve-additive Methodik (C1)", model: "Batteriemodelle 1.2.0 und 1.3.0", determined: 15, notDetermined: 0 },
] as const;

// ——— Abbildung 15: Wetterjahresabhängige Speicherauslastung ———

export const WEATHER_YEAR_SPREAD = {
  scenario: "E",
  capacityKwh: 8,
  /** Approximate, as documented (archived: 237,12 and 262,21). */
  minCyclesPerYear: 237,
  maxCyclesPerYear: 262,
  meanCyclesPerYear: 251.4,
  thresholdCyclesPerYear: 250,
  weatherYears: 15,
  yearsBelowThreshold: 5,
} as const;
