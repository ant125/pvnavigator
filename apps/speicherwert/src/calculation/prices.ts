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

/** Far below a hundredth of a cent (1e-4 EUR), far above float noise (~1e-17 EUR). */
const ROUND_TRIP_TOLERANCE_EUR = 1e-12;

/**
 * Entered prices (ct/kWh) of a stored pricing, from its assumptions: the
 * inverse of {@link toEurPerKwh} for the flow's tariff shape (one import
 * price, one feed-in segment over operating years 1–15). A stored value must
 * equal a whole hundredth of a cent up to the float noise of the division
 * (32.55 / 100 is stored as 0.32549999999999996; 0.3255 is the same price).
 * Null when the assumptions have another shape or another value; the caller
 * must then fail visibly instead of showing other prices.
 */
export function pricesFromAssumptions(assumptions: unknown): PriceInput | null {
  if (!assumptions || typeof assumptions !== "object") return null;
  const { importTariff, feedInTariff } = assumptions as {
    importTariff?: { grossVariablePriceEurPerKwh?: unknown };
    feedInTariff?: { segments?: unknown };
  };
  const importEur = importTariff?.grossVariablePriceEurPerKwh;
  const segments = feedInTariff?.segments;
  if (typeof importEur !== "number" || !Array.isArray(segments) || segments.length !== 1) return null;
  const segment = segments[0] as { fromOperatingYear?: unknown; toOperatingYear?: unknown; eurPerKwh?: unknown };
  if (segment?.fromOperatingYear !== 1 || segment.toOperatingYear !== 15 || typeof segment.eurPerKwh !== "number") {
    return null;
  }
  const toCt = (eur: number) => Math.round(eur * 10_000) / 100;
  const importCt = toCt(importEur);
  const feedInCt = toCt(segment.eurPerKwh);
  const same = (ct: number, eur: number) => Math.abs(toEurPerKwh(ct) - eur) <= ROUND_TRIP_TOLERANCE_EUR;
  if (!same(importCt, importEur) || !same(feedInCt, segment.eurPerKwh)) return null;
  const valid = validatePrices({ importCtPerKwh: importCt, feedInCtPerKwh: feedInCt });
  return valid.ok ? valid.prices : null;
}
