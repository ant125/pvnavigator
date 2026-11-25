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
import type { SizingMethodology } from "@/lib/speicherRecommendation";

const CYCLES = REPORT_SIZING_SOURCE_IDS.cycles;
const DEFINITION = REPORT_SIZING_SOURCE_IDS.definition;
const WARRANTY = REPORT_SIZING_SOURCE_IDS.warranty;
const FIELD = REPORT_SIZING_SOURCE_IDS.field;

export function technicalBoundaryCaption(methodology: SizingMethodology): string {
  return methodology === "dc-full-cycles"
    ? `Größte untersuchte nutzbare Kapazität mit mindestens 250 äquivalenten DC-Vollzyklen pro Jahr ${cite([CYCLES, DEFINITION])}.`
    : "Nutzbare Kapazität heute.";
}

export function planningCapacityCaption(methodology: SizingMethodology): string {
  return methodology === "dc-full-cycles"
    ? `Nutzbare Kapazität beim Kauf. Planungsannahme: 80 % nach 10 Jahren ${cite([WARRANTY, FIELD])}.`
    : "Für die Kaufplanung bei angenommenen 75 % Restkapazität";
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

export function dcPlanningFormula(
  technicalKwh: number,
  planningKwh: number
): string {
  return `Empfohlene Anfangskapazität = ⌈ ${formatQuantityWithUnit(technicalKwh, "kWh")} / 0,80 ⌉ = ${formatQuantityWithUnit(planningKwh, "kWh")}`;
}

export function dcRemainingCapacitySentence(
  planningKwh: number,
  remainingKwh: number
): string {
  return `Nach 10 Jahren verbleiben 80 % von ${formatQuantityWithUnit(planningKwh, "kWh")}, also ${formatQuantityDe(remainingKwh, 1)} kWh nutzbare Kapazität.`;
}

export function dcEnergyBasisSentence(
  planningKwh: number,
  technicalKwh: number
): string {
  return `Eigenverbrauch, Netzbezug, Autarkie, Ladung und Entladung sind das Mittel der 15 Wetterjahre bei der empfohlenen Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")}. Das ist der neue Speicher. Die Wetterjahre sind kein Alterungsverlauf. Die technische Speichergrenze von ${formatQuantityWithUnit(technicalKwh, "kWh")} bleibt das Auslastungsergebnis.`;
}

export function dcEnergyUnavailableSentence(planningKwh: number): string {
  return `Die empfohlene Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")} liegt außerhalb der simulierten Kapazitäten. Die Energiekennzahlen werden nicht durch eine andere Größe ersetzt.`;
}

export function dcReportedEnergySentence(
  technicalKwh: number,
  planningKwh: number,
  energyAvailable: boolean,
  incomplete = false,
): string {
  if (!(technicalKwh > 0)) {
    return incomplete ? dcIncompleteSentence() : dcNoneSentence();
  }
  return energyAvailable
    ? dcEnergyBasisSentence(planningKwh, technicalKwh)
    : dcEnergyUnavailableSentence(planningKwh);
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

export function dcOverviewNote(planningKwh: number): string {
  return `Eigenverbrauch und Autarkie sind das 15-Jahres-Mittel bei der empfohlenen Anfangskapazität von ${formatQuantityWithUnit(planningKwh, "kWh")}.`;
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
