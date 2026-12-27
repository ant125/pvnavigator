import { BATTERY_MODEL_VERSION, DEFAULT_MULTI_YEAR_YEARS } from "@pv-core/calculations";
import { USABLE_CAPACITY_LINEAR_100_80_70_V1 } from "@energy-simulation/core";
import { calculateStorageBenefit, PRICE_GROWTH_SCENARIOS_V1 } from "@energy-economics/core";
import { describe, expect, it } from "vitest";

import { modelScope } from "../modelFacts";
import {
  DEFAULT_RATE,
  PLANNING_KWH,
  REFERENCE,
  amounts,
  capacitiesKwh,
  headlineAmounts,
  initialPrices,
  periods,
  priceReference,
  rates,
  referenceLedger,
} from "./reference";
import { demoFacts } from "./solarFacts";

/*
 * The reference dataset is the output of the unmodified engine
 * (research/speicherwert-landing-reference/generate.ts). These tests pin its
 * provenance and structure and re-derive the euro amounts with an
 * independent evaluation of the documented formula
 *   B_t = ΔI_t · p_1 · (1 + g)^(t − 1) − ΔE_t · f,  K_T = Σ_{t ≤ T} B_t.
 * They do not re-run the physical simulation (that is the generator's
 * `--check` mode).
 */
