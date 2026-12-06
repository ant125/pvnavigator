/**
 * BDEW H25 quarter-hour year assembly (Phase 4B).
 *
 * Native source is H25 at 96 slots/day. Calendar remap matches the current
 * hourly production path: Sunday → FT template, Saturday → SA, other days → WT.
 * Weekday public holidays are not remapped.
 *
 * Dynamisierung is opt-in at this package (`dynamisierungApplied: true`).
 * Omitting the option keeps the undynamized templates — the library default.
 * SPEICHERGRENZE product default is separate: new calculations select
 * `h25-dynamized-v1` via householdLoadPipelineFromOption / buildHouseholdLoadForPipeline.
 */

import {
  classifyBdewDayTypeEuropeBerlin,
  iterateBdewProfileDays,
  type BdewDayType,
} from "./bdewCalendar";
import {
  BDEW_H25_SLOTS_PER_DAY,
  BDEW_H25_SOURCE,
  BDEW_H25_STEPS_PER_NON_LEAP_YEAR,
  BDEW_H25_TEMPLATES,
  type BdewH25SourceDayType,
} from "./bdew_h25_quarter_hour";
import {
  applyBdewH25DynamizationToDay,
  roundToDecimalPlaces,
} from "./h25Dynamization";

export {
  BDEW_H25_REFERENCE_ANNUAL_KWH,
  BDEW_H25_REFERENCE_CALENDAR_YEAR,
  BDEW_H25_SLOT_LABELS,
  BDEW_H25_SLOTS_PER_DAY,
  BDEW_H25_SOURCE,
  BDEW_H25_STEPS_PER_NON_LEAP_YEAR,
  BDEW_H25_TEMPLATES,
} from "./bdew_h25_quarter_hour";
export type { BdewH25SourceDayType } from "./bdew_h25_quarter_hour";

/**
 * Map calendar WD/SA/SU onto H25 source columns.
 * Sunday uses FT (not a public-holiday calendar). Weekday holidays stay WT.
 */
export function h25SourceDayTypeFromCalendar(
  dayType: BdewDayType
): BdewH25SourceDayType {
  if (dayType === "SA") return "SA";
  if (dayType === "SU") return "FT";
  return "WT";
}

/**
 * Opt-in for the H25 Dynamisierung pipeline.
 * Omitted or `false` keeps the historical undynamized weights.
 */
export type BdewH25QuarterHourOptions = {
  dynamisierungApplied?: boolean;
};

function templateFor(month: number, sourceType: BdewH25SourceDayType): readonly number[] {
  const monthTemplates = BDEW_H25_TEMPLATES[month];
  if (!monthTemplates) {
    throw new Error(`Missing BDEW H25 templates for month ${month}`);
  }
  const block = monthTemplates[sourceType];
  if (!block || block.length !== BDEW_H25_SLOTS_PER_DAY) {
    throw new Error(
      `Missing BDEW H25 template ${month}:${sourceType} (len ${block?.length})`
    );
  }
  return block;
}

/**
 * Recover one published H25 cell (3 decimal places, 1 GWh reference kWh)
 * from a production template slot.
 *
 * The generator multiplies every XLSX cell by
 * `BDEW_H25_SOURCE.scaleAppliedToMatchReferenceYear` so calendar 2025 sums
 * to 1e6 kWh. Dividing that factor back out and snapping to 3 decimals
 * restores the XLSX value (max residual across all templates is ~1e-14).
 * Dynamisierung must use these cells so the BDEW 3-decimal rounding is not
 * applied to the pre-scaled production numbers.
 */
export function h25XlsxReferenceKwhFromProductionTemplate(scaledKwh: number): number {
  if (!Number.isFinite(scaledKwh) || scaledKwh < 0) {
    throw new Error("h25XlsxReferenceKwhFromProductionTemplate: invalid scaled value");
  }
  return roundToDecimalPlaces(
    scaledKwh / BDEW_H25_SOURCE.scaleAppliedToMatchReferenceYear,
    3
  );
}

function assertYearLength(weights: number[]): number[] {
  if (weights.length !== BDEW_H25_STEPS_PER_NON_LEAP_YEAR) {
    throw new Error(
      `Expected ${BDEW_H25_STEPS_PER_NON_LEAP_YEAR} H25 weights, got ${weights.length}`
    );
  }
  return weights;
}

