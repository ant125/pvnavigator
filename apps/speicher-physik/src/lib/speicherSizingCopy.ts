import {
  formatQuantityDe,
  formatQuantityWithUnit,
} from "@/lib/formatQuantityDe";
import { cite } from "@/lib/reportCitations";
import {
  PUBLIC_EV_REPORT_SOURCE_ID,
  REPORT_ORTH_SOURCE_ID,
  REPORT_PVGIS_SOURCE_ID,
  REPORT_SARAH2_SOURCE_ID,
  REPORT_SIZING_SOURCE_IDS,
  REPORT_WPUQ_SOURCE_ID,
} from "@/lib/reportMethodologySources";
import {
  PLANNING_REMAINING_CAPACITY_FRACTION,
  SIMULATED_BATTERY_MAX_KWH,
  SIMULATED_BATTERY_MIN_KWH,
} from "@/lib/speicherRecommendation";
import type {
  ReserveSizingTreatment,
  SizingMethodology,
} from "@/lib/speicherRecommendation";

const CYCLES = REPORT_SIZING_SOURCE_IDS.cycles;
const DEFINITION = REPORT_SIZING_SOURCE_IDS.definition;
const WARRANTY = REPORT_SIZING_SOURCE_IDS.warranty;
const FIELD = REPORT_SIZING_SOURCE_IDS.field;

/**
 * Backup reserve of a displayed report and how it entered the sizing.
 * Null or 0 kWh: no reserve, the copy is the one without reserve.
 */
export type ReserveCopyContext = {
  reserveKwh: number;
  treatment: ReserveSizingTreatment;
} | null;

/** C1 copy applies only with a reserve and the additive rule. */
export function isAdditiveReserve(
  reserve: ReserveCopyContext | undefined
): reserve is { reserveKwh: number; treatment: "reserve-additive" } {
  return (
    reserve != null &&
    reserve.reserveKwh > 0 &&
    reserve.treatment === "reserve-additive"
  );
}

/** Up to two decimals, without trailing zeros (8 kWh, 8,4 kWh, 8,25 kWh). */
export function formatCapacityKwh(valueKwh: number): string {
  const digits = Number.isInteger(valueKwh)
    ? 0
    : Math.abs(valueKwh * 10 - Math.round(valueKwh * 10)) < 1e-9
      ? 1
      : 2;
  return formatQuantityWithUnit(valueKwh, "kWh", digits);
}

export function technicalBoundaryCaption(
  methodology: SizingMethodology,
  reserve?: ReserveCopyContext
): string {
  if (methodology !== "dc-full-cycles") return "Nutzbare Kapazität heute.";
  return isAdditiveReserve(reserve)
    ? `Größte untersuchte nutzbare Kapazität mit mindestens 250 äquivalenten DC-Vollzyklen pro Jahr ${cite([CYCLES, DEFINITION])}, ohne Notstromreserve bestimmt.`
    : `Größte untersuchte nutzbare Kapazität mit mindestens 250 äquivalenten DC-Vollzyklen pro Jahr ${cite([CYCLES, DEFINITION])}.`;
}

export function planningCapacityCaption(
  methodology: SizingMethodology,
  reserve?: ReserveCopyContext
): string {
  if (methodology !== "dc-full-cycles") {
    return "Für die Kaufplanung bei angenommenen 75 % Restkapazität";
  }
  return isAdditiveReserve(reserve)
    ? `Nutzbare Kapazität beim Kauf, einschließlich ${formatCapacityKwh(reserve.reserveKwh)} Notstromreserve. Planungsannahme: 80 % nach 10 Jahren ${cite([WARRANTY, FIELD])}.`
    : `Nutzbare Kapazität beim Kauf. Planungsannahme: 80 % nach 10 Jahren ${cite([WARRANTY, FIELD])}.`;
}

/** Third result value under C1: the selected reserve as its own capacity. */
export const RESERVE_RESULT_TITLE = "Zusätzliche Notstromreserve";

