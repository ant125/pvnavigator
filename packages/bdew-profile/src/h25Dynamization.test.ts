import { describe, expect, it } from "vitest";
import { BDEW_H25_SOURCE, BDEW_H25_TEMPLATES } from "./bdew_h25_quarter_hour";
import {
  applyBdewH25DynamizationToDay,
  bdewH25DynamizationFactorRaw,
  bdewH25DynamizationFactorRounded,
  BDEW_H25_DYNAMIZATION_LEAP_YEAR_MODEL_NOTE,
  h25ModelDayIndex,
  roundToDecimalPlaces,
} from "./h25Dynamization";

/** Production templates = XLSX raw × this scale (2025 → 1e6). */
const PROD_SCALE = BDEW_H25_SOURCE.scaleAppliedToMatchReferenceYear;

function xlsxRawFromProductionTemplate(
  month: number,
  typ: "WT" | "SA" | "FT"
): number[] {
  return BDEW_H25_TEMPLATES[month][typ].map((v) => v / PROD_SCALE);
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/** Phase-1 control factors (4 NK) and raw checks. */
const CONTROL_FACTORS: Array<{
  t: number;
  rawApprox?: number;
  rounded4: number;
  label: string;
}> = [
  { t: 1, rawApprox: 1.242030119608, rounded4: 1.242, label: "01.01 / F(1)" },
  { t: 171, rawApprox: 0.811275176248, rounded4: 0.8113, label: "20.06 non-leap" },
  { t: 196, rawApprox: 0.785739010048, rounded4: 0.7857, label: "15.07" },
  { t: 202, rounded4: 0.7847, label: "VDEW minimum day" },
  { t: 354, rawApprox: 1.226006136448, rounded4: 1.226, label: "20.12" },
  { t: 365, rawApprox: 1.257215955, rounded4: 1.2572, label: "31.12 non-leap max" },
  { t: 366, rounded4: 1.2597, label: "VDEW leap 31.12 (official F only)" },
];

/**
 * Phase-1 selected 15-min reference values on 1 GWh / XLSX-raw scale.
 * Calendar day types for 2006; t = non-leap DOY ≡ model index.
 */
const DAY_QH_REFS: Array<{
  label: string;
  month: number;
  typ: "WT" | "SA" | "FT";
  t: number;
  factor4: number;
  slots: Array<{ index: number; label: string; x0: number; dyn: number }>;
}> = [
  {
    label: "01.01",
    month: 1,
    typ: "FT",
    t: 1,
    factor4: 1.242,
    slots: [
      { index: 0, label: "00:00-00:15", x0: 23.148, dyn: 28.75 },
      { index: 56, label: "14:00-14:15", x0: 36.62, dyn: 45.482 },
      { index: 68, label: "17:00-17:15", x0: 41.049, dyn: 50.983 },
      { index: 76, label: "19:00-19:15", x0: 43.908, dyn: 54.534 },
      { index: 84, label: "21:00-21:15", x0: 34.922, dyn: 43.373 },
    ],
  },
  {
    label: "20.06",
    month: 6,
    typ: "WT",
    t: 171,
    factor4: 0.8113,
    slots: [
      { index: 0, label: "00:00-00:15", x0: 24.566, dyn: 19.93 },
      { index: 56, label: "14:00-14:15", x0: 28.938, dyn: 23.477 },
      { index: 68, label: "17:00-17:15", x0: 33.719, dyn: 27.356 },
      { index: 76, label: "19:00-19:15", x0: 42.156, dyn: 34.201 },
      { index: 84, label: "21:00-21:15", x0: 39.921, dyn: 32.388 },
    ],
  },
  {
    label: "15.07",
    month: 7,
    typ: "SA",
    t: 196,
    factor4: 0.7857,
    slots: [
      { index: 0, label: "00:00-00:15", x0: 28.255, dyn: 22.2 },
      { index: 56, label: "14:00-14:15", x0: 40.188, dyn: 31.576 },
      { index: 68, label: "17:00-17:15", x0: 40.496, dyn: 31.818 },
      { index: 76, label: "19:00-19:15", x0: 43.088, dyn: 33.854 },
      { index: 84, label: "21:00-21:15", x0: 39.7, dyn: 31.192 },
    ],
  },
  {
    label: "20.12",
    month: 12,
    typ: "WT",
    t: 354,
    factor4: 1.226,
    slots: [
      { index: 0, label: "00:00-00:15", x0: 19.959, dyn: 24.47 },
      { index: 56, label: "14:00-14:15", x0: 26.185, dyn: 32.103 },
      { index: 68, label: "17:00-17:15", x0: 37.795, dyn: 46.337 },
      { index: 76, label: "19:00-19:15", x0: 42.523, dyn: 52.133 },
      { index: 84, label: "21:00-21:15", x0: 35.726, dyn: 43.8 },
    ],
  },
  {
    label: "31.12",
    month: 12,
    typ: "FT",
    t: 365,
    factor4: 1.2572,
    slots: [
      { index: 0, label: "00:00-00:15", x0: 22.812, dyn: 28.679 },
      { index: 56, label: "14:00-14:15", x0: 37.125, dyn: 46.674 },
      { index: 68, label: "17:00-17:15", x0: 41.755, dyn: 52.494 },
      { index: 76, label: "19:00-19:15", x0: 42.549, dyn: 53.493 },
      { index: 84, label: "21:00-21:15", x0: 34.865, dyn: 43.832 },
    ],
  },
];

/** 20.06.2006 hour sums from Phase-1 audit (XLSX raw → dyn). */
const JUNE20_2006_HOURS: Array<{
  hour: number;
  x0Qh: number[];
  dynQh: number[];
  x0Sum: number;
  dynSum: number;
}> = [
  {
    hour: 14,
    x0Qh: [28.938, 28.706, 28.503, 28.71],
    dynQh: [23.477, 23.289, 23.124, 23.292],
    x0Sum: 114.857,
    dynSum: 93.182,
  },
  {
    hour: 17,
    x0Qh: [33.719, 34.995, 36.264, 37.76],
    dynQh: [27.356, 28.391, 29.421, 30.635],
    x0Sum: 142.738,
    dynSum: 115.803,
  },
  {
    hour: 19,
    x0Qh: [42.156, 42.285, 42.311, 42.223],
    dynQh: [34.201, 34.306, 34.327, 34.256],
    x0Sum: 168.975,
    dynSum: 137.09,
  },
  {
    hour: 21,
    x0Qh: [39.921, 38.973, 38.531, 38.663],
    dynQh: [32.388, 31.619, 31.26, 31.367],
    x0Sum: 156.088,
    dynSum: 126.634,
  },
];

describe("BDEW H25 Dynamisierung (Phase 2, isolated)", () => {
  it("documents the leap-year model decision explicitly", () => {
    expect(BDEW_H25_DYNAMIZATION_LEAP_YEAR_MODEL_NOTE).toMatch(/model day index/i);
    expect(BDEW_H25_DYNAMIZATION_LEAP_YEAR_MODEL_NOTE).toMatch(
      /not a confirmed BDEW special rule/i
    );
  });

  describe("control factors", () => {
    for (const c of CONTROL_FACTORS) {
      it(`${c.label}: F₄(${c.t}) = ${c.rounded4}`, () => {
        expect(bdewH25DynamizationFactorRounded(c.t)).toBe(c.rounded4);
        if (c.rawApprox !== undefined) {
          expect(bdewH25DynamizationFactorRaw(c.t)).toBeCloseTo(c.rawApprox, 12);
        }
      });
    }
  });

  describe("rounding helpers", () => {
    it("rounds factors to 4 decimals and values to 3", () => {
      expect(roundToDecimalPlaces(0.811275176248, 4)).toBe(0.8113);
      expect(roundToDecimalPlaces(28.938 * 0.8113, 3)).toBe(23.477);
    });
  });

  describe("model day index 1…365", () => {
    it("matches non-leap calendar DOY", () => {
      expect(h25ModelDayIndex(2006, 1, 1)).toBe(1);
      expect(h25ModelDayIndex(2006, 6, 20)).toBe(171);
      expect(h25ModelDayIndex(2006, 7, 15)).toBe(196);
      expect(h25ModelDayIndex(2006, 12, 20)).toBe(354);
      expect(h25ModelDayIndex(2006, 12, 31)).toBe(365);
    });

    it("skips 29 Feb in leap years (model decision)", () => {
      expect(h25ModelDayIndex(2020, 2, 28)).toBe(59);
      expect(h25ModelDayIndex(2020, 3, 1)).toBe(60);
      expect(h25ModelDayIndex(2020, 12, 31)).toBe(365);
      expect(() => h25ModelDayIndex(2020, 2, 29)).toThrow(/not on the 365-day/);
    });
  });

  describe("Phase-1 selected 15-min reference values", () => {
    for (const day of DAY_QH_REFS) {
      it(`${day.label}: factor and selected slots`, () => {
        expect(bdewH25DynamizationFactorRounded(day.t)).toBe(day.factor4);

        const rawDay = xlsxRawFromProductionTemplate(day.month, day.typ);
        for (const slot of day.slots) {
          expect(rawDay[slot.index]).toBeCloseTo(slot.x0, 5);
        }

        const dyn = applyBdewH25DynamizationToDay(rawDay, day.t);
        expect(dyn).toHaveLength(96);
        for (const slot of day.slots) {
          expect(dyn[slot.index]).toBe(slot.dyn);
        }
      });
    }
  });

  describe("20.06.2006 hour comparison vs Original-H25", () => {
    it("matches Phase-1 hour sums at 14/17/19/21", () => {
      const rawDay = xlsxRawFromProductionTemplate(6, "WT");
      const dyn = applyBdewH25DynamizationToDay(rawDay, 171);

      for (const h of JUNE20_2006_HOURS) {
        const start = h.hour * 4;
        const x0Slice = rawDay.slice(start, start + 4);
        const dynSlice = dyn.slice(start, start + 4);
        for (let i = 0; i < 4; i++) {
          expect(x0Slice[i]).toBeCloseTo(h.x0Qh[i], 5);
          expect(dynSlice[i]).toBe(h.dynQh[i]);
        }
        expect(sum(x0Slice)).toBeCloseTo(h.x0Sum, 5);
        expect(sum(dynSlice)).toBeCloseTo(h.dynSum, 5);
      }
    });
  });

  describe("validity and relative day shape", () => {
    it("rejects wrong length, out-of-range t, and negative inputs", () => {
      expect(() => applyBdewH25DynamizationToDay([1, 2, 3], 1)).toThrow(/96/);
      expect(() =>
        applyBdewH25DynamizationToDay(new Array(96).fill(1), 0)
      ).toThrow(/1…365/);
      expect(() =>
        applyBdewH25DynamizationToDay(new Array(96).fill(1), 366)
      ).toThrow(/1…365/);
      const bad = new Array(96).fill(1);
      bad[10] = -1;
      expect(() => applyBdewH25DynamizationToDay(bad, 1)).toThrow(/invalid/);
    });

    it("produces only finite non-negative values", () => {
      for (const day of DAY_QH_REFS) {
        const rawDay = xlsxRawFromProductionTemplate(day.month, day.typ);
        const dyn = applyBdewH25DynamizationToDay(rawDay, day.t);
        for (const v of dyn) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
        }
      }
    });

    it("preserves relative day shape within rounding tolerance", () => {
      for (const day of DAY_QH_REFS) {
        const rawDay = xlsxRawFromProductionTemplate(day.month, day.typ);
        const dyn = applyBdewH25DynamizationToDay(rawDay, day.t);
        const sumRaw = sum(rawDay);
        const sumDyn = sum(dyn);
        expect(sumRaw).toBeGreaterThan(0);
        expect(sumDyn).toBeGreaterThan(0);

        let maxAbsShareDiff = 0;
        for (let i = 0; i < 96; i++) {
          const shareRaw = rawDay[i] / sumRaw;
          const shareDyn = dyn[i] / sumDyn;
          maxAbsShareDiff = Math.max(
            maxAbsShareDiff,
            Math.abs(shareRaw - shareDyn)
          );
        }
        // 3-decimal rounding on ~20–50 kWh slots ⇒ share drift ≪ 1e-3
        expect(maxAbsShareDiff).toBeLessThan(5e-4);
      }
    });

    it("scales every slot by the same rounded factor before 3-NK rounding", () => {
      const rawDay = xlsxRawFromProductionTemplate(6, "WT");
      const factor = bdewH25DynamizationFactorRounded(171);
      const dyn = applyBdewH25DynamizationToDay(rawDay, 171);
      for (let i = 0; i < 96; i++) {
        expect(dyn[i]).toBe(roundToDecimalPlaces(rawDay[i] * factor, 3));
      }
    });
  });

  it("does not alter production source metadata (still undynamized)", () => {
    expect(BDEW_H25_SOURCE.dynamisierungApplied).toBe(false);
  });
});
