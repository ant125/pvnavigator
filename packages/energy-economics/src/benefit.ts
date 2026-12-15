/**
 * Financial storage benefit from the B6 meter ledger (pure, synchronous).
 *
 *   B_t(C) = ΔI_t(C) · p_t − ΔE_t(C) · f_t
 *   K_10(C) = Σ_{t=1..10} B_t(C),   K_15(C) = Σ_{t=1..15} B_t(C)
 *
 * ΔI = avoided grid import, ΔE = lost feed-in, both the equally weighted
 * weather-year means against the corrected 0 kWh baseline. Signs are kept:
 * ΔI or ΔE may be negative (e.g. standby when no discharge is possible) and
 * the benefit may be negative; nothing is clamped. Battery losses, standby
 * and ΔSoC are already inside the meter flows and are not subtracted again.
 * No discounting (Barwert), purchase costs, official tariff lookup or
 * Solarspitzengesetz.
 *
 * This module never imports physics: it reads the ledger through the
 * structural type below, so the same ledger can be re-priced any number of
 * times without a new simulation.
 */
import {
  PRICE_GROWTH_SCENARIOS_V1,
  EconomicsInputError,
  importPriceForOperatingYear,
  validateAnnualGrowth,
  validateImportTariff,
  type ImportTariff,
  type PriceGrowthScenario,
} from "./pricePath";
import { resolveFeedInTariffs, type FeedInTariffSchedule } from "./feedInSchedule";

/** Locked benefit horizon: operating years 1–15; totals after 10 and 15 years. */
export const BENEFIT_OPERATING_YEARS: readonly number[] = Array.from({ length: 15 }, (_, i) => i + 1);
export const CUMULATIVE_HORIZONS_YEARS = [10, 15] as const;
export const BENEFIT_METHOD_REGISTRY_ID = "speicherwert-cumulative-benefit-10-15-v1" as const;

/** Subset of the B6 `OperatingYearSimulationResult` used by economics. */
export type BenefitLedger = {
  results: ReadonlyArray<{
    nominalCapacityKwh: number;
    operatingYear: number;
    mean: { avoidedImportKwh: number; lostExportKwh: number };
  }>;
};

export type AnnualBenefit = {
  operatingYear: number;
  importPriceEurPerKwh: number;
  feedInTariffEurPerKwh: number;
  avoidedImportKwh: number;
  lostExportKwh: number;
  /** ΔI · p_t (signed). */
  avoidedImportCostEur: number;
  /** ΔE · f_t (signed). */
  lostFeedInRevenueEur: number;
  /** B_t (signed). */
  benefitEur: number;
  /** Σ_{τ ≤ t} B_τ. */
  cumulativeBenefitEur: number;
};

export type CapacityBenefit = {
  nominalCapacityKwh: number;
  annual: AnnualBenefit[];
  cumulativeBenefit10Eur: number;
  cumulativeBenefit15Eur: number;
};

export type BenefitResult = {
  annualPriceGrowth: number;
  priceGrowthScenarioId: string | null;
  isDefaultScenario: boolean;
  importTariff: ImportTariff;
  /** In ledger order of first appearance. */
  capacities: CapacityBenefit[];
};

export type BenefitInput = {
  importTariff: ImportTariff;
  annualPriceGrowth: number;
  feedInTariff: FeedInTariffSchedule;
};

type LedgerByCapacity = Map<number, Map<number, { avoidedImportKwh: number; lostExportKwh: number }>>;

function indexLedger(ledger: BenefitLedger): LedgerByCapacity {
  if (!ledger || !Array.isArray(ledger.results) || ledger.results.length === 0) {
    throw new EconomicsInputError("Ledger has no results");
  }
  const byCapacity: LedgerByCapacity = new Map();
  for (const row of ledger.results) {
    const c = row.nominalCapacityKwh;
    const t = row.operatingYear;
    const { avoidedImportKwh, lostExportKwh } = row.mean ?? ({} as never);
    if (!Number.isFinite(c) || c <= 0) {
      throw new EconomicsInputError(`Invalid nominal capacity ${c}`);
    }
    if (!Number.isFinite(avoidedImportKwh) || !Number.isFinite(lostExportKwh)) {
      throw new EconomicsInputError(`Ledger row ${c} kWh / year ${t} is not finite`);
    }
    const years = byCapacity.get(c) ?? new Map();
    if (years.has(t)) {
      throw new EconomicsInputError(`Ledger row ${c} kWh / year ${t} appears twice`);
    }
    years.set(t, { avoidedImportKwh, lostExportKwh });
    byCapacity.set(c, years);
  }
  for (const [c, years] of byCapacity) {
    for (const t of BENEFIT_OPERATING_YEARS) {
      if (!years.has(t)) {
        throw new EconomicsInputError(`Ledger is missing operating year ${t} for ${c} kWh`);
      }
    }
    if (years.size !== BENEFIT_OPERATING_YEARS.length) {
      throw new EconomicsInputError(`Ledger for ${c} kWh has operating years outside 1–15`);
    }
  }
  return byCapacity;
}