export function reserveResultCaption(): string {
  return "Zusätzlicher Kapazitätsbedarf, nicht für die tägliche Eigenverbrauchsoptimierung vorgesehen.";
}

/** Owner-approved wording (2026-12-26). */
export function dcReserveSizingParagraph(
  technicalKwh: number,
  reserveKwh: number,
  requiredKwh: number
): string {
  return `Die Notstromreserve ist ein zusätzlicher Kapazitätsbedarf, der nicht zur täglichen Eigenverbrauchsoptimierung vorgesehen ist. Die technische Speichergrenze wird deshalb unabhängig von der gewählten Notstromreserve bestimmt. Nach 10 Jahren sollen ${formatCapacityKwh(technicalKwh)} + ${formatCapacityKwh(reserveKwh)} = ${formatCapacityKwh(requiredKwh)} nutzbare Kapazität verbleiben. Diese Aufteilung ist die Planungsmethodik von SPEICHERGRENZE.`;
}

/**
 * Owner-approved wording (2026-12-26). With reserve maintenance (battery
 * model ≥ 1.3.0) the closing sentence is the owner's wording for that model.
 */
export function dcReserveAvailabilityNote(reserveMaintenance = false): string {
  const availability =
    "Die tatsächlich verfügbare Notstromenergie hängt unter anderem vom Ladezustand und von den Eigenschaften des Speichersystems ab.";
  return reserveMaintenance
    ? `${availability} Die Simulation setzt eine entsprechende Ladefunktion voraus. Die tatsächliche Notstromfähigkeit des Speichersystems wird nicht geprüft.`
    : `${availability} Eine Notstrom- oder Ersatzstromfunktion wird in dieser Simulation nicht geprüft.`;
}

/**
 * Owner wording (2026-12-26) for battery model 1.3.0, paragraphs 1–3; the
 * fourth paragraph closes {@link dcReserveAvailabilityNote}.
 */
export const RESERVE_MAINTENANCE_EXPLANATION =
  "Die gewählte Notstromreserve steht für die reguläre Eigenverbrauchsoptimierung nicht zur Verfügung. " +
  "Im Modell werden Selbstentladungsverluste der Reserve automatisch ausgeglichen – vorrangig durch PV-Überschüsse, bei Bedarf durch Netzstrom. " +
  "Der hierfür erforderliche Netzstrom wird separat bilanziert und bei der wirtschaftlichen Bewertung berücksichtigt.";

export const PV_CHARGE_HELP = "PV-Überschuss vor den modellierten Ladeverlusten.";
export const PV_CHARGE_HELP_WITH_RESERVE =
  "PV-Überschuss vor den modellierten Ladeverlusten, inkl. Reservenerhaltung.";

export const RESERVE_GRID_IMPORT_LABEL = "Netzbezug Reservenerhaltung";
export const RESERVE_GRID_IMPORT_HELP =
  "Netzstrom, der Selbstentladungsverluste der Notstromreserve ausgleicht, soweit kein PV-Überschuss verfügbar ist. Separat bilanziert; nicht im Haushaltsverbrauch, Eigenverbrauch oder Autarkiegrad enthalten.";
export const METER_GRID_IMPORT_LABEL = "Netzbezug gesamt";
export const METER_GRID_IMPORT_HELP =
  "Gesamter modellierter Netzbezug: Haushalt, Netzanteil des Systemverbrauchs und Reservenerhaltung, jeweils einmal gezählt.";
/** Total meter import of a model ≥ 1.3.0 report without reserve. */
export const METER_GRID_IMPORT_HELP_NO_RESERVE =
  "Haushalt und Netzanteil des Systemverbrauchs, jeweils einmal gezählt.";
/**
 * Compact PDF line under the total: names the reserve-maintenance share (also
 * shown as its own row in the web report) so the PDF needs one row, not two.
 */
