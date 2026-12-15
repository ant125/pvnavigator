import { describe, expect, it } from "vitest";
import {
  BENEFIT_OPERATING_YEARS,
  EconomicsInputError,
  PRICE_GROWTH_SCENARIOS_V1,
  benefitHorizonTotals,
  calculateStorageBenefit,
  calculateStorageBenefitScenarios,
  importPriceForOperatingYear,
  resolveFeedInTariffs,
  type BenefitLedger,
  type FeedInTariffSchedule,
} from "../src/index";

const P1 = { grossVariablePriceEurPerKwh: 0.35 };
const FLAT_FEED_IN: FeedInTariffSchedule = {
  segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }],
};

/** Synthetic ledger: ΔI and ΔE per (C, t) from a function. */
function ledger(
  capacities: number[],
  flows: (c: number, t: number) => { avoidedImportKwh: number; lostExportKwh: number },
): BenefitLedger {
  return {
    results: capacities.flatMap((c) =>
      BENEFIT_OPERATING_YEARS.map((t) => ({ nominalCapacityKwh: c, operatingYear: t, mean: flows(c, t) })),
    ),
  };
}

const DECLINING = ledger([5, 10], (c, t) => ({
  avoidedImportKwh: c * 200 * (1 - 0.02 * (t - 0.5)),
  lostExportKwh: c * 230 * (1 - 0.02 * (t - 0.5)),
}));

describe("import price path", () => {
  it("year 1 uses the gross variable tariff exactly", () => {
    expect(importPriceForOperatingYear(P1, 0.02, 1)).toBe(0.35);
    const result = calculateStorageBenefit(DECLINING, {
      importTariff: P1,
      annualPriceGrowth: 0.02,
      feedInTariff: FLAT_FEED_IN,
    });
    expect(result.capacities[0].annual[0].importPriceEurPerKwh).toBe(0.35);
  });

  it("rejects a fixed charge (Grundpreis) or an invalid price", () => {
    const withFixed = { grossVariablePriceEurPerKwh: 0.35, fixedChargeEurPerYear: 120 };
    expect(() => importPriceForOperatingYear(withFixed as never, 0.02, 1)).toThrow(/fixedChargeEurPerYear/);
    expect(() => importPriceForOperatingYear({ grossVariablePriceEurPerKwh: -0.1 }, 0.02, 1)).toThrow(
      EconomicsInputError,
    );
    expect(() => importPriceForOperatingYear({ grossVariablePriceEurPerKwh: Number.NaN }, 0.02, 1)).toThrow(
      EconomicsInputError,
    );
    expect(() => importPriceForOperatingYear(P1, -1, 1)).toThrow(EconomicsInputError);
    expect(() => importPriceForOperatingYear(P1, 0.02, 0)).toThrow(EconomicsInputError);
  });

  it("compounds annually: p_t = p_1 · (1 + g)^(t − 1)", () => {
    for (const g of [0.01, 0.02, 0.03]) {
      const prices = BENEFIT_OPERATING_YEARS.map((t) => importPriceForOperatingYear(P1, g, t));
      prices.forEach((p, i) => expect(p).toBeCloseTo(0.35 * (1 + g) ** i, 14));
      for (let i = 1; i < prices.length; i++) expect(prices[i] / prices[i - 1]).toBeCloseTo(1 + g, 12);
    }
    expect(importPriceForOperatingYear(P1, 0.02, 15)).toBeCloseTo(0.35 * 1.02 ** 14, 14);
  });

  it("customer scenario set is exactly 2 % (default), 1 %, 3 % — no 0 %", () => {
    expect(PRICE_GROWTH_SCENARIOS_V1.map((s) => [s.annualGrowth, s.isDefault])).toEqual([
      [0.02, true],
      [0.01, false],
      [0.03, false],
    ]);
    const results = calculateStorageBenefitScenarios(DECLINING, { importTariff: P1, feedInTariff: FLAT_FEED_IN });
    expect(results.map((r) => r.priceGrowthScenarioId)).toEqual(["nominal-2pct", "nominal-1pct", "nominal-3pct"]);
    expect(results.filter((r) => r.isDefaultScenario)).toHaveLength(1);
    // Higher growth → higher avoided-import value with the same ledger.
    const k15 = results.map((r) => r.capacities[1].cumulativeBenefit15Eur);
    expect(k15[1]).toBeLessThan(k15[0]);
    expect(k15[2]).toBeGreaterThan(k15[0]);
  });
});