/**
 * Opt-in year on the XLSX reference scale:
 * calendar remap → undo production pre-scale → Dynamisierung (4/3 NK).
 * No customer annual normalisation here.
 */
function buildDynamizedH25QuarterHourWeightsForYear(year: number): number[] {
  const weights: number[] = [];
  let modelDayIndex = 0;
  for (const { month, day } of iterateBdewProfileDays(year)) {
    modelDayIndex += 1;
    const calendarType = classifyBdewDayTypeEuropeBerlin(year, month, day);
    const sourceType = h25SourceDayTypeFromCalendar(calendarType);
    const scaledDay = templateFor(month, sourceType);
    const referenceDay = new Array<number>(BDEW_H25_SLOTS_PER_DAY);
    for (let i = 0; i < BDEW_H25_SLOTS_PER_DAY; i++) {
      referenceDay[i] = h25XlsxReferenceKwhFromProductionTemplate(scaledDay[i]);
    }
    weights.push(...applyBdewH25DynamizationToDay(referenceDay, modelDayIndex));
  }
  return assertYearLength(weights);
}

/**
 * H25 quarter-hour weights for `year` (35040 steps, Feb 29 skipped).
 *
 * Library default (`dynamisierungApplied` omitted or false): templates
 * already scaled so calendar 2025 sums to 1e6 kWh. Other years differ
 * slightly with the weekday mix.
 *
 * Opt-in: XLSX reference cells, then BDEW Dynamisierung. Sum is no longer 1e6.
 */
export function buildBdewH25QuarterHourWeightsForYear(
  year: number,
  options?: BdewH25QuarterHourOptions
): number[] {
  if (!Number.isInteger(year)) {
    throw new Error("year must be an integer");
  }
  if (options?.dynamisierungApplied === true) {
    return buildDynamizedH25QuarterHourWeightsForYear(year);
  }
  const weights: number[] = [];
  for (const { month, day } of iterateBdewProfileDays(year)) {
    const calendarType = classifyBdewDayTypeEuropeBerlin(year, month, day);
    const sourceType = h25SourceDayTypeFromCalendar(calendarType);
    weights.push(...templateFor(month, sourceType));
  }
  return assertYearLength(weights);
}

/**
 * H25 quarter-hour household load (35040 steps) scaled to `annualKWh`.
 *
 * Scaling uses the actual remapped-year sum (not a second 1 GWh factor),
 * so `sum(result) === annualKWh` within floating-point error.
 * Customer values are not rounded to 3 decimal places.
 *
 * Library default omits Dynamisierung. Pass `{ dynamisierungApplied: true }`
 * to dynamize on the XLSX reference scale before this normalisation.
 * SPEICHERGRENZE product callers pass that flag when the stored pipeline is
 * `h25-dynamized-v1`.
 */
export function createUserLoadProfile15MinForYear(
  annualKWh: number,
  year: number,
  options?: BdewH25QuarterHourOptions
): number[] {
  if (!Number.isFinite(annualKWh) || annualKWh <= 0) {
    throw new Error("annualKWh must be a positive finite number");
  }
  const weights = buildBdewH25QuarterHourWeightsForYear(year, options);
  let actualWeightSum = 0;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i];
    if (!Number.isFinite(w) || w < 0) {
      throw new Error(`BDEW H25 weight at index ${i} is invalid`);
    }
    actualWeightSum += w;
  }
  if (!(actualWeightSum > 0) || !Number.isFinite(actualWeightSum)) {
    throw new Error("BDEW H25 weight sum must be a positive finite number");
  }
  const scaleFactor = annualKWh / actualWeightSum;
  return weights.map((w) => w * scaleFactor);
}

/** Sum four consecutive quarter-hour kWh values into 8760 hourly kWh. */
export function aggregateQuarterHoursToHourly(quarterHourKwh: number[]): number[] {
  if (quarterHourKwh.length !== BDEW_H25_STEPS_PER_NON_LEAP_YEAR) {
    throw new Error(
      `Expected ${BDEW_H25_STEPS_PER_NON_LEAP_YEAR} quarter-hour values, got ${quarterHourKwh.length}`
    );
  }
  const hourly = new Array<number>(8760);
  for (let h = 0; h < 8760; h++) {
    const i = h * 4;
    hourly[h] =
      quarterHourKwh[i] +
      quarterHourKwh[i + 1] +
      quarterHourKwh[i + 2] +
      quarterHourKwh[i + 3];
  }
  return hourly;
}