export function meterGridImportPdfHelp(reserveGridImportFormatted: string): string {
  return `Haushalt, Systemverbrauch und Reservenerhaltung (${reserveGridImportFormatted}).`;
}

/**
 * Replaces the former claim that a reserve reduces Eigenverbrauch and
 * Autarkie only slightly; the size of the effect depends on the battery.
 */
export function reserveSimulationNote(
  reserveKwh: number,
  treatment: ReserveSizingTreatment,
  /** Battery model ≥ 1.3.0 (`modelVersionHasReserveMaintenance`); stored older reports keep their text. */
  reserveMaintenance = false
): string {
  const simulated = reserveMaintenance
    ? `Jede untersuchte Speichergröße ist mit der festen Notstromreserve von ${formatCapacityKwh(reserveKwh)} simuliert. ${RESERVE_MAINTENANCE_EXPLANATION} Eigenverbrauch, Autarkie, Netzbezug des Haushalts und Einspeisung gelten für den Speicher mit Notstromreserve.`
    : `Jede untersuchte Speichergröße ist mit der festen Notstromreserve von ${formatCapacityKwh(reserveKwh)} simuliert. Dieser Teil des Speichers wird im Alltag nicht entladen. Eigenverbrauch, Autarkie, Netzbezug und Einspeisung gelten für den Speicher mit Notstromreserve.`;
  return treatment === "reserve-additive"
    ? simulated
    : `${simulated} Diese gespeicherte Berechnung verwendet die frühere Regel: Die technische Speichergrenze wurde mit der Notstromreserve in jeder untersuchten Speichergröße bestimmt.`;
}

export function dcTechnicalLead(technicalKwh: number): string {
  return `Die technische Speichergrenze liegt bei ${formatQuantityWithUnit(technicalKwh, "kWh")}. Sie wird anhand von mindestens 250 äquivalenten DC-Vollzyklen pro Jahr bestimmt ${cite([CYCLES, DEFINITION])}.`;
}

export function dcTechnicalReason(): string {
  return `Die jährlichen äquivalenten DC-Vollzyklen sind die DC-seitig entladene Batterieenergie geteilt durch die nutzbare Kapazität ${cite([DEFINITION])}. Mindestens 250 Vollzyklen pro Jahr sind eine Orientierung für eine gute Auslastung ${cite([CYCLES])}. Das ist keine gesetzliche Grenze und keine physikalische Obergrenze.`;
}

export function dcAgeingParagraph(): string {
  return `Die empfohlene Anfangskapazität berücksichtigt eine planerische Restkapazität von 80 % nach zehn Jahren ${cite([WARRANTY, FIELD])}. Beide Werte sind nutzbare Kapazitäten. Das ist eine Planungsannahme, keine individuelle Degradationsprognose und keine Herstellergarantie.`;
}

/**
 * Two stages, so no rounding brackets are needed (the PDF fonts have none):
 * the exact quotient, then the rounding to full kWh.
 * `additiveReserveKwh` > 0 only under C1; the reserve enters before the
 * division and only the final value is rounded.
 */
export function dcPlanningFormula(
  technicalKwh: number,
  planningKwh: number,
  additiveReserveKwh = 0
): { expression: string; rounding: string } {
  const required = technicalKwh + Math.max(0, additiveReserveKwh);
  const exact = required / PLANNING_REMAINING_CAPACITY_FRACTION;
  // Up to three decimals so the shown quotient never reads as an integer
  // when the stored size was rounded up from it.
  const digits = [0, 1, 2].find(
    (d) => Math.abs(exact - Number(exact.toFixed(d))) < 1e-9,
  ) ?? 3;
  const numerator =
    additiveReserveKwh > 0
      ? `(${formatQuantityWithUnit(technicalKwh, "kWh")} + ${formatCapacityKwh(additiveReserveKwh)})`
      : formatQuantityWithUnit(technicalKwh, "kWh");
  return {
    expression: `${numerator} / 0,80 = ${formatQuantityWithUnit(exact, "kWh", digits)}`,
    rounding: `Auf volle kWh aufgerundet: ${formatQuantityWithUnit(planningKwh, "kWh")}`,
  };
}

