/**
 * Explicit feed-in remuneration schedule f_t (€/kWh) per operating year.
 *
 * B8 takes the schedule as input only. Official tariff lookup (BNetzA / EEG),
 * end-of-EEG rules and the Solarspitzengesetz are out of scope. Every
 * operating year that is evaluated must be covered by exactly one segment;
 * gaps and overlaps fail explicitly (no default value).
 */
import { EconomicsInputError, assertOperatingYear } from "./pricePath";

export type FeedInTariffSegment = {
  /** First operating year of the segment (inclusive, 1-based). */
  fromOperatingYear: number;
  /** Last operating year of the segment (inclusive). */
  toOperatingYear: number;
  eurPerKwh: number;
};

export type FeedInTariffSchedule = {
  segments: readonly FeedInTariffSegment[];
};

/** Resolve f_t for each requested operating year. */
export function resolveFeedInTariffs(
  schedule: FeedInTariffSchedule,
  operatingYears: readonly number[],
): Map<number, number> {
  if (!schedule || !Array.isArray(schedule.segments) || schedule.segments.length === 0) {
    throw new EconomicsInputError("Feed-in tariff schedule has no segments");
  }
  const byYear = new Map<number, number>();
  for (const segment of schedule.segments) {
    const { fromOperatingYear: from, toOperatingYear: to, eurPerKwh } = segment;
    assertOperatingYear(from);
    assertOperatingYear(to);
    if (to < from) {
      throw new EconomicsInputError(`Feed-in segment ends before it starts (${from}–${to})`);
    }
    if (typeof eurPerKwh !== "number" || !Number.isFinite(eurPerKwh) || eurPerKwh < 0) {
      throw new EconomicsInputError(`Feed-in tariff must be finite and ≥ 0 (${from}–${to})`);
    }
    for (let t = from; t <= to; t++) {
      if (byYear.has(t)) {
        throw new EconomicsInputError(`Feed-in segments overlap in operating year ${t}`);
      }
      byYear.set(t, eurPerKwh);
    }
  }
  const resolved = new Map<number, number>();
  for (const t of operatingYears) {
    const value = byYear.get(t);
    if (value === undefined) {
      throw new EconomicsInputError(`Feed-in tariff missing for operating year ${t}`);
    }
    resolved.set(t, value);
  }
  return resolved;
}
