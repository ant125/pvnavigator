import { describe, expect, it } from "vitest";

import { parseCt, pricesFromAssumptions, toEurPerKwh, validatePrices } from "./prices";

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

  it("reads back the entered prices of a stored pricing, and nothing else", () => {
    const stored = (importEur: number, segments: unknown[]) => ({
      importTariff: { grossVariablePriceEurPerKwh: importEur },
      feedInTariff: { segments },
    });
    const flat = (eurPerKwh: number) => [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh }];
    // Every price the form accepts comes back unchanged (0,01 ct steps up to 100 ct).
    for (let hundredths = 1; hundredths <= 10_000; hundredths += 1) {
      const ct = hundredths / 100;
      expect(pricesFromAssumptions(stored(toEurPerKwh(ct), flat(toEurPerKwh(ct - 0.01)))))
        .toEqual({ importCtPerKwh: ct, feedInCtPerKwh: ct - 0.01 === 0 ? 0 : Math.round((ct - 0.01) * 100) / 100 });
    }
    // The same price written as the exact decimal.
    expect(pricesFromAssumptions(stored(0.3255, flat(0.0786)))).toEqual({ importCtPerKwh: 32.55, feedInCtPerKwh: 7.86 });
    // Not a price the form could have produced: refused, never rounded into one.
    expect(pricesFromAssumptions(stored(0.32551, flat(0.08)))).toBeNull();
    expect(pricesFromAssumptions(stored(0, flat(0.08)))).toBeNull();
    expect(pricesFromAssumptions(stored(1.01, flat(0.08)))).toBeNull();
    // Another tariff shape.
    expect(pricesFromAssumptions(stored(0.35, []))).toBeNull();
    expect(pricesFromAssumptions(stored(0.35, [...flat(0.08), ...flat(0.08)]))).toBeNull();
    expect(pricesFromAssumptions(stored(0.35, [{ fromOperatingYear: 1, toOperatingYear: 10, eurPerKwh: 0.08 }]))).toBeNull();
    expect(pricesFromAssumptions({ importTariff: { grossVariablePriceEurPerKwh: "0.35" }, feedInTariff: { segments: flat(0.08) } })).toBeNull();
    expect(pricesFromAssumptions(null)).toBeNull();
  });
});
