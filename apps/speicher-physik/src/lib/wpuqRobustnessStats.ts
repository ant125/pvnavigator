import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";
import { PV_WEATHER_FORMAT_VERSION } from "@/lib/pvWeatherFormat";
import { SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE } from "@/lib/speicherRecommendation";

export type WpuqHouseKpis = {
  houseId: string;
  technicalSpeichergrenzeKwh: number;
  eigenverbrauchKwh: number;
  eigenverbrauchsquotePct: number;
  autarkiePct: number;
  netzbezugKwh: number;
  einspeisungKwh: number;
  /** Present on new robustness rows; older stored houses omit it. */
  dcFullCyclesPerYear?: number;
};

export type MetricRange = {
  median: number;
  p25: number;
  p75: number;
  min: number;
  max: number;
};

export type SizeFrequencyRow = {
  sizeKwh: number;
  householdCount: number;
};

/**
 * Households per follow-up request. Four stay under the 300s function limit
 * at the measured PV-Überschussladen cost of about 17s per household.
 */
export const ROBUSTNESS_BATCH_HOUSES = 4;

export const ROBUSTNESS_PENDING_SENTENCE =
  "Die Robustheitsanalyse ist nicht abgeschlossen. Die Hauptrechnung bleibt gespeichert. Fehlende Haushaltsprofile werden nicht als Ergebnis ausgewiesen.";

/**
 * The main calculation finished without the robustness cohorts.
 * A later request runs one window and stores the houses on the same report.
 */
export type RobustnessContinuation = {
  batchSize: number;
  householdCount: number;
  wasserWasserCount: number;
  bdewTechnicalSizeKwh: number;
  energyCapacityKwh: number | null;
  /** Set when the Wasser/Wasser cohort is still outstanding. */
  productionTechnicalSizeKwh: number | null;
  /**
   * H25 pipeline of the Hauptberechnung that opened this continuation.
   * Absent on older open reports; readers fall back to snapshot.householdLoadPipeline.
   */
  householdLoadPipeline?: HouseholdLoadPipeline;
  /**
   * Format and checksum of the stored PV series for this calculation.
   * Absent on reports stored before the series was kept.
   * The series itself is not in the snapshot.
   */
  pvWeatherFormat?: string;
  pvWeatherSha256?: string;
  /**
   * Sizing rule of the Hauptberechnung. Absent on continuations opened before
   * C1: their profiles keep the reserve inside the sizing sweep.
   */
  sizingRule?: typeof SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE;
};

export type WpuqRobustnessPayload = {
  cohortSize: number;
  householdAnnualKwh: number;
  bdewTechnicalSizeKwh: number;
  /**
   * Capacity used for eigenverbrauch, quote, autarky, grid import and export.
   * Null on reports whose energy KPIs were stored at each technical limit.
   */
  energyCapacityKwh?: number | null;
  sizeUnchangedCount: number;
  sizeFrequency: SizeFrequencyRow[];
  ranges: {
    eigenverbrauchKwh: MetricRange;
    eigenverbrauchsquotePct: MetricRange;
    autarkiePct: MetricRange;
    netzbezugKwh: MetricRange;
    einspeisungKwh: MetricRange;
    technicalSpeichergrenzeKwh: MetricRange;
  };
  conclusionParagraphs: string[];
  houses: WpuqHouseKpis[];
};

/** Linear interpolation, same convention as the WPuQ research benchmark. */
export function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return NaN;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (p / 100) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  const w = idx - lo;
  return sortedAsc[lo] * (1 - w) + sortedAsc[hi] * w;
}

export function metricRange(values: readonly number[]): MetricRange {
  const arr = values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
  if (arr.length === 0) {
    throw new Error("metricRange: no finite values");
  }
  return {
    min: arr[0],
    p25: percentile(arr, 25),
    median: percentile(arr, 50),
    p75: percentile(arr, 75),
    max: arr[arr.length - 1],
  };
}

