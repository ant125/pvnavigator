/**
 * Display model for the four SPEICHERGRENZE year pages.
 * Reads a stored year series and, when present, the stored solar-day
 * artifact. It does not simulate and does not write a report.
 *
 * Stored fields, one weather year, 15-minute steps, Europe/Berlin,
 * non-leap 35 040 steps. Energies are kWh per step. The simulated
 * capacity is `technicalCapacityKwh` on the artifact (the capacity the
 * hourly pass actually ran, currently the recommended initial capacity
 * when that size was inside the sweep).
 *
 * - householdKwh — household load. Active segment of Gesamtverbrauch.
 * - heatPumpKwh — heat-pump load. Segment only when heatPumpEnabled.
 * - evKwh — home charging. Segment only when evEnabled. Label: Heimladung.
 * - loadKwh — household + heat pump + home charging. Excludes the
 *   storage system's 15 W auxiliary demand.
 * - pvKwh — PV generation of the summed roofs.
 * - batteryChargeKwh — AC energy entering the charge path (`toChargeRaw`),
 *   before charge losses. Not the energy remaining in the cell.
 * - batteryDischargeKwh — AC energy delivered to household and auxiliary.
 *   Not the energy withdrawn from the cell before discharge losses.
 * - gridImportKwh — residual household plus auxiliary, so the storage
 *   system's own consumption is included.
 * - gridExportKwh — PV surplus that was not stored.
 * - soc — fraction of usable capacity after the step.
 * - day socStartFraction — fraction carried over from the previous step.
 *
 * The four flow series keep separate annual totals and are not added.
 * A missing artifact omits the page. A stored zero stays a zero.
 * Hour bars reuse the browser aggregation: mean kW = ΣkWh of the four
 * quarter-hours / 1 h. Charge and discharge are summed separately.
 */

import { powerLimitCurveForModelVersion, resolveHybridBatteryPowerLimitKw } from "../../../../packages/pv-core";
import {
  aggregateIntervalsToHourRows,
  scaleForRows,
  type EnergyDayChartRow,
} from "@/app/home-demo/energyDayChartModel";
import { formatQuantityDe } from "@/lib/formatQuantityDe";
import { HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID } from "@/lib/householdLoadPipeline";
import {
  PUBLIC_EV_REPORT_SOURCE_ID,
  REPORT_PVGIS_SOURCE_ID,
  REPORT_SARAH2_SOURCE_ID,
} from "@/lib/reportMethodologySources";
import type { SolarDaysDocument } from "@/lib/solarDaysArtifact";
import { solarRadiationShares, type StoredSolarDay } from "@/lib/storedSolarDay";
import type { TechnicalDayInterval } from "@/lib/technicalDayProfiles";
import { TECHNICAL_DAY_DATES } from "@/lib/technicalDayProfiles";
import type { YearSeriesDocument } from "@/lib/yearSeriesArtifact";
import { buildYearSeriesDay } from "@/lib/yearSeriesView";
import {
  YEAR_ANALYSIS_MONTHS,
  YEAR_ANALYSIS_MONTH_NAMES,
  sumMonths,
} from "@/lib/yearEnergyAnalysis";
import { formatStoredDayHeading } from "@/lib/yearDayCalendar";
import { buildSolarDayView, type SolarDayView } from "@/lib/solarDaysView";

const TIME_BASIS =
  "Zeitgrundlage: Europe/Berlin, Viertelstunden eines Nichtschaltjahres. Die Profile sind auf historischen Wetterdaten modelliert, keine Messung.";

const FLOW_NOTE =
  "Jeder Fluss hat seine eigene Jahressumme. Die vier Werte werden nicht zu einer gemeinsamen Summe addiert.";

export const PDF_YEAR_APPENDIX_BASE = { eigenverbrauch: 8, profiles: 9 } as const;

export type PdfYearPageSources = {
  document: YearSeriesDocument;
  solar: SolarDaysDocument | null;
};

export type PdfBarPattern = "solid" | "hatch" | "horizontal" | "vertical";

export type PdfMonthPoint = { label: string; kwh: number };

export type PdfStackMonth = {
  label: string;
  segments: { key: string; kwh: number }[];
};

export type PdfLegendItem = { label: string; pattern: PdfBarPattern };

export type PdfLabeledValue = { label: string; value: string };