export function dcRemainingCapacitySentence(
  planningKwh: number,
  remainingKwh: number
): string {
  return `Nach 10 Jahren verbleiben 80 % von ${formatQuantityWithUnit(planningKwh, "kWh")}, also ${formatQuantityDe(remainingKwh, 1)} kWh nutzbare Kapazität.`;
}

/** C1: split of the planning remainder into reserve and daily operation. */
export function dcReserveRemainingSentence(args: {
  planningKwh: number;
  remainingKwh: number;
  reserveKwh: number;
  operatingKwh: number;
  technicalKwh: number;
}): string {
  return `Nach 10 Jahren verbleiben 80 % von ${formatQuantityWithUnit(args.planningKwh, "kWh")}, also ${formatCapacityKwh(args.remainingKwh)} nutzbare Kapazität: ${formatCapacityKwh(args.reserveKwh)} Notstromreserve und ${formatCapacityKwh(args.operatingKwh)} für den täglichen Betrieb. Das ist mindestens die technische Speichergrenze von ${formatQuantityWithUnit(args.technicalKwh, "kWh")}.`;
}

export function dcEnergyBasisSentence(
  planningKwh: number,
  technicalKwh: number,
  reserveKwh = 0
): string {
  const capacity =
    reserveKwh > 0
      ? `${formatQuantityWithUnit(planningKwh, "kWh")} mit ${formatCapacityKwh(reserveKwh)} Notstromreserve`
      : formatQuantityWithUnit(planningKwh, "kWh");
  return `Eigenverbrauch, Netzbezug, Autarkie, Ladung und Entladung sind das Mittel der 15 Wetterjahre bei der empfohlenen Anfangskapazität von ${capacity}. Das ist der neue Speicher. Die Wetterjahre sind kein Alterungsverlauf. Die technische Speichergrenze von ${formatQuantityWithUnit(technicalKwh, "kWh")} bleibt das Auslastungsergebnis.`;
}

export function dcEnergyUnavailableSentence(): string {
  return `Die empfohlene Anfangskapazität liegt außerhalb des simulierten Kapazitätsbereichs von ${SIMULATED_BATTERY_MIN_KWH} bis ${SIMULATED_BATTERY_MAX_KWH} kWh. Für diese Speichergröße stehen daher keine Simulationsergebnisse zur Verfügung.`;
}

export function dcReportedEnergySentence(
  technicalKwh: number,
  planningKwh: number,
  energyAvailable: boolean,
  incomplete = false,
  reserveKwh = 0,
): string {
  if (!(technicalKwh > 0)) {
    return incomplete ? dcIncompleteSentence() : dcNoneSentence();
  }
  return energyAvailable
    ? dcEnergyBasisSentence(planningKwh, technicalKwh, reserveKwh)
    : dcEnergyUnavailableSentence();
}

export function dcNoneSentence(): string {
  return `Keine untersuchte nutzbare Kapazität erreicht 250 äquivalente DC-Vollzyklen im Mittel der 15 Wetterjahre ${cite([CYCLES, DEFINITION])}. Es wird keine Ersatzgröße empfohlen.`;
}

export const DC_UNMET_CYCLE_CRITERION_LABEL = "Auslastungskriterium nicht erfüllt";

export function formatDcTechnicalLimit(sizeKwh: number): string {
  if (!(sizeKwh > 0)) return DC_UNMET_CYCLE_CRITERION_LABEL;
  return `${formatQuantityDe(sizeKwh)} kWh`;
}

