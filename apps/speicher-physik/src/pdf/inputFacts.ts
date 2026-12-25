/**
 * Cover facts for the PDF: the "Ihre Anlagendaten" table (`buildPlantFacts`),
 * the roof table (`buildRoofTable`) and the scene components
 * (`buildSceneConfig`). Same visibility rule as SystemScene: only components
 * that are part of the calculation are shown, so a heat pump or EV that is
 * not part of it gets no row.
 */
import { formatAzimuthLabel, formatTiltLabel } from "@/app/(speicher)/calculate/calculateFormModel";
import { formatQuantityWithUnit } from "@/lib/formatQuantityDe";

const PLACEHOLDER = "—";

const HEAT_PUMP_TECHNOLOGY_LABELS = {
  luftwasser: "Luft/Wasser",
  wasserwasser: "Wasser/Wasser",
} as const;

const HEAT_PUMP_DHW_LABELS = {
  space_heat_and_dhw: "Heizung und Warmwasser",
  space_heat_only: "Nur Heizung",
} as const;

export type InputFacts = {
  totalKwP: number | undefined;
  surfaces: { systemSizeKwP: number; tiltDeg: number; azimuthDeg: number }[];
  backupReserveKwh: number | undefined;
  annualConsumptionKWh: number | undefined;
  heatPumpEnabled?: boolean;
  heatPumpConsumptionKWh?: number;
  heatPumpTechnology?: "luftwasser" | "wasserwasser";
  heatPumpDhwService?: "space_heat_only" | "space_heat_and_dhw";
  evEnabled?: boolean;
  evAnnualKm?: number;
  evChargingStrategyLabel?: string;
  evPhaseModeLabel?: string;
  evPvShareLabel?: string;
  evGridShareLabel?: string;
  evPvChargedKwh?: number;
  evGridChargedKwh?: number;
  evReferenceLabel?: string;
};

function appendEvSurplusRows(
  rows: { label: string; value: string }[],
  facts: InputFacts
): void {
  if (!facts.evChargingStrategyLabel) return;
  rows.push({ label: "Ladestrategie", value: facts.evChargingStrategyLabel });
  if (facts.evPhaseModeLabel) {
    rows.push({ label: "Lademodus der Wallbox", value: facts.evPhaseModeLabel });
  }
  if (facts.evPvShareLabel) {
    rows.push({ label: "PV-Ladeanteil", value: facts.evPvShareLabel });
  }
  if (facts.evGridShareLabel) {
    rows.push({ label: "Netzladeanteil", value: facts.evGridShareLabel });
  }
  if (typeof facts.evPvChargedKwh === "number") {
    rows.push({ label: "PV-Ladung", value: kwhPerYear(facts.evPvChargedKwh) });
  }
  if (typeof facts.evGridChargedKwh === "number") {
    rows.push({ label: "Netzladung", value: kwhPerYear(facts.evGridChargedKwh) });
  }
  if (facts.evReferenceLabel) {
    rows.push({ label: "Bezug", value: facts.evReferenceLabel });
  }
}

function kwhPerYear(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? formatQuantityWithUnit(value, "kWh/Jahr")
    : PLACEHOLDER;
}

export type SceneConfig = {
  heatPump: "luftwasser" | "wasserwasser" | null;
  ev: boolean;
  backup: boolean;
};

export function formatKwpDisplay(n: number): string {
  if (!Number.isFinite(n)) return "";
  return parseFloat((Math.round(n * 100) / 100).toFixed(2)).toString();
}

export type PlantFact = { label: string; value: string };

export type RoofTableRow = {
  label: string;
  kwp: string;
  azimuth: string;
  tilt: string;
};

function kwpLabel(n: number): string {
  return Number.isFinite(n) ? `${formatKwpDisplay(n)} kWp` : PLACEHOLDER;
}

/**
 * One row per stored roof, including a single roof. Power, azimuth and tilt
 * use the same labels as the rest of the report. An empty list means the
 * calculation has no stored surface.
 */
export function buildRoofTable(facts: InputFacts): RoofTableRow[] {
  return facts.surfaces.map((surface, index) => ({
    label: String(index + 1),
    kwp: kwpLabel(surface.systemSizeKwP),
    azimuth: formatAzimuthLabel(surface.azimuthDeg),
    tilt: formatTiltLabel(surface.tiltDeg),
  }));
}

/**
 * Cover facts for the Anlagendaten table. Roofs are not repeated here; they
 * are `buildRoofTable`. Extra components appear only when they are part of
 * the calculation.
 */
export function buildPlantFacts(facts: InputFacts): PlantFact[] {
  const rows: PlantFact[] = [];

  rows.push({
    label: "PV-Anlage",
    value:
      typeof facts.totalKwP === "number" && Number.isFinite(facts.totalKwP)
        ? kwpLabel(facts.totalKwP)
        : PLACEHOLDER,
  });
  rows.push({
    label: "Hausverbrauch ohne Wärmepumpe",
    value: kwhPerYear(facts.annualConsumptionKWh),
  });

  if (typeof facts.backupReserveKwh === "number" && facts.backupReserveKwh > 0) {
    rows.push({
      label: "Notstromreserve",
      value: formatQuantityWithUnit(facts.backupReserveKwh, "kWh"),
    });
  }

  if (facts.heatPumpEnabled === true) {
    rows.push({
      label: "Wärmepumpe",
      value: facts.heatPumpTechnology
        ? HEAT_PUMP_TECHNOLOGY_LABELS[facts.heatPumpTechnology]
        : "Ja",
    });
    if (facts.heatPumpDhwService) {
      rows.push({
        label: "Verwendung",
        value: HEAT_PUMP_DHW_LABELS[facts.heatPumpDhwService],
      });
    }
    rows.push({
      label: "WP-Stromverbrauch",
      value: kwhPerYear(facts.heatPumpConsumptionKWh),
    });
  }

  if (facts.evEnabled === true) {
    rows.push({
      label: "Elektroauto",
      value:
        typeof facts.evAnnualKm === "number"
          ? formatQuantityWithUnit(facts.evAnnualKm, "km/Jahr")
          : "Ja",
    });
    appendEvSurplusRows(rows, facts);
  }

  return rows;
}

export function buildSceneConfig(facts: InputFacts): SceneConfig {
  // Same visibility rule as SystemScene: a heat pump without a known
  // technology has no drawing and is therefore not added to the scene.
  const heatPump =
    facts.heatPumpEnabled === true &&
    (facts.heatPumpTechnology === "luftwasser" || facts.heatPumpTechnology === "wasserwasser")
      ? facts.heatPumpTechnology
      : null;
  return {
    heatPump,
    ev: facts.evEnabled === true,
    backup:
      typeof facts.backupReserveKwh === "number" && facts.backupReserveKwh > 0,
  };
}