export type PdfConsumptionPage = {
  scenario: string;
  timeBasis: string;
  sources: string[];
  scaleMaxKwh: number;
  loadTitle: string;
  loadYear: string;
  componentTotals: PdfLabeledValue[];
  loadMonths: PdfStackMonth[];
  loadLegend: PdfLegendItem[];
  pvTitle: string;
  pvYear: string;
  pvMonths: PdfMonthPoint[];
};

export type PdfFlowRow = {
  key: "gridImportKwh" | "gridExportKwh" | "batteryChargeKwh" | "batteryDischargeKwh";
  label: string;
  definition: string;
  yearTotal: string;
  yearKwh: number;
  pattern: PdfBarPattern;
  months: PdfMonthPoint[];
};

export type PdfFlowsPage = {
  scenario: string;
  timeBasis: string;
  sources: string[];
  scaleMaxKwh: number;
  rows: PdfFlowRow[];
  headers: string[];
  table: { month: string; values: string[] }[];
  note: string;
};

export type PdfDayHour = {
  label: string;
  pvKw: number;
  loadKw: number;
  chargeKw: number;
  dischargeKw: number;
};

export type PdfDayPage = {
  title: string;
  dateLine: string;
  scenario: string;
  hours: PdfDayHour[];
  powerMaxKw: number;
  batteryMaxKw: number;
  powerLimitKw: number | null;
  powerLimitLabel: string | null;
  showStorage: boolean;
  balance: PdfLabeledValue[];
  solar: PdfLabeledValue[] | null;
  notes: string[];
  sources: string[];
};

export type PdfYearPages = {
  pageCount: number;
  monthTablePage: number | null;
  consumption: PdfConsumptionPage;
  flows: PdfFlowsPage;
  days: PdfDayPage[];
};

type BuildArgs = {
  document: YearSeriesDocument;
  solar: SolarDaysDocument | null;
  citationNumbers: Readonly<Record<string, number>>;
  heatPumpMethodologySourceId: string | null;
  hasRecommendation: boolean;
  recommendedPlanningSize: number;
  recommendedTechnicalSize: number;
};

const LOAD_SEGMENTS = [
  { key: "householdKwh" as const, label: "Haushalt", pattern: "solid" as const, enabled: true },
  { key: "heatPumpKwh" as const, label: "Wärmepumpe", pattern: "hatch" as const, enabled: false },
  { key: "evKwh" as const, label: "Heimladung", pattern: "horizontal" as const, enabled: false },
];

const FLOW_DEFS: {
  key: "gridImportKwh" | "gridExportKwh" | "batteryChargeKwh" | "batteryDischargeKwh";
  label: string;
  definition: string;
  pattern: PdfBarPattern;
  storage: boolean;
}[] = [
  {
    key: "gridImportKwh",
    label: "Netzbezug",
    definition:
      "Netzbezug für den verbleibenden Verbrauch einschließlich der Hilfsleistung des Speichers, ohne Netzstrom zur Reservenerhaltung (separat bilanziert), kWh.",
    pattern: "solid",
    storage: false,
  },
  {
    key: "gridExportKwh",
    label: "Einspeisung",
    definition: "Nicht gespeicherter PV-Überschuss, kWh.",
    pattern: "hatch",
    storage: false,
  },
  {
    key: "batteryChargeKwh",
    label: "Speicherladung",
    definition:
      "AC-Energie in den Ladepfad vor den Ladeverlusten, kWh. Nicht die in der Zelle gespeicherte Energie.",
    pattern: "horizontal",
    storage: true,
  },
  {
    key: "batteryDischargeKwh",
    label: "Speicherentladung",
    definition:
      "AC-Abgabe an Haushalt und Hilfsverbrauch, kWh. Nicht die aus der Zelle entnommene Energie vor den Entladeverlusten.",
    pattern: "vertical",
    storage: true,
  },
];

function kwh(value: number, digits = 0): string {
  return `${formatQuantityDe(value, digits)} kWh`;
}

function cite(numbers: Readonly<Record<string, number>>, id: string, label: string): string {
  const number = numbers[id];
  return typeof number === "number" ? `${label} [${number}]` : label;
}

function sameSize(left: number, right: number): boolean {
  return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 1e-6;
}

