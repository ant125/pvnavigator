import { describe, expect, it } from "vitest";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
} from "../../../../../packages/pv-core";
import { deriveDcFullCycleTechnicalSize, DC_FULL_CYCLES_PER_YEAR_MINIMUM } from "@/lib/speicherRecommendation";

import { C250_CURVES, C250_INTERANNUAL, C250_STUDY } from "./c250Study";
import { evLabel, heatPumpLabel, interannualStatistics, limitLabel, limitSentence } from "./c250StudyDisplay";

const { configurations, capacitiesKwh: sizes } = C250_STUDY;
const byId = (id: string) => {
  const found = C250_CURVES.configurations.find((c) => c.id === id);
  if (!found) throw new Error(id);
  return found;
};

describe("C250 study dataset", () => {
  it("contains the 96 grid configurations with 28 capacities each", () => {
    expect(configurations.map((c) => c.id)).toEqual(
      Array.from({ length: 96 }, (_, i) => `G${String(i + 1).padStart(2, "0")}`)
    );
    expect(sizes).toEqual(DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH);
    expect(C250_STUDY.weatherYears).toEqual(DEFAULT_MULTI_YEAR_YEARS);
    const points = configurations.flatMap((c) => c.meanCycles);
    expect(points).toHaveLength(2688);
    expect(points.every((v) => Number.isFinite(v) && v > 0)).toBe(true);
    // full factorial design: every combination exactly once
    const design = new Set(configurations.map((c) => `${c.pvKwp}/${c.householdKwh}/${c.heatPump}/${c.ev}`));
    expect(design.size).toBe(96);
    expect(C250_STUDY.thresholdCyclesPerYear).toBe(DC_FULL_CYCLES_PER_YEAR_MINIMUM);
    expect(C250_STUDY.backupReserveKwh).toBe(0);
  });

  it("keeps the historical and the current schema version apart", () => {
    const p = C250_STUDY.provenance;
    expect(p.batteryModelVersion).toBe("1.3.1");
    expect(p.originalKernelSchemaVersion).toBe("1.2.0");
    expect(p.recalculation.kernelSchemaVersion).toBe("1.3.0");
    expect(p.recalculation.differingValues).toBe(0);
    // A new model or schema needs a new numerical check before the article may claim one.
    expect(p.recalculation.batteryModelVersion).toBe(BATTERY_MODEL_VERSION);
    expect(p.recalculation.kernelSchemaVersion).toBe(PHYSICAL_KERNEL_SCHEMA_VERSION);
    expect(Object.keys(p.sourceFilesSha256)).toHaveLength(5);
  });

  it("reproduces the monotonicity observations of the article", () => {
    let comparisons = 0;
    let equal = 0;
    let rising = 0;
    let multipleCrossings = 0;
    for (const { meanCycles } of configurations) {
      let crossings = 0;
      for (let i = 1; i < meanCycles.length; i++) {
        comparisons += 1;
        if (meanCycles[i] === meanCycles[i - 1]) equal += 1;
        if (meanCycles[i] > meanCycles[i - 1]) rising += 1;
        if (meanCycles[i] >= 250 !== meanCycles[i - 1] >= 250) crossings += 1;
      }
      if (crossings > 1) multipleCrossings += 1;
    }
    expect({ comparisons, equal, rising, multipleCrossings }).toEqual({
      comparisons: 2592,
      equal: 0,
      rising: 0,
      multipleCrossings: 0,
    });
    expect(C250_STUDY.summary).toEqual({
      annualSimulations: 40320,
      strictlyDecreasingAnnualCurves: 1440,
      annualObservationsAtLimit: 1410,
    });
  });

  it("has the limits that the production rule selects", () => {
    for (const c of configurations) {
      const sizing = deriveDcFullCycleTechnicalSize({
        batterySizes: sizes,
        averageBatteryDischargedKwh: Object.fromEntries(sizes.map((s, i) => [s, c.meanCycles[i] * s])),
        averageDischargeLossBatteryToAcKwh: Object.fromEntries(sizes.map((s) => [s, 0])),
      });
      expect(sizing.technicalSizeKwh, c.id).toBe(c.limitKwh ?? 0);
    }
    expect(configurations.filter((c) => c.limitKwh === null).map((c) => c.id)).toEqual(["G14", "G16"]);
    expect(configurations.filter((c) => (c.meanCycles.at(-1) ?? 0) >= 250)).toHaveLength(0);
  });

  it("reproduces the interannual counts of the article", () => {
    const below = configurations.flatMap((c) =>
      c.yearsBelowThresholdAtLimit === null ? [] : [c.yearsBelowThresholdAtLimit]
    );
    const total = below.reduce((a, b) => a + b, 0);
    expect(below).toHaveLength(94);
    expect(below.filter((n) => n > 0)).toHaveLength(72);
    expect(below.filter((n) => n === 0)).toHaveLength(22);
    expect(total).toBe(260);
    expect(((100 * total) / 1410).toFixed(1)).toBe("18.4");
    expect(Math.max(...below)).toBe(8);
    const eight = configurations.filter((c) => c.yearsBelowThresholdAtLimit === 8);
    expect(eight.map((c) => [c.id, c.meanCycles[sizes.indexOf(c.limitKwh ?? 0)].toFixed(2)])).toEqual([
      ["G51", "250.05"],
      ["G96", "250.82"],
    ]);
  });

  it("has the 15 annual values and statistics of G96 at 15 kWh", () => {
    expect(C250_INTERANNUAL).toMatchObject({ configurationId: "G96", capacityKwh: 15 });
    expect(C250_INTERANNUAL.annualCycles).toHaveLength(15);
    const s = interannualStatistics(C250_INTERANNUAL);
    expect(s.mean).toBeCloseTo(250.8207912261533, 10);
    expect(s.median).toBe(249.77638596863144);
    expect(s.min).toBe(235.10279758729015);
    expect(s.max).toBe(263.59685495809157);
    expect([s.belowThreshold, s.atLeastThreshold]).toEqual([8, 7]);
    expect(s.mean).toBeCloseTo(byId("G96").meanCycles[sizes.indexOf(15)], 10);
  });

  it("describes the highlighted configurations as in the configuration matrix", () => {
    const short = (id: string) => {
      const { pvKwp, householdKwh, heatPump, ev, limitKwh } = byId(id);
      return [pvKwp, householdKwh, heatPump, ev, limitKwh];
    };
    expect(short("G01")).toEqual([4, 2000, false, false, 3]);
    expect(short("G51")).toEqual([10, 2000, false, true, 7]);
    expect(short("G96")).toEqual([15, 6000, true, true, 15]);
    expect(heatPumpLabel(byId("G96"), C250_CURVES)).toBe("Luft/Wasser, 3.000\u00a0kWh pro Jahr");
    expect(evLabel(byId("G96"), C250_CURVES)).toBe("Heimladung mit bis zu 11\u00a0kW");
    const missing =
      "Keine der untersuchten Speicherkapazitäten von 3 bis 30\u00a0kWh erreicht im Jahresmittel 250 äquivalente DC-Vollzyklen.";
    for (const id of ["G14", "G16"]) {
      expect(limitLabel(byId(id), C250_CURVES)).toBe(missing);
      expect(limitSentence(byId(id), C250_CURVES)).toBe(missing);
    }
    expect(limitSentence(byId("G96"), C250_CURVES)).toBe("Technische Speichergrenze: 15\u00a0kWh.");
  });
});