export function formatDcTechnicalRange(minKwh: number, maxKwh: number): string {
  const lo = Math.round(minKwh);
  const hi = Math.round(maxKwh);
  if (lo <= 0 && hi <= 0) return DC_UNMET_CYCLE_CRITERION_LABEL;
  if (lo <= 0) {
    return `${DC_UNMET_CYCLE_CRITERION_LABEL} bis ${formatQuantityDe(hi)}\u00A0kWh`;
  }
  return lo === hi
    ? `${formatQuantityDe(lo)}\u00A0kWh`
    : `${formatQuantityDe(lo)}–${formatQuantityDe(hi)}\u00A0kWh`;
}

export function dcTechnicalLimitLead(
  minKwh: number,
  maxKwh: number,
  group: "Haushaltsprofile" | "Wasser/Wasser-Profile",
): string | null {
  const lo = Math.round(minKwh);
  const hi = Math.round(maxKwh);
  if (lo > 0) return null;
  if (hi <= 0) {
    return `Keine der getesteten ${group} erreicht 250 äquivalente DC-Vollzyklen. Es wird keine Speichergröße empfohlen.`;
  }
  return `Profile ohne 250 äquivalente DC-Vollzyklen erhalten keine Speicherempfehlung. Wo das Auslastungskriterium erreicht wird, liegt die technische Speichergrenze bei höchstens ${formatQuantityDe(hi)} kWh.`;
}

function formatBoundKwh(boundKwh: number): string {
  const digits = Number.isInteger(boundKwh)
    ? 0
    : Number.isInteger(boundKwh * 10)
      ? 1
      : 2;
  return formatQuantityWithUnit(boundKwh, "kWh", digits);
}

export function dcPlausibilityOverview(boundKwh: number): string {
  return `Plausibilität nach Orth, Weniger und Meissner (2022): Obergrenze ${formatBoundKwh(boundKwh)} ${cite([REPORT_ORTH_SOURCE_ID])}. Unabhängig von der Simulation.`;
}

export function dcPlausibilityDetail(
  pvKwp: number,
  householdConsumptionKwh: number,
  boundKwh: number,
  flexibleLoad: boolean,
): string {
  const loadNote = flexibleLoad
    ? " Die Veröffentlichung lässt bei einer Wärmepumpe oder einem Elektroauto eine größere Kapazität zu."
    : "";
  return `Unabhängige Plausibilitätsprüfung: Bei ${formatQuantityWithUnit(pvKwp, "kWp")} und ${formatQuantityWithUnit(householdConsumptionKwh, "kWh")} Haushaltsverbrauch beträgt die veröffentlichte Obergrenze ${formatBoundKwh(boundKwh)}. Das ist das Minimum aus 1,5 kWh je kWp und 1,5 kWh je 1.000 kWh Haushaltsverbrauch ${cite([REPORT_ORTH_SOURCE_ID])}. Diese Faustformel ist nicht die technische Speichergrenze.${loadNote}`;
}

export function dcSimulationNote(): string {
  return "Grundlage sind 15 historische Wetterjahre in 15-Minuten-Schritten.";
}

export function dcHouseholdSpanSentence(
  minKwh: number,
  maxKwh: number,
  cohortSize: number,
): string {
  const lo = Math.round(minKwh);
  const hi = Math.round(maxKwh);
  if (lo <= 0 && hi <= 0) {
    return `Bei ${cohortSize} gemessenen WPuQ-Haushaltsprofilen ${cite([REPORT_WPUQ_SOURCE_ID])} erreicht keine simulierte Kapazität 250 äquivalente DC-Vollzyklen ${cite([CYCLES, DEFINITION])}. Es wird keine Speichergröße empfohlen. Das sind keine gemessenen Speichergrößen.`;
  }
  if (lo <= 0) {
    return `Bei ${cohortSize} gemessenen WPuQ-Haushaltsprofilen ${cite([REPORT_WPUQ_SOURCE_ID])} liegt die simulierte technische Speichergrenze bei höchstens ${formatQuantityDe(hi)} kWh, sofern 250 äquivalente DC-Vollzyklen erreicht werden ${cite([CYCLES, DEFINITION])}. Profile ohne dieses Auslastungskriterium erhalten keine Speicherempfehlung. Das sind keine gemessenen Speichergrößen.`;
  }
  const span =
    lo === hi
      ? `bei ${formatQuantityDe(lo)} kWh`
      : `zwischen ${formatQuantityDe(lo)} und ${formatQuantityDe(hi)} kWh`;
  return `Bei ${cohortSize} gemessenen WPuQ-Haushaltsprofilen liegt die simulierte technische Speichergrenze ${span} ${cite([REPORT_WPUQ_SOURCE_ID])}. Das sind keine gemessenen Speichergrößen.`;
}