function scenarioLine(args: BuildArgs): { text: string; showStorage: boolean } {
  const year = args.document.weatherYear;
  const capacity = args.document.technicalCapacityKwh;
  const prefix = `Repräsentatives Wetterjahr ${year}`;
  if (!(capacity > 0)) {
    return {
      text: `${prefix} · Simulation ohne empfohlene Speicherkapazität`,
      showStorage: false,
    };
  }
  const amount = formatQuantityDe(capacity, 0);
  if (
    args.hasRecommendation &&
    sameSize(capacity, args.recommendedPlanningSize)
  ) {
    return {
      text: `${prefix} · Simulation mit ${amount} kWh nutzbarer Anfangskapazität`,
      showStorage: true,
    };
  }
  if (
    args.hasRecommendation &&
    sameSize(capacity, args.recommendedTechnicalSize)
  ) {
    return {
      text: `${prefix} · Simulation mit ${amount} kWh technischer Speichergrenze`,
      showStorage: true,
    };
  }
  const recommendation = args.hasRecommendation
    ? ""
    : ", ohne Speicherempfehlung";
  return {
    text: `${prefix} · Simulation mit ${amount} kWh simulierter nutzbarer Kapazität${recommendation}`,
    showStorage: true,
  };
}

function sourceLines(args: BuildArgs): string[] {
  const numbers = args.citationNumbers;
  const pipeline = args.document.householdLoadPipeline;
  const householdId =
    pipeline in HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID
      ? HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID[
          pipeline as keyof typeof HOUSEHOLD_LOAD_PIPELINE_SOURCE_ID
        ]
      : null;
  const lines = [
    `Wetterdaten ${cite(numbers, REPORT_PVGIS_SOURCE_ID, "PVGIS")} / ${cite(numbers, REPORT_SARAH2_SOURCE_ID, "PVGIS-SARAH2")}`,
    householdId
      ? `Haushaltslast modelliert nach ${cite(numbers, householdId, "BDEW H25")}`
      : "Haushaltslast modelliert nach BDEW H25",
  ];
  if (args.document.heatPumpEnabled && args.heatPumpMethodologySourceId) {
    const label =
      args.heatPumpMethodologySourceId === "thermbuild-fordatis-486"
        ? "ThermBuild"
        : "angewendetes Wärmepumpenprofil";
    lines.push(
      `Wärmepumpenprofil ${cite(numbers, args.heatPumpMethodologySourceId, label)}`,
    );
  }
  if (args.document.evEnabled && typeof numbers[PUBLIC_EV_REPORT_SOURCE_ID] === "number") {
    lines.push(
      `Heimladung ${cite(numbers, PUBLIC_EV_REPORT_SOURCE_ID, "Ladeprofil")}`,
    );
  }
  return lines;
}

function activeLoadSegments(document: YearSeriesDocument) {
  return LOAD_SEGMENTS.filter((segment) => {
    if (segment.key === "heatPumpKwh") return document.heatPumpEnabled;
    if (segment.key === "evKwh") return document.evEnabled;
    return true;
  });
}

function niceScale(max: number): number {
  const rows = [
    {
      index: 0,
      startLabel: "",
      endLabel: "",
      pv: max,
      load: 0,
      charge: 0,
      discharge: 0,
      soc: 0,
      imported: 0,
      exported: 0,
    },
  ];
  return scaleForRows(rows, false).powerMaxKw;
}

/**
 * Printed ceiling for the four flow charts. The peak is the largest
 * stored month among those rows only. Rounding is an axis choice and
 * does not change the column values.
 */
export function monthlyFlowAxisMax(peakKwh: number): number {
  if (!(peakKwh > 0) || !Number.isFinite(peakKwh)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(peakKwh));
  const normalized = peakKwh / magnitude;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const step = steps.find((candidate) => normalized <= candidate + 1e-9) ?? 10;
  return step * magnitude;
}

function dayOrNull(
  document: YearSeriesDocument,
  month: number,
  day: number,
) {
  try {
    return buildYearSeriesDay(document, month, day);
  } catch {
    return null;
  }
}

function solarOrNull(
  solar: SolarDaysDocument | null,
  weatherYear: number,
  month: number,
  day: number,
): SolarDayView | null {
  if (!solar || solar.weatherYear !== weatherYear) return null;
  try {
    return buildSolarDayView(solar, month, day);
  } catch {
    return null;
  }
}

