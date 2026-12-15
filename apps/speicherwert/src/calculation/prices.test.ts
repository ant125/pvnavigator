import { describe, expect, it } from "vitest";

import { parseCt, toEurPerKwh, validatePrices } from "./prices";

describe("price inputs", () => {
  it("accepts German and dotted decimals with at most two places", () => {
    expect(parseCt("35")).toBe(35);
    expect(parseCt("35,5")).toBe(35.5);
    expect(parseCt(" 7.86 ")).toBe(7.86);
    expect(parseCt("7,865")).toBeNull();
    expect(parseCt("1e2")).toBeNull();
    expect(parseCt("")).toBeNull();
    expect(parseCt(null)).toBeNull();
  });

  it("requires an import price above 0 and a feed-in tariff of 0 or more, both ≤ 100 ct", () => {
    expect(validatePrices({ importCtPerKwh: "35", feedInCtPerKwh: "0" })).toEqual({
      ok: true,
      prices: { importCtPerKwh: 35, feedInCtPerKwh: 0 },
    });
    const bad = validatePrices({ importCtPerKwh: "0", feedInCtPerKwh: "101" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["feedInCtPerKwh", "importCtPerKwh"]);
    expect(validatePrices({ importCtPerKwh: 35.555, feedInCtPerKwh: 8 }).ok).toBe(false);
    expect(validatePrices({ importCtPerKwh: Number.NaN, feedInCtPerKwh: 8 }).ok).toBe(false);
  });

  it("converts ct/kWh to EUR/kWh by / 100 only", () => {
    expect(toEurPerKwh(35)).toBe(0.35);
    expect(toEurPerKwh(7.86)).toBe(7.86 / 100);
  });
});