describe("feed-in tariff schedule", () => {
  it("applies schedule changes per operating year", () => {
    const schedule: FeedInTariffSchedule = {
      segments: [
        { fromOperatingYear: 9, toOperatingYear: 15, eurPerKwh: 0.03 },
        { fromOperatingYear: 1, toOperatingYear: 8, eurPerKwh: 0.0786 },
      ],
    };
    const result = calculateStorageBenefit(DECLINING, {
      importTariff: P1,
      annualPriceGrowth: 0.02,
      feedInTariff: schedule,
    });
    const annual = result.capacities[0].annual;
    expect(annual.slice(0, 8).every((a) => a.feedInTariffEurPerKwh === 0.0786)).toBe(true);
    expect(annual.slice(8).every((a) => a.feedInTariffEurPerKwh === 0.03)).toBe(true);
    for (const a of annual) {
      expect(a.lostFeedInRevenueEur).toBe(a.lostExportKwh * a.feedInTariffEurPerKwh);
      expect(a.benefitEur).toBe(a.avoidedImportCostEur - a.lostFeedInRevenueEur);
    }
    // Lower feed-in from year 9 raises the benefit step-wise.
    expect(annual[8].benefitEur - annual[7].benefitEur).toBeGreaterThan(annual[7].benefitEur - annual[6].benefitEur);
  });

  it("fails on gaps, overlaps, missing years and invalid values", () => {
    const years = BENEFIT_OPERATING_YEARS;
    expect(() =>
      resolveFeedInTariffs({ segments: [{ fromOperatingYear: 1, toOperatingYear: 14, eurPerKwh: 0.08 }] }, years),
    ).toThrow(/missing for operating year 15/);
    expect(() =>
      resolveFeedInTariffs(
        {
          segments: [
            { fromOperatingYear: 1, toOperatingYear: 10, eurPerKwh: 0.08 },
            { fromOperatingYear: 10, toOperatingYear: 15, eurPerKwh: 0.05 },
          ],
        },
        years,
      ),
    ).toThrow(/overlap in operating year 10/);
    expect(() => resolveFeedInTariffs({ segments: [] }, years)).toThrow(EconomicsInputError);
    expect(() =>
      resolveFeedInTariffs({ segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: -0.01 }] }, years),
    ).toThrow(EconomicsInputError);
    expect(() =>
      resolveFeedInTariffs({ segments: [{ fromOperatingYear: 5, toOperatingYear: 3, eurPerKwh: 0.08 }] }, years),
    ).toThrow(EconomicsInputError);
  });
});

describe("signed flows and negative benefit", () => {
  it("keeps negative ΔI / ΔE and negative benefit without clamping", () => {
    // Reserve-boundary-like row: no discharge; standby raises import (ΔI < 0)
    // and takes daytime PV (ΔE > 0). A second capacity has ΔE < 0.
    const signed = ledger([3, 4], (c) =>
      c === 3 ? { avoidedImportKwh: -79.4, lostExportKwh: 52.2 } : { avoidedImportKwh: 150, lostExportKwh: -12 },
    );
    const result = calculateStorageBenefit(signed, {
      importTariff: P1,
      annualPriceGrowth: 0.02,
      feedInTariff: FLAT_FEED_IN,
    });
    const [c3, c4] = result.capacities;
    for (const a of c3.annual) {
      expect(a.avoidedImportKwh).toBe(-79.4);
      expect(a.avoidedImportCostEur).toBeLessThan(0);
      expect(a.benefitEur).toBeLessThan(0);
      expect(a.benefitEur).toBe(-79.4 * a.importPriceEurPerKwh - 52.2 * 0.0786);
    }
    expect(c3.cumulativeBenefit10Eur).toBeLessThan(0);
    expect(c3.cumulativeBenefit15Eur).toBeLessThan(c3.cumulativeBenefit10Eur);
    for (const a of c4.annual) {
      expect(a.lostFeedInRevenueEur).toBeLessThan(0);
      expect(a.benefitEur).toBe(150 * a.importPriceEurPerKwh + 12 * 0.0786);
    }
  });
});

