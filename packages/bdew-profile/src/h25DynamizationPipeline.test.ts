import { describe, expect, it } from "vitest";
import {
  BDEW_H25_SLOTS_PER_DAY,
  BDEW_H25_SOURCE,
  BDEW_H25_STEPS_PER_NON_LEAP_YEAR,
  BDEW_H25_TEMPLATES,
  buildBdewH25QuarterHourWeightsForYear,
  createUserLoadProfile15MinForYear,
  h25XlsxReferenceKwhFromProductionTemplate,
} from "./bdewH25QuarterHour";
import { iterateBdewProfileDays } from "./bdewCalendar";
import { h25ModelDayIndex } from "./h25Dynamization";

const DYN = { dynamisierungApplied: true as const };
const ANNUAL = 5000;
const REL = 1e-12;

function sum(values: readonly number[]): number {
  let s = 0;
  for (const v of values) s += v;
  return s;
}

function daySlice(profile: readonly number[], dayIndex0: number): number[] {
  const start = dayIndex0 * BDEW_H25_SLOTS_PER_DAY;
  return profile.slice(start, start + BDEW_H25_SLOTS_PER_DAY);
}

function monthShares(profile: readonly number[]): number[] {
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const shares: number[] = [];
  let offset = 0;
  const total = sum(profile);
  for (const days of lengths) {
    const n = days * BDEW_H25_SLOTS_PER_DAY;
    shares.push(sum(profile.slice(offset, offset + n)) / total);
    offset += n;
  }
  return shares;
}

/** Phase-1 XLSX cells and dynamized 3-NK results (1 GWh scale). */
const XLSX_DAYS = [
  {
    label: "20.06.2006",
    year: 2006,
    month: 6,
    day: 20,
    typ: "WT" as const,
    slots: [
      { index: 56, x0: 28.938, dyn: 23.477 },
      { index: 68, x0: 33.719, dyn: 27.356 },
      { index: 76, x0: 42.156, dyn: 34.201 },
      { index: 84, x0: 39.921, dyn: 32.388 },
    ],
  },
  {
    label: "20.12.2006",
    year: 2006,
    month: 12,
    day: 20,
    typ: "WT" as const,
    slots: [
      { index: 0, x0: 19.959, dyn: 24.47 },
      { index: 56, x0: 26.185, dyn: 32.103 },
      { index: 68, x0: 37.795, dyn: 46.337 },
      { index: 76, x0: 42.523, dyn: 52.133 },
      { index: 84, x0: 35.726, dyn: 43.8 },
    ],
  },
];

