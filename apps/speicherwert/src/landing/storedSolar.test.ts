import { PRICE_GROWTH_SCENARIOS_V1, importPriceForOperatingYear } from "@energy-economics/core";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_GROWTH_PCT,
  GROWTH_OPTIONS,
  STORED_SOLAR_DEFAULTS,
  STORED_SOLAR_EFFICIENCY_PCT,
  STORED_SOLAR_INITIAL_STATE,
  TIMELINE_OPERATING_YEARS,
  parseStoredSolarForm,
  storedSolarExample,
  storedSolarTimeline,
  storedSolarTimelineScale,
  storedSolarVerdict,
} from "./storedSolar";

const at = (over: Partial<typeof STORED_SOLAR_DEFAULTS>) => storedSolarExample({ ...STORED_SOLAR_DEFAULTS, ...over });
const timeline = (over: Partial<typeof STORED_SOLAR_DEFAULTS>, growthPct = DEFAULT_GROWTH_PCT) =>
  storedSolarTimeline({ ...STORED_SOLAR_DEFAULTS, ...over }, growthPct);

describe("stored solar example (educational arithmetic)", () => {
  it("reproduces the default example: 32 ct, 7.70 ct, fixed 90 %", () => {
    expect(STORED_SOLAR_DEFAULTS).toEqual({ purchaseCtPerKwh: 32, feedInCtPerKwh: 7.7 });
    expect(STORED_SOLAR_EFFICIENCY_PCT).toBe(90);
    expect(storedSolarExample(STORED_SOLAR_DEFAULTS)).toEqual({
      exportedKwh: 1,
      feedInRevenueCt: 7.7,
      usableKwh: 0.9,
      lossKwh: 0.1,
      avoidedCostCt: 28.8,
      forgoneFeedInCt: 7.7,
      benefitCt: 21.1,
    });
  });

  it("follows B = usable · price − exported · feed-in, with exact decimals", () => {
    const r = at({ purchaseCtPerKwh: 37.25, feedInCtPerKwh: 6.43 });
    expect(r.avoidedCostCt).toBe(33.53); // 0.9 · 37.25 = 33.525, shown to 0.01 ct, half up
    expect(r.forgoneFeedInCt).toBe(6.43);
    expect(r.benefitCt).toBe(27.1);
    expect(r.avoidedCostCt - r.forgoneFeedInCt).toBeCloseTo(r.benefitCt, 9); // the shown amounts add up
    expect(r.usableKwh + r.lossKwh).toBe(1);
  });

  it("applies the efficiency exactly once: the whole kWh leaves the export, only the usable part replaces purchase", () => {
    const r = at({ purchaseCtPerKwh: 50, feedInCtPerKwh: 10 });
    expect(r.avoidedCostCt).toBeCloseTo(0.9 * 50, 9);
    expect(r.forgoneFeedInCt).toBe(10);
    expect(r.benefitCt).toBeCloseTo(0.9 * 50 - 10, 9);
  });

  it("covers zero, positive and negative benefit without clamping", () => {
    expect(at({ purchaseCtPerKwh: 32, feedInCtPerKwh: 25.6 }).benefitCt).toBe(3.2);
    expect(at({ purchaseCtPerKwh: 32, feedInCtPerKwh: 28.8 }).benefitCt).toBe(0);
    const zero = at({ purchaseCtPerKwh: 10, feedInCtPerKwh: 9 });
    expect(zero.benefitCt).toBe(0);
    expect(storedSolarVerdict(zero)).toBe("equal");
    const negative = at({ purchaseCtPerKwh: 10, feedInCtPerKwh: 20 });
    expect(negative.benefitCt).toBe(-11);
    expect(storedSolarVerdict(negative)).toBe("worse");
    expect(storedSolarVerdict(storedSolarExample(STORED_SOLAR_DEFAULTS))).toBe("better");
  });

  it("accepts the same range as the calculation flow and rejects anything else", () => {
    expect(at({ purchaseCtPerKwh: 100, feedInCtPerKwh: 100 }).benefitCt).toBe(-10);
    expect(at({ purchaseCtPerKwh: 0.01, feedInCtPerKwh: 0 }).benefitCt).toBe(0.01); // 0.009 ct, shown to 0.01 ct
    expect(() => at({ purchaseCtPerKwh: 0 })).toThrow(RangeError);
    expect(() => at({ purchaseCtPerKwh: 100.01 })).toThrow(RangeError);
    expect(() => at({ feedInCtPerKwh: -0.01 })).toThrow(RangeError);
    expect(() => at({ feedInCtPerKwh: 100.01 })).toThrow(RangeError);
    expect(() => at({ purchaseCtPerKwh: Number.NaN })).toThrow(RangeError);
  });
});

