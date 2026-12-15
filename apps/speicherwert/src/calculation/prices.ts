/**
 * Price inputs of the Speicherwert flow (ct/kWh, as the user enters them).
 * Shared by the form and the server; the server re-validates every request.
 * Bounds are input plausibility limits, not model assumptions.
 */
export type PriceInput = { importCtPerKwh: number; feedInCtPerKwh: number };

export const PRICE_LIMITS = {
  importCtPerKwh: { min: 0, minExclusive: true, max: 100 },
  feedInCtPerKwh: { min: 0, minExclusive: false, max: 100 },
} as const;

/** URL query keys (reload restores the entered prices). */
export const PRICE_QUERY = { importCtPerKwh: "strompreis", feedInCtPerKwh: "einspeisung" } as const;

export type PriceErrors = Partial<Record<keyof PriceInput, string>>;

/** Accepts "35", "35,5", "35.55" and numbers; at most two decimals. */
export function parseCt(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) return null;
  return Number(text);
}

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-9;
}

export function validatePrices(raw: { importCtPerKwh: unknown; feedInCtPerKwh: unknown }):
  | { ok: true; prices: PriceInput }
  | { ok: false; errors: PriceErrors } {
  const errors: PriceErrors = {};
  const importCt = parseCt(raw.importCtPerKwh);
  const feedInCt = parseCt(raw.feedInCtPerKwh);
  if (importCt === null || !hasAtMostTwoDecimals(importCt) || importCt <= 0 || importCt > PRICE_LIMITS.importCtPerKwh.max) {
    errors.importCtPerKwh = "Bitte einen Strompreis über 0 und bis 100 ct/kWh angeben (höchstens zwei Nachkommastellen).";
  }
  if (feedInCt === null || !hasAtMostTwoDecimals(feedInCt) || feedInCt < 0 || feedInCt > PRICE_LIMITS.feedInCtPerKwh.max) {
    errors.feedInCtPerKwh = "Bitte eine Einspeisevergütung von 0 bis 100 ct/kWh angeben (höchstens zwei Nachkommastellen).";
  }
  if (importCt === null || feedInCt === null || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, prices: { importCtPerKwh: importCt, feedInCtPerKwh: feedInCt } };
}

/** EUR/kWh for @energy-economics/core (ct / 100). */
export function toEurPerKwh(ct: number): number {
  return ct / 100;
}
