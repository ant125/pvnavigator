/**
 * Economics on a real B6 ledger: one physics run, many price evaluations.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  prepareScenario,
  simulateOperatingYears,
  type OperatingYearSimulationResult,
} from "@energy-simulation/core";
import {
  calculateStorageBenefit,
  calculateStorageBenefitScenarios,
  type FeedInTariffSchedule,
} from "../src/index";

const STEPS = 35_040;

function seasonalPv(year: number): number[] {
  const out = new Array<number>(STEPS);
  for (let i = 0; i < STEPS; i++) {
    const day = Math.floor(i / 96);
    const hour = (i % 96) / 4;
    const season = 0.55 + 0.45 * Math.cos(((day - 172) / 365) * 2 * Math.PI);
    const sun = hour > 6 && hour < 20 ? Math.sin(((hour - 6) / 14) * Math.PI) : 0;
    out[i] = 1.6 * season * sun * (1 + 0.03 * ((year % 7) - 3));
  }
  return out;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const FEED_IN: FeedInTariffSchedule = {
  segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }],
};

async function simulateOnce(): Promise<OperatingYearSimulationResult> {
  const scenario = await prepareScenario({
    annualConsumptionKWh: 4500,
    pvSystemKwP: 9,
    latitude: 48.14,
    longitude: 11.58,
    tiltDeg: 30,
    azimuthDeg: 180,
    years: [2018, 2019],
    getPvForYear: seasonalPv,
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  });
  return simulateOperatingYears(scenario, {
    nominalCapacitiesKwh: [3, 6, 10],
    backupReserveKwh: 2.5,
    onProgress: () => new Promise((r) => setImmediate(r)),
  });
}

describe("economics on the B6 ledger", () => {
  it("re-prices the same frozen ledger without running physics again", async () => {
    const ledger = deepFreeze(await simulateOnce());
    const snapshot = JSON.stringify(ledger);

    const base = calculateStorageBenefitScenarios(ledger, {
      importTariff: { grossVariablePriceEurPerKwh: 0.35 },
      feedInTariff: FEED_IN,
    });
    const higher = calculateStorageBenefitScenarios(ledger, {
      importTariff: { grossVariablePriceEurPerKwh: 0.42 },
      feedInTariff: FEED_IN,
    });
    // Synchronous, pure: results, not promises; ledger untouched.
    expect(Array.isArray(base)).toBe(true);
    expect(JSON.stringify(ledger)).toBe(snapshot);

    // Same ΔI/ΔE in every price evaluation; only the prices differ.
    for (let s = 0; s < base.length; s++) {
      base[s].capacities.forEach((c, i) => {
        c.annual.forEach((a, t) => {
          const h = higher[s].capacities[i].annual[t];
          expect(h.avoidedImportKwh).toBe(a.avoidedImportKwh);
          expect(h.lostExportKwh).toBe(a.lostExportKwh);
          expect(h.lostFeedInRevenueEur).toBe(a.lostFeedInRevenueEur);
          expect(h.avoidedImportCostEur).toBeCloseTo((a.avoidedImportCostEur * 0.42) / 0.35, 9);
        });
      });
    }
    // ΔI/ΔE are taken unchanged from the ledger means.
    const c6t15 = ledger.results.find((r) => r.nominalCapacityKwh === 6 && r.operatingYear === 15)!;
    const a6t15 = base[0].capacities.find((c) => c.nominalCapacityKwh === 6)!.annual[14];
    expect(a6t15.avoidedImportKwh).toBe(c6t15.mean.avoidedImportKwh);
    expect(a6t15.lostExportKwh).toBe(c6t15.mean.lostExportKwh);
  }, 120_000);

  it("p = f = q: B_t = −q · (standby + losses + ΔSoC) — losses are not counted twice", async () => {
    const ledger = await simulateOnce();
    const q = 0.3;
    const result = calculateStorageBenefit(ledger, {
      importTariff: { grossVariablePriceEurPerKwh: q },
      annualPriceGrowth: 0,
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: q }] },
    });
    for (const c of result.capacities) {
      for (const a of c.annual) {
        const row = ledger.results.find(
          (r) => r.nominalCapacityKwh === c.nominalCapacityKwh && r.operatingYear === a.operatingYear,
        )!;
        const n = row.weatherYears.length;
        const extraConsumption =
          row.weatherYears.reduce((s, w) => s + w.auxiliaryKwh + w.batteryLossesKwh + w.socDeltaKwh, 0) / n;
        expect(a.benefitEur).toBeCloseTo(-q * extraConsumption, 6);
      }
    }
    // The reserve (2.5 kWh) covers the aged 3 kWh battery from year 9
    // (C_eff = 3 · 0.83 = 2.49): a signed, negative benefit is kept.
    const ledgerRow = ledger.results.find((r) => r.nominalCapacityKwh === 3 && r.operatingYear === 15)!;
    expect(ledgerRow.reserveCoversCapacity).toBe(true);
    const priced = calculateStorageBenefit(ledger, {
      importTariff: { grossVariablePriceEurPerKwh: 0.35 },
      annualPriceGrowth: 0.02,
      feedInTariff: FEED_IN,
    }).capacities.find((c) => c.nominalCapacityKwh === 3)!.annual[14];
    expect(priced.avoidedImportKwh).toBeLessThan(0);
    expect(priced.benefitEur).toBeLessThan(0);
  }, 120_000);

  it("never imports physics", () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));
    expect(pkg.dependencies ?? {}).toEqual({});
    const srcDir = join(__dirname, "..", "src");
    for (const file of readdirSync(srcDir)) {
      const source = readFileSync(join(srcDir, file), "utf8");
      const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
      for (const spec of imports) expect(spec.startsWith("./"), `${file}: ${spec}`).toBe(true);
    }
  });
});
