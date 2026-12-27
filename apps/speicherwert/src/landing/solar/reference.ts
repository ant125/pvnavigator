/**
 * Reference simulation of the landing page: typed access to the frozen dataset
 * and pricing of its meter ledger.
 *
 * The dataset (`reference/referenceDataset.json`) is produced by
 * `research/speicherwert-landing-reference/generate.ts` with the unmodified
 * engine (battery model 1.3.1). It holds the physical meter ledger only. All
 * euro amounts are computed here by `@energy-economics/core`
 * (`calculateStorageBenefitScenarios`, `benefitHorizonTotals`): the same
 * functions the product runs. This module is a thin adapter, not a second
 * financial model, and it never imports physics, so it is safe for the
 * browser. Changing prices re-prices the stored ledger; no simulation runs.
 */
import {
  PRICE_GROWTH_SCENARIOS_V1,
  benefitHorizonTotals,
  calculateStorageBenefitScenarios,
  type BenefitLedger,
  type BenefitResult,
} from "@energy-economics/core";

import dataset from "./reference/referenceDataset.json";

export type ReferenceDataset = {
  kind: "speicherwert-landing-reference/v1";
  system: {
    locationLabel: string;
    latitude: number;
    longitude: number;
    pvSystemKwP: number;
    tiltDeg: number;
    azimuthDeg: number;
    annualConsumptionKwh: number;
    backupReserveKwh: number;
  };
  prices: { importCtPerKwh: number; feedInCtPerKwh: number };
  versions: Record<string, string | null>;
  weatherYears: number[];
  weatherSource: { mode: string; pvgisRequests?: number; responsesSha256?: string };
  sizing: {
    minimumFullCyclesPerYear: number;
    planningRemainingFraction: number;
    technicalBoundaryKwh: number;
    planningCapacityKwh: number;
    sweepKwh: number[];
    fullCyclesBySize: number[];
  };
  baseline: { meanPvYieldKwh: number; meanGridImportKwh: number; meanGridExportKwh: number };
  ledger: {
    capacitiesKwh: number[];
    operatingYears: number[];
    avoidedImportKwh: number[][];
    lostExportKwh: number[][];
  };
  day: {
    date: string;
    weatherYear: number;
    capacityKwh: number;
    selection: string;
    unit: string;
    hours: { pvKwh: number; loadKwh: number; batteryChargeKwh: number; batteryDischargeKwh: number }[];
  };
};

export const REFERENCE = dataset as unknown as ReferenceDataset;

export const periods = [10, 15] as const;
/** Customer price-growth scenarios in percent, ascending (1, 2, 3). From the economics engine's scenario set. */
export const rates = [...PRICE_GROWTH_SCENARIOS_V1].map((s) => Math.round(s.annualGrowth * 100)).sort((a, b) => a - b) as readonly number[];
export const DEFAULT_RATE = Math.round(PRICE_GROWTH_SCENARIOS_V1.find((s) => s.isDefault)!.annualGrowth * 100);

export type Period = (typeof periods)[number];

/**
 * Model facts the demo displays. Computed on the server (`solarFacts.ts`) and
 * passed in as props: the simulation packages must not enter the client bundle.
 */
export type DemoFacts = {
  sizeCount: number;
  minKwh: number;
  maxKwh: number;
  weatherYearCount: number;
  firstWeatherYear: number;
  lastWeatherYear: number;
  ageingAfter10Pct: number;
  ageingAfter15Pct: number;
};
/** Prices as entered by the visitor: ct/kWh. */
export type Prices = { buy: number; feed: number };

export const initialPrices: Prices = { buy: REFERENCE.prices.importCtPerKwh, feed: REFERENCE.prices.feedInCtPerKwh };
export const PLANNING_KWH = REFERENCE.sizing.planningCapacityKwh;
export const capacitiesKwh: readonly number[] = REFERENCE.ledger.capacitiesKwh;

export const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
/** Whole euros with sign, German formatting. */
export const signed = (n: number) => {
  const rounded = Math.round(n);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${nf.format(Math.abs(rounded))} €`;
};

let ledgerCache: BenefitLedger | null = null;
/** The stored ledger in the structural shape the economics package reads. */
export function referenceLedger(): BenefitLedger {
  if (ledgerCache) return ledgerCache;
  const { capacitiesKwh: caps, operatingYears, avoidedImportKwh, lostExportKwh } = REFERENCE.ledger;
  ledgerCache = {
    results: caps.flatMap((nominalCapacityKwh, i) =>
      operatingYears.map((operatingYear, j) => ({
        nominalCapacityKwh,
        operatingYear,
        mean: { avoidedImportKwh: avoidedImportKwh[i][j], lostExportKwh: lostExportKwh[i][j] },
      })),
    ),
  };
  return ledgerCache;
}

export type PricedReference = ReadonlyMap<number, BenefitResult>;

const pricedCache = new Map<string, PricedReference>();

/**
 * Prices the stored ledger for all three growth scenarios. Prices in ct/kWh;
 * the feed-in tariff is constant over the 15 operating years. Cached per
 * price pair; throws the economics package's input error for invalid prices.
 */
export function priceReference(prices: Prices): PricedReference {
  const key = `${prices.buy}|${prices.feed}`;
  const cached = pricedCache.get(key);
  if (cached) return cached;
  const results = calculateStorageBenefitScenarios(referenceLedger(), {
    importTariff: { grossVariablePriceEurPerKwh: prices.buy / 100 },
    feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: prices.feed / 100 }] },
  });
  const byRate = new Map<number, BenefitResult>(results.map((r) => [Math.round(r.annualPriceGrowth * 100), r]));
  if (pricedCache.size > 50) pricedCache.clear();
  pricedCache.set(key, byRate);
  return byRate;
}

export type HorizonAmounts = {
  /** Avoided grid import over the horizon, kWh. */
  avoidedGrid: number;
  /** Feed-in no longer exported over the horizon, kWh. */
  lostExport: number;
  /** Avoided import cost, EUR. */
  saved: number;
  /** Lost feed-in revenue, EUR. */
  lost: number;
  /** Cumulative benefit K_T, EUR. */
  benefit: number;
};

/** Totals of one capacity over operating years 1…`period` in one growth scenario. */
export function amounts(priced: PricedReference, capacityKwh: number, period: Period, rate: number): HorizonAmounts {
  const result = priced.get(rate);
  const capacity = result?.capacities.find((c) => c.nominalCapacityKwh === capacityKwh);
  if (!capacity) throw new Error(`No reference result for ${capacityKwh} kWh at ${rate} %`);
  const totals = benefitHorizonTotals(capacity, period);
  return {
    avoidedGrid: totals.avoidedImportKwh,
    lostExport: totals.lostExportKwh,
    saved: totals.avoidedImportCostEur,
    lost: totals.lostFeedInRevenueEur,
    benefit: totals.benefitEur,
  };
}

/** The headline of the example: planning capacity, default growth, default prices. */
export function headlineAmounts(): Record<Period, HorizonAmounts> {
  const priced = priceReference(initialPrices);
  return { 10: amounts(priced, PLANNING_KWH, 10, DEFAULT_RATE), 15: amounts(priced, PLANNING_KWH, 15, DEFAULT_RATE) };
}

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
/** "20. Juni, Wetterjahr 2012" from the ISO date of the stored day. */
export function dayLabel(day: ReferenceDataset["day"]): string {
  const [, month, dayOfMonth] = day.date.split("-").map(Number);
  return `${dayOfMonth}. ${MONTHS[month - 1]}, Wetterjahr ${day.weatherYear}`;
}
