/**
 * Import price path for the financial storage benefit.
 *
 * p_1 = customer's gross variable import tariff (Arbeitspreis incl. VAT,
 * €/kWh) WITHOUT the fixed charge (Grundpreis). Nominal annual compounding:
 * p_t = p_1 · (1 + g)^(t − 1).
 *
 * Scenario set (owner-set, not a forecast): 2 % default, 1 % and 3 % for
 * comparison. Registry: `price-growth-nominal-2pct-default-v1`.
 */

export class EconomicsInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EconomicsInputError";
  }
}

export const PRICE_GROWTH_REGISTRY_ID = "price-growth-nominal-2pct-default-v1" as const;

export type PriceGrowthScenario = {
  id: string;
  /** Nominal annual growth rate g (0.02 = 2 %/a). */
  annualGrowth: number;
  isDefault: boolean;
};

/** Customer-facing scenario set. There is deliberately no 0 % scenario. */
export const PRICE_GROWTH_SCENARIOS_V1: readonly PriceGrowthScenario[] = [
  { id: "nominal-2pct", annualGrowth: 0.02, isDefault: true },
  { id: "nominal-1pct", annualGrowth: 0.01, isDefault: false },
  { id: "nominal-3pct", annualGrowth: 0.03, isDefault: false },
];

/**
 * Year-1 import tariff. Only the variable gross price per kWh; the fixed
 * charge is not part of the avoided cost and is rejected if supplied.
 */
export type ImportTariff = {
  grossVariablePriceEurPerKwh: number;
};

const IMPORT_TARIFF_KEYS = new Set(["grossVariablePriceEurPerKwh"]);

export function validateImportTariff(tariff: ImportTariff): number {
  if (tariff === null || typeof tariff !== "object") {
    throw new EconomicsInputError("Import tariff is missing");
  }
  for (const key of Object.keys(tariff)) {
    if (!IMPORT_TARIFF_KEYS.has(key)) {
      // e.g. a Grundpreis / fixed charge: it must never enter p_1.
      throw new EconomicsInputError(`Unsupported import tariff field: ${key}`);
    }
  }
  const p1 = tariff.grossVariablePriceEurPerKwh;
  if (typeof p1 !== "number" || !Number.isFinite(p1) || p1 < 0) {
    throw new EconomicsInputError("grossVariablePriceEurPerKwh must be finite and ≥ 0");
  }
  return p1;
}

export function validateAnnualGrowth(annualGrowth: number): number {
  if (typeof annualGrowth !== "number" || !Number.isFinite(annualGrowth) || annualGrowth <= -1) {
    throw new EconomicsInputError("annualGrowth must be finite and > −1");
  }
  return annualGrowth;
}

export function assertOperatingYear(operatingYear: number): void {
  if (!Number.isInteger(operatingYear) || operatingYear < 1) {
    throw new EconomicsInputError(`Operating year must be an integer ≥ 1, got ${operatingYear}`);
  }
}

/** p_t = p_1 · (1 + g)^(t − 1). */
export function importPriceForOperatingYear(
  tariff: ImportTariff,
  annualGrowth: number,
  operatingYear: number,
): number {
  const p1 = validateImportTariff(tariff);
  const g = validateAnnualGrowth(annualGrowth);
  assertOperatingYear(operatingYear);
  return p1 * Math.pow(1 + g, operatingYear - 1);
}