export function calculateStorageBenefit(
  ledger: BenefitLedger,
  input: BenefitInput,
  scenario?: PriceGrowthScenario,
): BenefitResult {
  validateImportTariff(input.importTariff);
  const g = validateAnnualGrowth(input.annualPriceGrowth);
  const feedIn = resolveFeedInTariffs(input.feedInTariff, BENEFIT_OPERATING_YEARS);
  const byCapacity = indexLedger(ledger);

  const capacities: CapacityBenefit[] = [];
  for (const [nominalCapacityKwh, years] of byCapacity) {
    const annual: AnnualBenefit[] = [];
    let cumulative = 0;
    let k10 = Number.NaN;
    for (const t of BENEFIT_OPERATING_YEARS) {
      const { avoidedImportKwh, lostExportKwh } = years.get(t)!;
      const importPriceEurPerKwh = importPriceForOperatingYear(input.importTariff, g, t);
      const feedInTariffEurPerKwh = feedIn.get(t)!;
      const avoidedImportCostEur = avoidedImportKwh * importPriceEurPerKwh;
      const lostFeedInRevenueEur = lostExportKwh * feedInTariffEurPerKwh;
      const benefitEur = avoidedImportCostEur - lostFeedInRevenueEur;
      cumulative += benefitEur;
      if (t === 10) k10 = cumulative;
      annual.push({
        operatingYear: t,
        importPriceEurPerKwh,
        feedInTariffEurPerKwh,
        avoidedImportKwh,
        lostExportKwh,
        avoidedImportCostEur,
        lostFeedInRevenueEur,
        benefitEur,
        cumulativeBenefitEur: cumulative,
      });
    }
    capacities.push({
      nominalCapacityKwh,
      annual,
      cumulativeBenefit10Eur: k10,
      cumulativeBenefit15Eur: cumulative,
    });
  }
  return {
    annualPriceGrowth: g,
    priceGrowthScenarioId: scenario?.id ?? null,
    isDefaultScenario: scenario?.isDefault ?? false,
    importTariff: { grossVariablePriceEurPerKwh: input.importTariff.grossVariablePriceEurPerKwh },
    capacities,
  };
}

/** The customer scenario set: 2 % (default), 1 %, 3 % — same ledger, no physics. */
export function calculateStorageBenefitScenarios(
  ledger: BenefitLedger,
  input: Omit<BenefitInput, "annualPriceGrowth">,
  scenarios: readonly PriceGrowthScenario[] = PRICE_GROWTH_SCENARIOS_V1,
): BenefitResult[] {
  return scenarios.map((scenario) =>
    calculateStorageBenefit(ledger, { ...input, annualPriceGrowth: scenario.annualGrowth }, scenario),
  );
}

/** Totals of one capacity over operating years 1…T (display horizons 10 and 15). */
export type BenefitHorizonTotals = {
  lastOperatingYear: number;
  /** Σ B_t = cumulative benefit at T (equals cumulativeBenefit10Eur / …15Eur). */
  benefitEur: number;
  avoidedImportCostEur: number;
  lostFeedInRevenueEur: number;
  avoidedImportKwh: number;
  lostExportKwh: number;
};

/**
 * Sums the annual values of one priced capacity over operating years 1…T,
 * in operating-year order (same order as the cumulative benefit). Requires
 * years 1…T to be present exactly once; nothing is rounded.
 */
export function benefitHorizonTotals(capacity: CapacityBenefit, lastOperatingYear: number): BenefitHorizonTotals {
  if (!Number.isInteger(lastOperatingYear) || lastOperatingYear < 1 || lastOperatingYear > BENEFIT_OPERATING_YEARS.length) {
    throw new EconomicsInputError(`Horizon ${lastOperatingYear} is outside operating years 1–${BENEFIT_OPERATING_YEARS.length}`);
  }
  const totals: BenefitHorizonTotals = {
    lastOperatingYear,
    benefitEur: 0,
    avoidedImportCostEur: 0,
    lostFeedInRevenueEur: 0,
    avoidedImportKwh: 0,
    lostExportKwh: 0,
  };
  for (let t = 1; t <= lastOperatingYear; t += 1) {
    const year = capacity.annual[t - 1];
    if (!year || year.operatingYear !== t) {
      throw new EconomicsInputError(`${capacity.nominalCapacityKwh} kWh: operating year ${t} missing or out of order`);
    }
    totals.benefitEur += year.benefitEur;
    totals.avoidedImportCostEur += year.avoidedImportCostEur;
    totals.lostFeedInRevenueEur += year.lostFeedInRevenueEur;
    totals.avoidedImportKwh += year.avoidedImportKwh;
    totals.lostExportKwh += year.lostExportKwh;
  }
  return totals;
}