export function sizeFrequency(
  sizes: readonly number[]
): SizeFrequencyRow[] {
  const counts = new Map<number, number>();
  for (const size of sizes) {
    counts.set(size, (counts.get(size) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([sizeKwh, householdCount]) => ({ sizeKwh, householdCount }))
    .sort((a, b) => {
      if (b.householdCount !== a.householdCount) {
        return b.householdCount - a.householdCount;
      }
      return a.sizeKwh - b.sizeKwh;
    });
}

export function buildEngineeringConclusion(params: {
  cohortSize: number;
  sizeUnchangedCount: number;
}): string[] {
  const { cohortSize, sizeUnchangedCount } = params;
  const paragraphs: string[] = [];

  if (sizeUnchangedCount === cohortSize) {
    paragraphs.push(
      `Die technische Speichergröße blieb bei allen ${cohortSize} realen Haushaltsprofilen unverändert.`
    );
  } else {
    paragraphs.push(
      `Die technische Speichergröße blieb bei ${sizeUnchangedCount} von ${cohortSize} realen Haushaltsprofilen unverändert.`
    );
  }

  paragraphs.push(
    "Eigenverbrauch und Autarkie variierten aufgrund unterschiedlicher Nutzungsgewohnheiten."
  );

  if (sizeUnchangedCount * 2 > cohortSize) {
    paragraphs.push(
      "Diese Empfehlung kann daher als robust gegenüber unterschiedlichen Verbrauchsprofilen angesehen werden."
    );
  } else {
    paragraphs.push(
      `Die empfohlene Speichergröße hängt in diesem Fall stärker vom Lastgang ab. Die BDEW-H25-Empfehlung bleibt die Referenz; die Spannweite der ${cohortSize} Profile ist unten aufgeführt.`
    );
  }

  return paragraphs;
}

export function mergeRowsByKey<T>(
  existing: readonly T[],
  incoming: readonly T[],
  keyOf: (row: T) => string,
): T[] {
  const order: string[] = [];
  const byKey = new Map<string, T>();
  for (const row of existing) {
    const key = keyOf(row);
    if (!byKey.has(key)) order.push(key);
    byKey.set(key, row);
  }
  for (const row of incoming) {
    const key = keyOf(row);
    if (!byKey.has(key)) order.push(key);
    byKey.set(key, row);
  }
  return order.map((key) => byKey.get(key)!);
}

/**
 * Places merged rows into a fixed cohort order so concurrent batch completion
 * cannot change the final payload house/profile sequence.
 */
export function orderRowsByKeys<T>(
  rows: readonly T[],
  keys: readonly string[],
  keyOf: (row: T) => string,
): T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) {
    byKey.set(keyOf(row), row);
  }
  const ordered: T[] = [];
  for (const key of keys) {
    const row = byKey.get(key);
    if (row) ordered.push(row);
  }
  return ordered;
}

/**
 * Adds one finished window. The same household replaces its previous row.
 * The cohort payload exists only when every expected household is present.
 */
export function foldHouseholdRobustnessWindow(params: {
  existing: readonly WpuqHouseKpis[];
  incoming: readonly WpuqHouseKpis[];
  householdCount: number;
  householdAnnualKwh: number;
  bdewTechnicalSizeKwh: number;
  energyCapacityKwh: number | null;
}): { houses: WpuqHouseKpis[]; robustness: WpuqRobustnessPayload | null } {
  const houses = mergeRowsByKey(params.existing, params.incoming, (house) => house.houseId);
  if (houses.length > params.householdCount) {
    throw new Error("Die Robustheitsanalyse enthält ein Haushaltsprofil doppelt.");
  }
  if (houses.length < params.householdCount) {
    return { houses, robustness: null };
  }
  return {
    houses,
    robustness: buildWpuqRobustnessPayload({
      houses,
      householdAnnualKwh: params.householdAnnualKwh,
      bdewTechnicalSizeKwh: params.bdewTechnicalSizeKwh,
      energyCapacityKwh: params.energyCapacityKwh,
    }),
  };
}