describe("H25 Dynamisierung pipeline (Phase 3, opt-in)", () => {
  it("1: default matches explicit false and the production templates", () => {
    for (const year of [2006, 2018, 2020]) {
      const plain = buildBdewH25QuarterHourWeightsForYear(year);
      const explicitOff = buildBdewH25QuarterHourWeightsForYear(year, {
        dynamisierungApplied: false,
      });
      const empty = buildBdewH25QuarterHourWeightsForYear(year, {});
      expect(plain).toEqual(explicitOff);
      expect(plain).toEqual(empty);

      const rebuilt: number[] = [];
      for (const { month, day } of iterateBdewProfileDays(year)) {
        const wd = new Intl.DateTimeFormat("en-US", {
          timeZone: "Europe/Berlin",
          weekday: "short",
        }).formatToParts(new Date(Date.UTC(year, month - 1, day, 12)));
        const name = wd.find((p) => p.type === "weekday")?.value;
        const typ = name === "Sat" ? "SA" : name === "Sun" ? "FT" : "WT";
        rebuilt.push(...BDEW_H25_TEMPLATES[month][typ]);
      }
      expect(plain).toEqual(rebuilt);

      const userPlain = createUserLoadProfile15MinForYear(ANNUAL, year);
      const userOff = createUserLoadProfile15MinForYear(ANNUAL, year, {
        dynamisierungApplied: false,
      });
      expect(userPlain).toEqual(userOff);
    }
    expect(BDEW_H25_SOURCE.dynamisierungApplied).toBe(false);
  });

  it("2: opt-in changes the seasonal distribution", () => {
    const off = createUserLoadProfile15MinForYear(ANNUAL, 2006);
    const on = createUserLoadProfile15MinForYear(ANNUAL, 2006, DYN);
    expect(on).not.toEqual(off);
    const shareOff = monthShares(off);
    const shareOn = monthShares(on);
    expect(shareOn[0]).toBeGreaterThan(shareOff[0]);
    expect(shareOn[5]).toBeLessThan(shareOff[5]);
    expect(shareOn[11]).toBeGreaterThan(shareOff[11]);

    const rows = shareOff.map((offShare, i) => ({
      month: i + 1,
      withoutPct: +(offShare * 100).toFixed(2),
      withPct: +(shareOn[i] * 100).toFixed(2),
      deltaPp: +((shareOn[i] - offShare) * 100).toFixed(2),
    }));
    // eslint-disable-next-line no-console
    console.log("H25 seasonal shares 2006 / 5000 kWh", rows);
  });

  it("3: 5000 kWh is conserved with and without Dynamisierung", () => {
    for (const year of [2006, 2020]) {
      for (const options of [undefined, DYN] as const) {
        const profile = createUserLoadProfile15MinForYear(ANNUAL, year, options);
        expect(Math.abs(sum(profile) - ANNUAL)).toBeLessThanOrEqual(ANNUAL * REL);
      }
    }
  });

  it("4–5: 20.06.2006 and 20.12.2006 match Original-XLSX after reference-scale Dynamisierung", () => {
    const weights = buildBdewH25QuarterHourWeightsForYear(2006, DYN);
    for (const spec of XLSX_DAYS) {
      const template = BDEW_H25_TEMPLATES[spec.month][spec.typ];
      for (const slot of spec.slots) {
        expect(h25XlsxReferenceKwhFromProductionTemplate(template[slot.index])).toBe(
          slot.x0
        );
      }
      const day = daySlice(weights, h25ModelDayIndex(spec.year, spec.month, spec.day) - 1);
      for (const slot of spec.slots) {
        expect(day[slot.index]).toBe(slot.dyn);
      }
    }
  });

  it("6: relative day shape stays within rounding tolerance", () => {
    const weights = buildBdewH25QuarterHourWeightsForYear(2006, DYN);
    for (const spec of XLSX_DAYS) {
      const raw = BDEW_H25_TEMPLATES[spec.month][spec.typ].map(
        h25XlsxReferenceKwhFromProductionTemplate
      );
      const dyn = daySlice(weights, h25ModelDayIndex(spec.year, spec.month, spec.day) - 1);
      const sumRaw = sum(raw);
      const sumDyn = sum(dyn);
      let maxAbs = 0;
      for (let i = 0; i < 96; i++) {
        maxAbs = Math.max(maxAbs, Math.abs(raw[i] / sumRaw - dyn[i] / sumDyn));
      }
      expect(maxAbs).toBeLessThan(5e-4);
    }
  });

  it("7–8: opt-in year is 35040 finite non-negative values", () => {
    const weights = buildBdewH25QuarterHourWeightsForYear(2006, DYN);
    const user = createUserLoadProfile15MinForYear(ANNUAL, 2006, DYN);
    expect(weights).toHaveLength(BDEW_H25_STEPS_PER_NON_LEAP_YEAR);
    expect(user).toHaveLength(35040);
    expect(weights).toHaveLength(365 * 96);
    for (const series of [weights, user]) {
      for (const v of series) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("does not round the customer-scaled series back to 3 decimals", () => {
    const user = createUserLoadProfile15MinForYear(ANNUAL, 2006, DYN);
    const rounded = user.filter((v) => Math.abs(v - Math.round(v * 1e3) / 1e3) < 1e-12);
    expect(rounded.length).toBeLessThan(user.length);
  });
});