describe("cumulative totals", () => {
  it("K10 and K15 are the sums of B_t; K15 − K10 = Σ B_11..15", () => {
    const result = calculateStorageBenefit(DECLINING, {
      importTariff: P1,
      annualPriceGrowth: 0.02,
      feedInTariff: FLAT_FEED_IN,
    });
    for (const c of result.capacities) {
      const b = c.annual.map((a) => a.benefitEur);
      let sum = 0;
      b.forEach((v, i) => {
        sum += v;
        expect(c.annual[i].cumulativeBenefitEur).toBe(sum);
      });
      expect(c.cumulativeBenefit10Eur).toBe(c.annual[9].cumulativeBenefitEur);
      expect(c.cumulativeBenefit15Eur).toBe(c.annual[14].cumulativeBenefitEur);
      expect(c.cumulativeBenefit15Eur - c.cumulativeBenefit10Eur).toBeCloseTo(
        b.slice(10).reduce((s, v) => s + v, 0),
        9,
      );
    }
  });

  it("matches closed forms: g = 0 → K_T = T·B_1; geometric series for g > 0", () => {
    const constant = ledger([6], () => ({ avoidedImportKwh: 1500, lostExportKwh: 1700 }));
    const flat = calculateStorageBenefit(constant, {
      importTariff: P1,
      annualPriceGrowth: 0,
      feedInTariff: FLAT_FEED_IN,
    }).capacities[0];
    const b1 = 1500 * 0.35 - 1700 * 0.0786;
    expect(flat.cumulativeBenefit10Eur).toBeCloseTo(10 * b1, 9);
    expect(flat.cumulativeBenefit15Eur).toBeCloseTo(15 * b1, 9);

    const noFeedIn = { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0 }] };
    for (const g of [0.01, 0.02, 0.03]) {
      const c = calculateStorageBenefit(constant, {
        importTariff: P1,
        annualPriceGrowth: g,
        feedInTariff: noFeedIn,
      }).capacities[0];
      for (const T of [10, 15]) {
        const closed = (1500 * 0.35 * ((1 + g) ** T - 1)) / g;
        expect(T === 10 ? c.cumulativeBenefit10Eur : c.cumulativeBenefit15Eur).toBeCloseTo(closed, 8);
      }
    }
  });

  it("zero prices give zero benefit", () => {
    const zero = calculateStorageBenefit(DECLINING, {
      importTariff: { grossVariablePriceEurPerKwh: 0 },
      annualPriceGrowth: 0.02,
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0 }] },
    });
    for (const c of zero.capacities) expect(c.cumulativeBenefit15Eur).toBe(0);
  });
});

describe("ledger validation", () => {
  it("requires every capacity to cover operating years 1–15 exactly once", () => {
    const input = { importTariff: P1, annualPriceGrowth: 0.02, feedInTariff: FLAT_FEED_IN };
    const missing = { results: DECLINING.results.filter((r) => r.operatingYear !== 12) };
    expect(() => calculateStorageBenefit(missing, input)).toThrow(/missing operating year 12/);
    const duplicate = { results: [...DECLINING.results, DECLINING.results[0]] };
    expect(() => calculateStorageBenefit(duplicate, input)).toThrow(/appears twice/);
    const extra = {
      results: [...DECLINING.results, { nominalCapacityKwh: 5, operatingYear: 16, mean: { avoidedImportKwh: 1, lostExportKwh: 1 } }],
    };
    expect(() => calculateStorageBenefit(extra, input)).toThrow(/outside 1–15/);
    const nonFinite = {
      results: DECLINING.results.map((r, i) => (i === 3 ? { ...r, mean: { avoidedImportKwh: Number.NaN, lostExportKwh: 0 } } : r)),
    };
    expect(() => calculateStorageBenefit(nonFinite, input)).toThrow(/not finite/);
    expect(() => calculateStorageBenefit({ results: [] }, input)).toThrow(EconomicsInputError);
  });
});

describe("horizon totals (display breakdown)", () => {
  const [result] = calculateStorageBenefitScenarios(DECLINING, {
    importTariff: P1,
    feedInTariff: FLAT_FEED_IN,
  });

  it("sums each column over years 1…T and matches K10/K15 exactly", () => {
    for (const capacity of result.capacities) {
      const k10 = benefitHorizonTotals(capacity, 10);
      const k15 = benefitHorizonTotals(capacity, 15);
      expect(Object.is(k10.benefitEur, capacity.cumulativeBenefit10Eur)).toBe(true);
      expect(Object.is(k15.benefitEur, capacity.cumulativeBenefit15Eur)).toBe(true);
      const first10 = capacity.annual.slice(0, 10);
      expect(k10.avoidedImportKwh).toBe(first10.reduce((s, a) => s + a.avoidedImportKwh, 0));
      expect(k10.lostExportKwh).toBe(first10.reduce((s, a) => s + a.lostExportKwh, 0));
      // B_t = ΔI·p − ΔE·f per year, so the totals keep that identity (float tolerance).
      expect(k15.benefitEur).toBeCloseTo(k15.avoidedImportCostEur - k15.lostFeedInRevenueEur, 9);
    }
  });

  it("refuses horizons outside 1–15 and gaps", () => {
    const capacity = result.capacities[0];
    expect(() => benefitHorizonTotals(capacity, 0)).toThrow(EconomicsInputError);
    expect(() => benefitHorizonTotals(capacity, 16)).toThrow(EconomicsInputError);
    expect(() => benefitHorizonTotals(capacity, 10.5)).toThrow(EconomicsInputError);
    const gap = { ...capacity, annual: capacity.annual.filter((a) => a.operatingYear !== 4) };
    expect(() => benefitHorizonTotals(gap, 10)).toThrow(/operating year 4/);
  });
});