export function readRobustnessContinuation(value: unknown): RobustnessContinuation | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const batchSize = record.batchSize;
  const householdCount = record.householdCount;
  const wasserWasserCount = record.wasserWasserCount;
  const technical = record.bdewTechnicalSizeKwh;
  if (
    batchSize !== ROBUSTNESS_BATCH_HOUSES ||
    typeof householdCount !== "number" ||
    !Number.isInteger(householdCount) ||
    householdCount < 1 ||
    typeof wasserWasserCount !== "number" ||
    !Number.isInteger(wasserWasserCount) ||
    wasserWasserCount < 0 ||
    typeof technical !== "number" ||
    !Number.isFinite(technical)
  ) {
    return null;
  }
  const energy = record.energyCapacityKwh;
  const production = record.productionTechnicalSizeKwh;
  const format = record.pvWeatherFormat;
  const sha = record.pvWeatherSha256;
  const pipeline = record.householdLoadPipeline;
  return {
    batchSize,
    householdCount,
    wasserWasserCount,
    bdewTechnicalSizeKwh: technical,
    energyCapacityKwh: typeof energy === "number" && Number.isFinite(energy) ? energy : null,
    productionTechnicalSizeKwh:
      typeof production === "number" && Number.isFinite(production) ? production : null,
    ...(pipeline === HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1 ||
    pipeline === HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
      ? { householdLoadPipeline: pipeline }
      : {}),
    ...(format === PV_WEATHER_FORMAT_VERSION ? { pvWeatherFormat: format } : {}),
    ...(typeof sha === "string" && /^[0-9a-f]{64}$/.test(sha)
      ? { pvWeatherSha256: sha }
      : {}),
    ...(record.sizingRule === SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE
      ? { sizingRule: SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE }
      : {}),
  };
}

function storedRowCount(value: unknown, key: "houses" | "profiles"): number {
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  const rows = (value as Record<string, unknown>)[key];
  return Array.isArray(rows) ? rows.length : 0;
}

/**
 * A stored cohort is shown only when it is complete.
 * An open continuation hides a shorter payload instead of presenting it as finished.
 * Reports without a continuation keep their stored payload.
 */
export function publishStoredCohort<T>(
  value: unknown,
  continuation: RobustnessContinuation | null,
  key: "houses" | "profiles",
  expectedCount: number | null,
): T | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (continuation && expectedCount != null && storedRowCount(value, key) < expectedCount) {
    return null;
  }
  return value as T;
}

export function buildWpuqRobustnessPayload(params: {
  houses: readonly WpuqHouseKpis[];
  householdAnnualKwh: number;
  bdewTechnicalSizeKwh: number;
  energyCapacityKwh?: number | null;
}): WpuqRobustnessPayload {
  const { houses, householdAnnualKwh, bdewTechnicalSizeKwh } = params;
  if (houses.length === 0) {
    throw new Error("buildWpuqRobustnessPayload: expected household results");
  }

  const sizeUnchangedCount = houses.filter(
    (h) => h.technicalSpeichergrenzeKwh === bdewTechnicalSizeKwh
  ).length;

  return {
    cohortSize: houses.length,
    householdAnnualKwh,
    bdewTechnicalSizeKwh,
    energyCapacityKwh: params.energyCapacityKwh ?? null,
    sizeUnchangedCount,
    sizeFrequency: sizeFrequency(houses.map((h) => h.technicalSpeichergrenzeKwh)),
    ranges: {
      eigenverbrauchKwh: metricRange(houses.map((h) => h.eigenverbrauchKwh)),
      eigenverbrauchsquotePct: metricRange(
        houses.map((h) => h.eigenverbrauchsquotePct)
      ),
      autarkiePct: metricRange(houses.map((h) => h.autarkiePct)),
      netzbezugKwh: metricRange(houses.map((h) => h.netzbezugKwh)),
      einspeisungKwh: metricRange(houses.map((h) => h.einspeisungKwh)),
      technicalSpeichergrenzeKwh: metricRange(
        houses.map((h) => h.technicalSpeichergrenzeKwh)
      ),
    },
    conclusionParagraphs: buildEngineeringConclusion({
      cohortSize: houses.length,
      sizeUnchangedCount,
    }),
    houses: houses.slice(),
  };
}