describe("reference dataset provenance and structure", () => {
  it("was produced with the current battery model and capacity curve", () => {
    expect(REFERENCE.kind).toBe("speicherwert-landing-reference/v1");
    expect(REFERENCE.versions.batteryModel).toBe(BATTERY_MODEL_VERSION);
    expect(REFERENCE.versions.batteryModel).toBe("1.3.1");
    expect(REFERENCE.versions.capacityCurveId).toBe(USABLE_CAPACITY_LINEAR_100_80_70_V1.id);
    expect(REFERENCE.versions.weatherDatabase).toBe("PVGIS-SARAH2");
  });

  it("covers the 28 production capacities and the 15 historical weather years of the model", () => {
    const scope = modelScope();
    expect(capacitiesKwh).toHaveLength(28);
    expect(capacitiesKwh[0]).toBe(3);
    expect(capacitiesKwh[27]).toBe(30);
    expect(capacitiesKwh.every((c, i) => c === 3 + i)).toBe(true);
    expect(REFERENCE.weatherYears).toEqual([...DEFAULT_MULTI_YEAR_YEARS]);
    expect(REFERENCE.weatherYears).toHaveLength(15);
    expect(REFERENCE.ledger.operatingYears).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(capacitiesKwh.length).toBe(scope.sizeCount);
    const facts = demoFacts();
    expect([capacitiesKwh[0], capacitiesKwh[capacitiesKwh.length - 1]]).toEqual([facts.minKwh, facts.maxKwh]);
  });

  it("holds a finite, complete ledger matrix", () => {
    const { avoidedImportKwh, lostExportKwh, capacitiesKwh: caps, operatingYears } = REFERENCE.ledger;
    expect(avoidedImportKwh).toHaveLength(caps.length);
    expect(lostExportKwh).toHaveLength(caps.length);
    for (let i = 0; i < caps.length; i += 1) {
      expect(avoidedImportKwh[i]).toHaveLength(operatingYears.length);
      expect(lostExportKwh[i]).toHaveLength(operatingYears.length);
      for (const v of [...avoidedImportKwh[i], ...lostExportKwh[i]]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("derives the planning capacity from the stored SPEICHERGRENZE full-cycle sweep (250 cycles, 80 % remainder)", () => {
    const { sweepKwh, fullCyclesBySize, minimumFullCyclesPerYear, planningRemainingFraction } = REFERENCE.sizing;
    expect(sweepKwh).toEqual([...capacitiesKwh]);
    let technical = 0;
    sweepKwh.forEach((size, i) => {
      if (fullCyclesBySize[i] >= minimumFullCyclesPerYear) technical = size;
    });
    expect(technical).toBeGreaterThan(0);
    expect(REFERENCE.sizing.technicalBoundaryKwh).toBe(technical);
    expect(REFERENCE.sizing.planningCapacityKwh).toBe(Math.ceil(technical / planningRemainingFraction));
    expect(PLANNING_KWH).toBe(REFERENCE.sizing.planningCapacityKwh);
    expect(capacitiesKwh).toContain(PLANNING_KWH);
    expect(REFERENCE.system.backupReserveKwh).toBe(0);
  });

  it("contains no personal data: only generic reference coordinates and system sizes", () => {
    const json = JSON.stringify(REFERENCE);
    expect(json).not.toMatch(/@|mail|straße|strasse|iban|customer|kunde/i);
    expect(REFERENCE.system.locationLabel).toContain("anonymer Referenzpunkt");
  });
});

describe("pricing the stored ledger", () => {
  const prices = { buy: 32, feed: 8 };
  const ledgerAt = (c: number) => {
    const i = capacitiesKwh.indexOf(c);
    return { dI: REFERENCE.ledger.avoidedImportKwh[i], dE: REFERENCE.ledger.lostExportKwh[i] };
  };
  const independent = (c: number, horizon: number, g: number, p1Ct: number, fCt: number) => {
    const { dI, dE } = ledgerAt(c);
    let sum = 0;
    for (let t = 1; t <= horizon; t += 1) sum += dI[t - 1] * (p1Ct / 100) * (1 + g) ** (t - 1) - dE[t - 1] * (fCt / 100);
    return sum;
  };

  it("matches an independent evaluation of the benefit formula for all 28 sizes, 3 growth scenarios and both horizons", () => {
    const priced = priceReference(prices);
    expect([...rates]).toEqual([1, 2, 3]);
    for (const c of capacitiesKwh) {
      for (const rate of rates) {
        for (const period of periods) {
          expect(amounts(priced, c, period, rate).benefit).toBeCloseTo(independent(c, period, rate / 100, prices.buy, prices.feed), 6);
        }
      }
    }
  });

  it("re-prices without a new simulation: price changes follow the formula exactly", () => {
    for (const [buy, feed] of [[40, 8], [32, 0], [0, 8], [25.5, 12.34], [100, 100]] as const) {
      const priced = priceReference({ buy, feed });
      for (const c of [3, PLANNING_KWH, 17, 30]) {
        for (const period of periods) {
          expect(amounts(priced, c, period, 2).benefit).toBeCloseTo(independent(c, period, 0.02, buy, feed), 6);
        }
      }
    }
  });

  it("splits the benefit into avoided cost minus lost feed-in revenue and carries the energies", () => {
    const priced = priceReference(prices);
    for (const c of capacitiesKwh) {
      for (const period of periods) {
        const a = amounts(priced, c, period, DEFAULT_RATE);
        expect(a.saved - a.lost).toBeCloseTo(a.benefit, 6);
        const { dI, dE } = ledgerAt(c);
        expect(a.avoidedGrid).toBeCloseTo(dI.slice(0, period).reduce((s, v) => s + v, 0), 6);
        expect(a.lostExport).toBeCloseTo(dE.slice(0, period).reduce((s, v) => s + v, 0), 6);
      }
    }
  });

  it("is linear in the purchase price when the feed-in tariff is zero, and in the tariff when the purchase price is zero", () => {
    const one = amounts(priceReference({ buy: 10, feed: 0 }), PLANNING_KWH, 15, 3).benefit;
    const two = amounts(priceReference({ buy: 20, feed: 0 }), PLANNING_KWH, 15, 3).benefit;
    expect(two).toBeCloseTo(2 * one, 6);
    const f1 = amounts(priceReference({ buy: 0, feed: 5 }), PLANNING_KWH, 10, 1).benefit;
    const f2 = amounts(priceReference({ buy: 0, feed: 10 }), PLANNING_KWH, 10, 1).benefit;
    expect(f2).toBeCloseTo(2 * f1, 6);
    expect(f1).toBeLessThan(0);
  });

  it("uses exactly the economics package for every price-growth scenario", () => {
    const priced = priceReference(prices);
    for (const scenario of PRICE_GROWTH_SCENARIOS_V1) {
      const direct = calculateStorageBenefit(
        referenceLedger(),
        {
          importTariff: { grossVariablePriceEurPerKwh: 0.32 },
          annualPriceGrowth: scenario.annualGrowth,
          feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.08 }] },
        },
        scenario,
      );
      const viaDemo = priced.get(Math.round(scenario.annualGrowth * 100))!;
      for (const [i, capacity] of direct.capacities.entries()) {
        expect(viaDemo.capacities[i].cumulativeBenefit10Eur).toBe(capacity.cumulativeBenefit10Eur);
        expect(viaDemo.capacities[i].cumulativeBenefit15Eur).toBe(capacity.cumulativeBenefit15Eur);
      }
    }
  });

  it("orders the growth scenarios at the planning size (1 % < 2 % < 3 %) at default prices", () => {
    const priced = priceReference(initialPrices);
    for (const period of periods) {
      const [a, b, c] = rates.map((r) => amounts(priced, PLANNING_KWH, period, r).benefit);
      expect(a).toBeLessThan(b);
      expect(b).toBeLessThan(c);
    }
  });

  it("rejects invalid prices through the economics package instead of returning a number", () => {
    expect(() => priceReference({ buy: -1, feed: 8 })).toThrow();
    expect(() => priceReference({ buy: Number.NaN, feed: 8 })).toThrow();
  });
});

describe("frozen headline of the reference example", () => {
  it("is the engine result at the derived planning capacity (9 kWh), 2 %, 32 / 8 ct/kWh", () => {
    const h = headlineAmounts();
    expect(PLANNING_KWH).toBe(9);
    expect(Math.round(h[10].benefit)).toBe(4676);
    expect(Math.round(h[15].benefit)).toBe(7184);
  });
});

describe("the day of the process animation", () => {
  it("is 24 plausible hourly values of the planning capacity", () => {
    const { day } = REFERENCE;
    expect(day.hours).toHaveLength(24);
    expect(day.capacityKwh).toBe(PLANNING_KWH);
    expect(REFERENCE.weatherYears).toContain(day.weatherYear);
    for (const h of day.hours) {
      for (const v of [h.pvKwh, h.loadKwh, h.batteryChargeKwh, h.batteryDischargeKwh]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
      // PV is the only charging source in this scenario (no EV, no grid charging of the usable range).
      expect(h.batteryChargeKwh).toBeLessThanOrEqual(h.pvKwh + 1e-9);
      expect(h.batteryChargeKwh === 0 || h.batteryDischargeKwh === 0).toBe(true);
    }
    expect(day.hours.some((h) => h.pvKwh > 0)).toBe(true);
    expect(day.hours.some((h) => h.batteryChargeKwh > 0)).toBe(true);
    expect(day.hours.some((h) => h.batteryDischargeKwh > 0)).toBe(true);
  });
});