function toIntervals(
  intervals: ReturnType<typeof buildYearSeriesDay>["intervals"],
): TechnicalDayInterval[] {
  return intervals.map((step) => ({
    index: step.index,
    yearIndex: step.yearIndex,
    start: step.start,
    pvKwh: step.pvKwh,
    loadKwh: step.loadKwh,
    householdLoadKwh: step.householdLoadKwh,
    heatPumpLoadKwh: step.heatPumpLoadKwh,
    evLoadKwh: step.evLoadKwh,
    batteryChargeKwh: step.batteryChargeKwh,
    batteryDischargeKwh: step.batteryDischargeKwh,
    soc: step.soc,
    gridImportKwh: step.gridImportKwh,
    gridExportKwh: step.gridExportKwh,
  }));
}

function sumKey(
  intervals: ReturnType<typeof buildYearSeriesDay>["intervals"],
  key: "pvKwh" | "loadKwh" | "batteryChargeKwh" | "batteryDischargeKwh" | "gridImportKwh" | "gridExportKwh",
): number {
  let total = 0;
  for (const step of intervals) total += step[key];
  return total;
}

function solarFacts(view: SolarDayView | null): PdfLabeledValue[] | null {
  if (!view) return null;
  const asStored = {
    weatherYear: view.weatherYear,
    date: view.date,
    month: view.month,
    day: view.day,
    globalKwhM2: view.globalKwhM2,
    beamKwhM2: view.beamKwhM2,
    diffuseKwhM2: view.diffuseKwhM2,
    reflectedKwhM2: view.reflectedKwhM2,
    directFractionPercent: view.directFractionPercent,
    daylightMeanTemperatureC: view.daylightMeanTemperatureC,
    maxSunElevationDeg: view.maxSunElevationDeg,
    sunElevationHours: view.sunElevationHours,
    sunHourNote: view.sunHourNote,
    reconstructedHours: view.reconstructedHours,
  } satisfies StoredSolarDay;
  const shares = solarRadiationShares(asStored);
  const facts: PdfLabeledValue[] = [];
  const direct = shares ? (view.directFractionPercent ?? shares.directPercent) : null;
  if (direct !== null) {
    facts.push({
      label: "Direktstrahlung",
      value: `${formatQuantityDe(direct, 0)} %`,
    });
  }
  if (shares) {
    facts.push({
      label: "Diffusstrahlung",
      value: `${formatQuantityDe(shares.diffusePercent, 0)} %`,
    });
  }
  if (typeof view.globalKwhM2 === "number") {
    facts.push({
      label: "Sonneneinstrahlung",
      value: `${formatQuantityDe(view.globalKwhM2, 2)} kWh/m²`,
    });
  }
  if (typeof view.daylightMeanTemperatureC === "number") {
    facts.push({
      label: "Temperatur tagsüber",
      value: `${formatQuantityDe(view.daylightMeanTemperatureC, 1)} °C`,
    });
  }
  return facts.length > 0 ? facts : null;
}

function hourRows(day: NonNullable<ReturnType<typeof dayOrNull>>): EnergyDayChartRow[] {
  return aggregateIntervalsToHourRows(toIntervals(day.intervals));
}

export function hourlyEnergyMatchesIntervals(
  intervals: TechnicalDayInterval[],
  rows: readonly EnergyDayChartRow[],
): boolean {
  const keys = [
    ["pvKwh", "pv"],
    ["loadKwh", "load"],
    ["batteryChargeKwh", "charge"],
    ["batteryDischargeKwh", "discharge"],
    ["gridImportKwh", "imported"],
    ["gridExportKwh", "exported"],
  ] as const;
  for (const [energyKey, powerKey] of keys) {
    let energy = 0;
    for (const step of intervals) energy += step[energyKey];
    let power = 0;
    for (const row of rows) power += row[powerKey];
    if (Math.abs(energy - power) > 1e-6) return false;
  }
  return true;
}

/**
 * Pages from one stored year. `null` when the artifact has no twelve
 * month rows: the PDF then keeps the previous page sequence.
 */