describe("price growth scenarios", () => {
  it("are exactly the implemented customer scenarios: 1 %, 2 % (default), 3 %; no 0 %", () => {
    expect(GROWTH_OPTIONS.map((o) => o.pct)).toEqual([1, 2, 3]);
    expect(DEFAULT_GROWTH_PCT).toBe(2);
    expect(GROWTH_OPTIONS.map((o) => o.annualGrowth)).toEqual(
      [...PRICE_GROWTH_SCENARIOS_V1].map((s) => s.annualGrowth).sort((a, b) => a - b),
    );
    expect(GROWTH_OPTIONS.find((o) => o.pct === 0)).toBeUndefined();
    expect(GROWTH_OPTIONS.filter((o) => o.isDefault)).toHaveLength(1);
  });
});

describe("time development of the benefit of the same kWh", () => {
  it("uses operating years 1, 5, 10 and 15", () => {
    expect([...TIMELINE_OPERATING_YEARS]).toEqual([1, 5, 10, 15]);
    expect(timeline({}).map((p) => p.operatingYear)).toEqual([1, 5, 10, 15]);
  });

  it("compounds p_t = p_1 · (1 + g)^(t − 1) and equals the engine's price path", () => {
    for (const g of GROWTH_OPTIONS) {
      for (const point of timeline({}, g.pct)) {
        const closed = 32 * Math.pow(1 + g.annualGrowth, point.operatingYear - 1);
        expect(point.purchaseCtPerKwh).toBeCloseTo(closed, 5);
        const engine =
          importPriceForOperatingYear({ grossVariablePriceEurPerKwh: 0.32 }, g.annualGrowth, point.operatingYear) * 100;
        expect(point.purchaseCtPerKwh).toBeCloseTo(engine, 5);
      }
    }
    // Spot values at 2 %: year 5 = 32 · 1.02^4, year 15 = 32 · 1.02^14.
    const [y1, y5, , y15] = timeline({});
    expect(y1.purchaseCtPerKwh).toBe(32);
    expect(y5.purchaseCtPerKwh).toBeCloseTo(34.637829, 5);
    expect(y15.purchaseCtPerKwh).toBeCloseTo(42.22332, 4);
  });

  it("benefit per kWh = 0.9 · p_t − 7.70 (feed-in constant, efficiency once)", () => {
    for (const point of timeline({})) {
      expect(point.avoidedCostCt).toBeCloseTo(0.9 * point.purchaseCtPerKwh, 2); // shown to 0.01 ct
      expect(point.forgoneFeedInCt).toBe(7.7);
      expect(point.benefitCt).toBeCloseTo(0.9 * point.purchaseCtPerKwh - 7.7, 2);
    }
    expect(timeline({})[1].benefitCt).toBeCloseTo(23.474046, 2);
  });

  it("today's benefit never depends on the price growth and equals the headline example", () => {
    const today = storedSolarExample(STORED_SOLAR_DEFAULTS).benefitCt;
    for (const g of GROWTH_OPTIONS) {
      const first = timeline({}, g.pct)[0];
      expect(first.operatingYear).toBe(1);
      expect(first.benefitCt).toBe(today);
      expect(first.purchaseCtPerKwh).toBe(32);
    }
  });

  it("grows monotonically with positive growth and faster with a higher scenario", () => {
    const by = (pct: number) => timeline({}, pct).map((p) => p.benefitCt);
    for (const pct of [1, 2, 3]) {
      const values = by(pct);
      expect(values).toEqual([...values].sort((a, b) => a - b));
    }
    expect(by(3)[3]).toBeGreaterThan(by(2)[3]);
    expect(by(2)[3]).toBeGreaterThan(by(1)[3]);
  });

  it("keeps negative and zero values (no clamping) and can cross zero over time", () => {
    const low = timeline({ purchaseCtPerKwh: 10, feedInCtPerKwh: 9.5 }, 3);
    expect(low[0].benefitCt).toBe(-0.5);
    expect(low[3].benefitCt).toBeGreaterThan(0);
    const never = timeline({ purchaseCtPerKwh: 10, feedInCtPerKwh: 20 }, 1);
    expect(never.every((p) => p.benefitCt < 0)).toBe(true);
    expect(timeline({ purchaseCtPerKwh: 10, feedInCtPerKwh: 9 })[0].benefitCt).toBe(0);
  });

  it("rejects an unknown scenario instead of falling back", () => {
    expect(() => timeline({}, 0)).toThrow(RangeError);
    expect(() => timeline({}, 4)).toThrow(RangeError);
  });

  it("uses one bar scale for all scenarios, always including zero", () => {
    const scale = storedSolarTimelineScale(STORED_SOLAR_DEFAULTS);
    expect(scale.min).toBe(0);
    expect(scale.max).toBeCloseTo(0.9 * 32 * Math.pow(1.03, 14) - 7.7, 2);
    for (const g of GROWTH_OPTIONS) {
      for (const p of timeline({}, g.pct)) expect(p.benefitCt).toBeLessThanOrEqual(scale.max);
    }
    const negative = storedSolarTimelineScale({ purchaseCtPerKwh: 10, feedInCtPerKwh: 20 });
    expect(negative.min).toBeCloseTo(0.9 * 10 - 20, 9);
    expect(negative.max).toBe(0);
  });
});