export function dcMeasuredProfileSentence(cohortSize: number): string {
  return `Dieselbe Berechnung wird mit ${cohortSize} gemessenen Haushalts-Lastprofilen aus dem WPuQ-Datensatz wiederholt ${cite([REPORT_WPUQ_SOURCE_ID])}. SPEICHERGRENZE berechnet die technische Speichergrenze für jedes Profil neu. Die Spanne ist keine gemessene Speichergröße des Datensatzes.`;
}

export function dcRobustnessCapacityNote(planningKwh: number): string {
  return `Die technische Speichergrenze wird für jedes Haushaltsprofil einzeln bestimmt. Eigenverbrauch, Eigenverbrauchsquote und Autarkie gelten bei der empfohlenen Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")}, in der Hauptrechnung und bei den Profilen. Autarkie ist Eigenverbrauch geteilt durch den Jahresverbrauch, die Eigenverbrauchsquote Eigenverbrauch geteilt durch den PV-Ertrag.`;
}

export function dcRobustnessEnergyPendingNote(planningKwh: number): string {
  return `Die Hauptrechnung zeigt Eigenverbrauch und Autarkie bei der empfohlenen Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")}. Die Profilwerte dieser Kennzahlen liegen in diesem Bericht nicht für diese Kapazität vor und werden nicht aus der technischen Speichergrenze übernommen.`;
}

export function dcWeatherSourceSentence(database: string): string {
  return `Wetterdaten: PVGIS ${cite([REPORT_PVGIS_SOURCE_ID])}, ${database} ${cite([REPORT_SARAH2_SOURCE_ID])}.`;
}

export function dcDataBasisSentence(options: {
  householdSourceId: string;
  heatPumpSourceId?: string | null;
  heatPumpLabel?: string | null;
  ev: boolean;
}): string {
  const parts = [
    `PVGIS, stündlich und energieerhaltend auf Viertelstunden verteilt ${cite([REPORT_PVGIS_SOURCE_ID])}`,
    `PVGIS-SARAH2 ${cite([REPORT_SARAH2_SOURCE_ID])}`,
    `BDEW H25 ${cite([options.householdSourceId])}`,
    `WPuQ-Haushaltsprofile ${cite([REPORT_WPUQ_SOURCE_ID])}`,
  ];
  let text = `Datengrundlage: ${parts.join("; ")}.`;
  if (options.heatPumpSourceId) {
    const label = options.heatPumpLabel ? `${options.heatPumpLabel} ` : "";
    text += ` Wärmepumpenprofil ${label}${cite([options.heatPumpSourceId])}.`;
  }
  if (options.ev) {
    text += ` Elektroauto-Ladeprofil ${cite([PUBLIC_EV_REPORT_SOURCE_ID])}.`;
  }
  return text;
}

export function dcIncompleteSentence(): string {
  return "Die DC-Entladung liegt für mindestens eine untersuchte Kapazität nicht vor. Es wird keine Speichergrenze ersatzweise aus der SoC-Entnahme oder aus dem Eigenverbrauchszuwachs bestimmt.";
}

export function dcLargestInvestigatedSentence(technicalKwh: number): string {
  return `${formatQuantityWithUnit(technicalKwh, "kWh")} ist die größte untersuchte Kapazität und erfüllt das Kriterium noch. Darüber wurde nicht simuliert.`;
}