export function buildPdfYearPages(args: BuildArgs): PdfYearPages | null {
  const { document } = args;
  if (document.months.length !== 12) return null;
  const { text: scenario, showStorage } = scenarioLine(args);
  const sources = sourceLines(args);
  const segments = activeLoadSegments(document);
  const loadMonths: PdfStackMonth[] = document.months.map((month, index) => ({
    label: YEAR_ANALYSIS_MONTHS[index],
    segments: segments.map((segment) => ({
      key: segment.key,
      kwh: month[segment.key],
    })),
  }));
  const pvMonths = document.months.map((month, index) => ({
    label: YEAR_ANALYSIS_MONTHS[index],
    kwh: month.pvKwh,
  }));
  let scale = 0;
  for (const month of loadMonths) {
    scale = Math.max(
      scale,
      month.segments.reduce((sum, segment) => sum + segment.kwh, 0),
    );
  }
  for (const month of pvMonths) scale = Math.max(scale, month.kwh);
  const componentTotals = segments.map((segment) => ({
    label: segment.label,
    value: kwh(sumMonths(document.months, segment.key)),
  }));
  componentTotals.push({
    label: "Gesamtverbrauch",
    value: kwh(sumMonths(document.months, "loadKwh")),
  });

  const flowDefs = FLOW_DEFS.filter((row) => showStorage || !row.storage);
  const flowRows: PdfFlowRow[] = flowDefs.map((row) => {
    const yearKwh = sumMonths(document.months, row.key);
    return {
      key: row.key,
      label: row.label,
      definition: row.definition,
      yearTotal: kwh(yearKwh),
      yearKwh,
      pattern: row.pattern,
      months: document.months.map((month, index) => ({
        label: YEAR_ANALYSIS_MONTHS[index],
        kwh: month[row.key],
      })),
    };
  });
  let flowScale = 0;
  for (const row of flowRows) {
    for (const month of row.months) flowScale = Math.max(flowScale, month.kwh);
  }

  const consumption: PdfConsumptionPage = {
    scenario,
    timeBasis: TIME_BASIS,
    sources,
    scaleMaxKwh: niceScale(scale),
    loadTitle: "Verbrauch",
    loadYear: kwh(sumMonths(document.months, "loadKwh")),
    componentTotals,
    loadMonths,
    loadLegend: segments.map((segment) => ({
      label: segment.label,
      pattern: segment.pattern,
    })),
    pvTitle: "PV-Erzeugung",
    pvYear: kwh(sumMonths(document.months, "pvKwh")),
    pvMonths,
  };
  const flows: PdfFlowsPage = {
    scenario,
    timeBasis: TIME_BASIS,
    sources,
    scaleMaxKwh: monthlyFlowAxisMax(flowScale),
    rows: flowRows,
    headers: ["Monat", ...flowRows.map((row) => row.label)],
    table: document.months.map((month, index) => ({
      month: YEAR_ANALYSIS_MONTH_NAMES[index],
      values: flowRows.map((row) => formatQuantityDe(month[row.key], 0)),
    })),
    note: FLOW_NOTE,
  };

  const summer = dayOrNull(document, TECHNICAL_DAY_DATES.summer.month, TECHNICAL_DAY_DATES.summer.day);
  const winter = dayOrNull(document, TECHNICAL_DAY_DATES.winter.month, TECHNICAL_DAY_DATES.winter.day);
  const available = [
    summer ? { kind: "summer" as const, day: summer } : null,
    winter ? { kind: "winter" as const, day: winter } : null,
  ].filter((entry): entry is { kind: "summer" | "winter"; day: NonNullable<typeof summer> } => entry !== null);
  const prepared = available.map((entry) => ({
    ...entry,
    rows: hourRows(entry.day),
    solar: solarOrNull(args.solar, document.weatherYear, entry.day.month, entry.day.day),
  }));
  const dummyLimit = showStorage
    ? resolveHybridBatteryPowerLimitKw(
        document.technicalCapacityKwh,
        powerLimitCurveForModelVersion(document.batteryModelVersion),
      )
    : 0;
  const scaleRows = prepared.flatMap((entry) => entry.rows);
  const shared = scaleForRows(
    scaleRows.length > 0
      ? [
          ...scaleRows,
          {
            ...scaleRows[0],
            pv: 0,
            load: 0,
            charge: dummyLimit,
            discharge: dummyLimit,
          },
        ]
      : scaleRows,
    false,
  );
  const single = prepared.length === 1;
  const days: PdfDayPage[] = prepared.map((entry) => {
    const capacity = document.technicalCapacityKwh;
    const startKwh = entry.day.socStartFraction * capacity;
    const endKwh = entry.day.socEndFraction * capacity;
    const notes = [
      "Stundenmittel · Simulation in 15-Minuten-Schritten. Ein Stundenwert ist die Summe der vier Viertelstundenenergien geteilt durch eine Stunde. Ladung und Entladung bleiben getrennt, auch wenn beide in derselben Stunde auftreten.",
      "Die PVGIS-Stundenwerte werden energieerhaltend auf vier 15-Minuten-Intervalle verteilt. Die 15-W-Hilfsleistung des Speichers ist nicht in der Verbrauchslinie enthalten.",
    ];
    if (single) {
      notes.push(
        "Einzelnes modelliertes Beispiel. Der andere Vergleichstag ist in diesem Bericht nicht gespeichert.",
      );
    } else if (entry.kind === "winter") {
      notes.push(
        "Verglichen werden zwei modellierte Beispiele konkreter Tage, kein saisonales Mittel.",
      );
    }
    const balance: PdfLabeledValue[] = [
      { label: "PV-Erzeugung", value: kwh(sumKey(entry.day.intervals, "pvKwh"), 1) },
      { label: "Gesamtverbrauch", value: kwh(sumKey(entry.day.intervals, "loadKwh"), 1) },
    ];
    if (showStorage) {
      balance.push(
        { label: "Speicherladung", value: kwh(sumKey(entry.day.intervals, "batteryChargeKwh"), 1) },
        { label: "Speicherentladung", value: kwh(sumKey(entry.day.intervals, "batteryDischargeKwh"), 1) },
      );
    }
    balance.push(
      { label: "Netzbezug", value: kwh(sumKey(entry.day.intervals, "gridImportKwh"), 1) },
      { label: "Einspeisung", value: kwh(sumKey(entry.day.intervals, "gridExportKwh"), 1) },
    );
    if (capacity > 0) {
      balance.push(
        {
          label: "SOC Tagesanfang",
          value: `${formatQuantityDe(entry.day.socStartFraction * 100, 1)} % · ${kwh(startKwh, 1)}`,
        },
        {
          label: "SOC Tagesende",
          value: `${formatQuantityDe(entry.day.socEndFraction * 100, 1)} % · ${kwh(endKwh, 1)}`,
        },
      );
    }
    return {
      title:
        entry.kind === "summer"
          ? "So arbeitet Ihr Speicher – Sommertag"
          : entry.kind === "winter"
            ? "So arbeitet Ihr Speicher – Wintertag"
            : "So arbeitet Ihr Speicher – Tagesbeispiel",
      dateLine: formatStoredDayHeading(
        document.weatherYear,
        entry.day.month,
        entry.day.day,
      ),
      scenario,
      hours: entry.rows.map((row) => ({
        label: row.startLabel.slice(0, 2),
        pvKw: row.pv,
        loadKw: row.load,
        chargeKw: row.charge,
        dischargeKw: row.discharge,
      })),
      powerMaxKw: shared.powerMaxKw,
      batteryMaxKw: shared.batteryMaxKw,
      powerLimitKw: showStorage ? dummyLimit : null,
      powerLimitLabel: showStorage
        ? `Lade- und Entladegrenze in diesem Szenario: ${formatQuantityDe(dummyLimit, 1)} kW`
        : null,
      showStorage,
      balance,
      solar: solarFacts(entry.solar),
      notes,
      sources,
    };
  });

  return {
    pageCount: 2 + days.length,
    monthTablePage: null,
    consumption,
    flows,
    days,
  };
}

export function appendixPagesFor(
  yearPageCount: number,
  includeMonthTable = false,
): {
  monthFlowsPage: number | null;
  eigenverbrauchPage: number;
  profilesPage: number;
} {
  const table = includeMonthTable ? 1 : 0;
  return {
    monthFlowsPage: includeMonthTable
      ? PDF_YEAR_APPENDIX_BASE.eigenverbrauch + yearPageCount
      : null,
    eigenverbrauchPage: PDF_YEAR_APPENDIX_BASE.eigenverbrauch + yearPageCount + table,
    profilesPage: PDF_YEAR_APPENDIX_BASE.profiles + yearPageCount + table,
  };
}