describe("form parsing (same rules as the calculation flow)", () => {
  const parse = (purchaseText: string, feedInText: string) =>
    parseStoredSolarForm({ purchaseText, feedInText, growthPct: 2 });

  it("starts with 32 and 7,70 at the default scenario", () => {
    expect(STORED_SOLAR_INITIAL_STATE).toEqual({ purchaseText: "32", feedInText: "7,70", growthPct: 2 });
    expect(parseStoredSolarForm(STORED_SOLAR_INITIAL_STATE)).toEqual({ ok: true, input: STORED_SOLAR_DEFAULTS });
  });

  it("accepts comma or point and two decimals, including 7.70 and 0", () => {
    expect(parse("32", "7,70")).toEqual({ ok: true, input: { purchaseCtPerKwh: 32, feedInCtPerKwh: 7.7 } });
    expect(parse("32.55", "7.7")).toEqual({ ok: true, input: { purchaseCtPerKwh: 32.55, feedInCtPerKwh: 7.7 } });
    expect(parse("100", "0")).toEqual({ ok: true, input: { purchaseCtPerKwh: 100, feedInCtPerKwh: 0 } });
    expect(parse(" 32 ", "0,01")).toMatchObject({ ok: true });
  });

  it("rejects invalid entries per field", () => {
    expect(parse("0", "7,7")).toMatchObject({ ok: false, errors: { purchase: expect.any(String) } });
    expect(parse("101", "7,7")).toMatchObject({ ok: false });
    expect(parse("32,123", "7,7")).toMatchObject({ ok: false, errors: { purchase: expect.any(String) } });
    expect(parse("32", "7,777")).toMatchObject({ ok: false, errors: { feedIn: expect.any(String) } });
    expect(parse("32", "-1")).toMatchObject({ ok: false });
    expect(parse("32", "")).toMatchObject({ ok: false, errors: { feedIn: expect.any(String) } });
    expect(parse("abc", "x")).toMatchObject({ ok: false, errors: { purchase: expect.any(String), feedIn: expect.any(String) } });
    const onlyFeedIn = parse("32", "101");
    expect(onlyFeedIn.ok).toBe(false);
    if (!onlyFeedIn.ok) expect(onlyFeedIn.errors.purchase).toBeUndefined();
  });
});