export function dcOverviewNote(planningKwh: number, reserveKwh = 0): string {
  return reserveKwh > 0
    ? `Eigenverbrauch und Autarkie sind das 15-Jahres-Mittel bei der empfohlenen Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")} mit ${formatCapacityKwh(reserveKwh)} Notstromreserve.`
    : `Eigenverbrauch und Autarkie sind das 15-Jahres-Mittel bei der empfohlenen Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")}.`;
}

export function dcDayCapacityLabel(): string {
  return "empfohlene Anfangskapazität";
}

export function legacyTechnicalLead(technicalKwh: number): string {
  return `Die technische Speichergrenze liegt bei ${formatQuantityWithUnit(technicalKwh, "kWh")}. Oberhalb dieses Punktes nimmt der zusätzliche Eigenverbrauch nur noch gering zu.`;
}

export function legacyAgeingParagraph(): string {
  return "Für die Kaufplanung wird zusätzlich eine pauschale Alterungsreserve berücksichtigt. Dabei wird angenommen, dass nach einem Planungszeitraum von etwa 10 Jahren noch 75 % der anfänglichen nutzbaren Kapazität verfügbar sind.";
}

export function legacyPlanningFormula(
  technicalKwh: number,
  planningKwh: number
): string {
  return `Planerische Anfangskapazität = ⌈ ${formatQuantityWithUnit(technicalKwh, "kWh")} / 0,75 ⌉ = ${formatQuantityWithUnit(planningKwh, "kWh")}`;
}

export function legacyCaveat(technicalKwh: number): string {
  return `Die 75-%-Annahme ist keine Prognose für einen bestimmten Batteriespeicher und keine Herstellergarantie. Sie beeinflusst ausschließlich die planerische Kaufempfehlung. Die technische Simulation und sämtliche technischen Kennzahlen werden weiterhin mit der technischen Speichergrenze von ${technicalKwh} kWh berechnet.`;
}

export function analysisIntro(methodology: SizingMethodology): readonly string[] {
  if (methodology === "dc-full-cycles") {
    return [
      "SPEICHERGRENZE ist ein Analysewerkzeug von PVNAVIGATOR_ zur technischen Bewertung von Batteriespeichern für Photovoltaikanlagen.",
      "Die Berechnung vergleicht PV-Erzeugung und Stromverbrauch in 15-Minuten-Schritten über 15 Wetterjahre. Untersucht werden mehrere Speichergrößen. Die wissenschaftliche Grundlage der beiden Kapazitätswerte steht beim Ergebnis.",
      "Ein Vergleich mit gemessenen Haushaltsprofilen prüft, wie stabil die technische Speichergrenze bleibt. Die Hauptrechnung bleibt das Standardlastprofil.",
    ];
  }
  return [
    "SPEICHERGRENZE ist ein Analysewerkzeug von PVNAVIGATOR_ zur technischen Bewertung von Batteriespeichern für Photovoltaikanlagen.",
    "Die Berechnung vergleicht PV-Erzeugung und Stromverbrauch in 15-Minuten-Schritten über ein Jahr. PVGIS liefert dafür stündliche Erzeugungswerte; sie werden energieerhaltend auf Viertelstunden verteilt. Ausgewertet werden 15 Wetterjahre. Der Haushaltsverbrauch folgt dem Standardlastprofil BDEW H25 und wird auf den angegebenen Jahresverbrauch skaliert. Die Simulation untersucht verschiedene Speichergrößen. Die technische Speichergrenze liegt dort, wo der zusätzliche Eigenverbrauch nur noch langsam zunimmt.",
    "Ergänzend prüft der Bericht, wie stabil die technische Speichergrenze bleibt, wenn anstelle von BDEW H25 eines von 27 gemessenen Haushaltsprofilen verwendet wird. Die Hauptrechnung bleibt BDEW H25.",
  ];
}
