/**
 * Design data of the landing page's example result. These numbers are
 * illustrative only. They come from no simulation, no stored calculation and
 * no price source, and must never be shown without the label below.
 *
 * Terminology follows the implemented model (docs/internal/speicherwert-model.md §7):
 * the benefit is the cumulative, undiscounted `K_10` / `K_15` against the same
 * PV system without storage; purchase, installation and maintenance costs are
 * not part of it. The landing page does no economic calculation of its own:
 * the only arithmetic is the difference of two adjacent table rows.
 */
export type ExampleRow = {
  capacityKwh: number;
  /** Cumulative benefit after 10 years, EUR. */
  benefit10Eur: number;
  /** Cumulative benefit after 15 years, EUR. */
  benefit15Eur: number;
};

/** Contiguous 1 kWh steps, ascending (guarded by a test). */
export const EXAMPLE_ROWS: readonly ExampleRow[] = [
  { capacityKwh: 6, benefit10Eur: 4100, benefit15Eur: 6400 },
  { capacityKwh: 7, benefit10Eur: 4500, benefit15Eur: 7050 },
  { capacityKwh: 8, benefit10Eur: 4800, benefit15Eur: 7500 },
  { capacityKwh: 9, benefit10Eur: 5100, benefit15Eur: 7950 },
  { capacityKwh: 10, benefit10Eur: 5300, benefit15Eur: 8250 },
  { capacityKwh: 11, benefit10Eur: 5450, benefit15Eur: 8500 },
  { capacityKwh: 12, benefit10Eur: 5550, benefit15Eur: 8650 },
];

export const EXAMPLE_DEFAULT_CAPACITY_KWH = 8;
export const EXAMPLE_MIN_KWH = EXAMPLE_ROWS[0].capacityKwh;
export const EXAMPLE_MAX_KWH = EXAMPLE_ROWS[EXAMPLE_ROWS.length - 1].capacityKwh;

export const EXAMPLE_LABEL = "Illustrative Beispielwerte. Keine individuelle Berechnung.";
export const EXAMPLE_LIMITATION =
  "Ohne Abzinsung und ohne Abzug der Anschaffungs-, Installations- und Wartungskosten.";

/** Row of a capacity of the table; null for anything else (including NaN and fractions). */
export function exampleRow(capacityKwh: number): ExampleRow | null {
  return EXAMPLE_ROWS.find((row) => row.capacityKwh === capacityKwh) ?? null;
}

/** Nearest table capacity inside the range; used for slider input. */
export function clampExampleCapacity(value: number): number {
  if (!Number.isFinite(value)) return EXAMPLE_DEFAULT_CAPACITY_KWH;
  return Math.min(EXAMPLE_MAX_KWH, Math.max(EXAMPLE_MIN_KWH, Math.round(value)));
}

export type MarginalBenefit = {
  fromKwh: number;
  toKwh: number;
  /** Additional cumulative benefit over 10 years, EUR. */
  extra10Eur: number;
  /** Additional cumulative benefit over 15 years, EUR. */
  extra15Eur: number;
};

/**
 * Benefit of the next table capacity minus the benefit of this one. Null at
 * the upper boundary (no next capacity) and for a capacity not in the table.
 */
export function exampleMarginalBenefit(capacityKwh: number): MarginalBenefit | null {
  const index = EXAMPLE_ROWS.findIndex((row) => row.capacityKwh === capacityKwh);
  if (index < 0 || index >= EXAMPLE_ROWS.length - 1) return null;
  const from = EXAMPLE_ROWS[index];
  const to = EXAMPLE_ROWS[index + 1];
  return {
    fromKwh: from.capacityKwh,
    toKwh: to.capacityKwh,
    extra10Eur: to.benefit10Eur - from.benefit10Eur,
    extra15Eur: to.benefit15Eur - from.benefit15Eur,
  };
}
