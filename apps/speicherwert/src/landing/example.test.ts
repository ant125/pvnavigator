import { describe, expect, it } from "vitest";

import {
  clampExampleCapacity,
  EXAMPLE_DEFAULT_CAPACITY_KWH,
  EXAMPLE_MAX_KWH,
  EXAMPLE_MIN_KWH,
  EXAMPLE_ROWS,
  exampleMarginalBenefit,
  exampleRow,
} from "./example";

describe("landing example data (illustrative)", () => {
  it("is the specified dataset, in contiguous 1 kWh steps", () => {
    expect(EXAMPLE_ROWS.map((r) => [r.capacityKwh, r.benefit10Eur, r.benefit15Eur])).toEqual([
      [6, 4100, 6400],
      [7, 4500, 7050],
      [8, 4800, 7500],
      [9, 5100, 7950],
      [10, 5300, 8250],
      [11, 5450, 8500],
      [12, 5550, 8650],
    ]);
    EXAMPLE_ROWS.forEach((row, i) => {
      if (i > 0) expect(row.capacityKwh - EXAMPLE_ROWS[i - 1].capacityKwh).toBe(1);
      // A cumulative benefit cannot shrink between years 10 and 15 for a positive annual benefit.
      expect(row.benefit15Eur).toBeGreaterThan(row.benefit10Eur);
    });
    expect([EXAMPLE_MIN_KWH, EXAMPLE_MAX_KWH, EXAMPLE_DEFAULT_CAPACITY_KWH]).toEqual([6, 12, 8]);
  });

  it("looks rows up by exact capacity only", () => {
    expect(exampleRow(8)).toEqual({ capacityKwh: 8, benefit10Eur: 4800, benefit15Eur: 7500 });
    for (const bad of [5, 13, 8.5, Number.NaN]) expect(exampleRow(bad)).toBeNull();
  });

  it("derives the marginal benefit from the adjacent rows for every capacity", () => {
    expect(exampleMarginalBenefit(8)).toEqual({ fromKwh: 8, toKwh: 9, extra10Eur: 300, extra15Eur: 450 });
    for (let i = 0; i < EXAMPLE_ROWS.length - 1; i++) {
      const from = EXAMPLE_ROWS[i];
      const to = EXAMPLE_ROWS[i + 1];
      expect(exampleMarginalBenefit(from.capacityKwh)).toEqual({
        fromKwh: from.capacityKwh,
        toKwh: to.capacityKwh,
        extra10Eur: to.benefit10Eur - from.benefit10Eur,
        extra15Eur: to.benefit15Eur - from.benefit15Eur,
      });
    }
    // Hand-checked values of the dataset.
    expect([6, 7, 9, 10, 11].map((c) => exampleMarginalBenefit(c)?.extra10Eur)).toEqual([400, 300, 200, 150, 100]);
    expect([6, 7, 9, 10, 11].map((c) => exampleMarginalBenefit(c)?.extra15Eur)).toEqual([650, 450, 300, 250, 150]);
  });

  it("has no next capacity at the upper boundary and none outside the table", () => {
    expect(exampleMarginalBenefit(EXAMPLE_MAX_KWH)).toBeNull();
    expect(exampleMarginalBenefit(13)).toBeNull();
    expect(exampleMarginalBenefit(5)).toBeNull();
  });

  it("keeps slider input inside the table", () => {
    expect([clampExampleCapacity(3), clampExampleCapacity(20), clampExampleCapacity(9.4), clampExampleCapacity(Number.NaN)]).toEqual([6, 12, 9, 8]);
  });
});
