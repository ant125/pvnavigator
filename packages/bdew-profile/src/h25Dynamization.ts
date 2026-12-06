/**
 * Isolated BDEW H25 Dynamisierung helpers (Phase 2).
 *
 * Official source: BDEW Anwendungshilfe „Hinweise zu den aktualisierten
 * Standardlastprofilen Strom“ (17.03.2025), §2.1 H25 — same Dynamisierungs-
 * funktion as VDEW M-32/99 §8.2 / M-05/2000 Schritt 4b.
 *
 * Library H25 assembly stays undynamized unless the caller passes
 * `{ dynamisierungApplied: true }` to the H25 year builders.
 * SPEICHERGRENZE product default applies Dynamisierung through its own
 * householdLoadPipeline token, not through this package default.
 *
 * Rounding (AWH §2.1):
 *   - Dynamisierungsfaktor → 4 Nachkommastellen (empfohlen)
 *   - dynamisierter Profilwert → 3 Nachkommastellen
 *
 * Values must be on the 1 GWh / 1e6 kWh reference scale before customer
 * annual normalisation (Phase 3+).
 */

import { iterateBdewProfileDays } from "./bdewCalendar";
import { BDEW_H25_SLOTS_PER_DAY } from "./bdew_h25_quarter_hour";

/** Quartic coefficients of F(t), highest power first. */
export const BDEW_H25_DYNAMIZATION_COEFFICIENTS = [
  -3.92e-10,
  3.2e-7,
  -7.02e-5,
  2.1e-3,
  1.24,
] as const;

/**
 * Modellentscheidung (nicht als bestätigte BDEW-Sonderregel ausweisen):
 *
 * SPEICHERGRENZE uses a fixed 365-day / 35 040-step year and omits 29 February
 * in leap years. Dynamisierung therefore takes a **model day index** `t` in
 * `1…365` (sequential civil days on that grid), not necessarily the calendar
 * day-of-year when the calendar year is a leap year (where BDEW/VDEW allow
 * `t` up to 366).
 *
 * In non-leap years model index ≡ calendar day-of-year.
 * Resolution of leap-year `t` against official AWH wording is deferred to
 * Phase 3+.
 */
export const BDEW_H25_DYNAMIZATION_LEAP_YEAR_MODEL_NOTE =
  "SPEICHERGRENZE uses model day index t∈[1,365] on the fixed non-leap profile grid (29 Feb omitted). This is a local model decision for leap years, not a confirmed BDEW special rule. Official VDEW text allows t up to 366 on a full calendar year." as const;

export function roundToDecimalPlaces(value: number, places: number): number {
  if (!Number.isFinite(value)) {
    throw new Error("roundToDecimalPlaces: value must be finite");
  }
  if (!Number.isInteger(places) || places < 0) {
    throw new Error("roundToDecimalPlaces: places must be a non-negative integer");
  }
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/**
 * Unrounded Dynamisierungsfaktor F(t).
 * `t` is the day index (model: 1…365; official calendar years may use 366).
 */
export function bdewH25DynamizationFactorRaw(t: number): number {
  if (!Number.isFinite(t)) {
    throw new Error("bdewH25DynamizationFactorRaw: t must be finite");
  }
  const [a, b, c, d, e] = BDEW_H25_DYNAMIZATION_COEFFICIENTS;
  return a * t ** 4 + b * t ** 3 + c * t ** 2 + d * t + e;
}

/**
 * Dynamisierungsfaktor rounded to 4 decimal places (AWH recommendation).
 */
export function bdewH25DynamizationFactorRounded(t: number): number {
  return roundToDecimalPlaces(bdewH25DynamizationFactorRaw(t), 4);
}

/**
 * Model day index `t` ∈ [1, 365] for the SPEICHERGRENZE non-leap profile grid.
 *
 * Iterates the same days as `iterateBdewProfileDays` (skips 29 Feb in leap
 * years). See {@link BDEW_H25_DYNAMIZATION_LEAP_YEAR_MODEL_NOTE}.
 */
export function h25ModelDayIndex(
  year: number,
  month: number,
  day: number
): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error("h25ModelDayIndex: year, month, day must be integers");
  }
  let index = 0;
  for (const d of iterateBdewProfileDays(year)) {
    index += 1;
    if (d.month === month && d.day === day) {
      return index;
    }
  }
  throw new Error(
    `h25ModelDayIndex: ${year}-${month}-${day} is not on the 365-day profile grid`
  );
}

/**
 * Apply H25 Dynamisierung to one day's 96 quarter-hour values on the
 * **1 GWh reference scale**. Each result is rounded to 3 decimal places.
 *
 * Does not normalise to customer annual kWh — that remains a later step.
 */
export function applyBdewH25DynamizationToDay(
  quarterHourValuesOn1GWhScale: readonly number[],
  modelDayIndex: number
): number[] {
  if (quarterHourValuesOn1GWhScale.length !== BDEW_H25_SLOTS_PER_DAY) {
    throw new Error(
      `applyBdewH25DynamizationToDay: expected ${BDEW_H25_SLOTS_PER_DAY} slots, got ${quarterHourValuesOn1GWhScale.length}`
    );
  }
  if (
    !Number.isInteger(modelDayIndex) ||
    modelDayIndex < 1 ||
    modelDayIndex > 365
  ) {
    throw new Error(
      "applyBdewH25DynamizationToDay: modelDayIndex must be an integer in 1…365 (see leap-year model note)"
    );
  }

  const factor = bdewH25DynamizationFactorRounded(modelDayIndex);
  const out = new Array<number>(BDEW_H25_SLOTS_PER_DAY);
  for (let i = 0; i < BDEW_H25_SLOTS_PER_DAY; i++) {
    const x0 = quarterHourValuesOn1GWhScale[i];
    if (!Number.isFinite(x0) || x0 < 0) {
      throw new Error(
        `applyBdewH25DynamizationToDay: invalid reference value at slot ${i}`
      );
    }
    const dyn = roundToDecimalPlaces(x0 * factor, 3);
    if (!Number.isFinite(dyn) || dyn < 0) {
      throw new Error(
        `applyBdewH25DynamizationToDay: invalid dynamized value at slot ${i}`
      );
    }
    out[i] = dyn;
  }
  return out;
}
