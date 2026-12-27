import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { deriveRecommendedInitialCapacityKwh } from "../speicherRecommendation";
import { modelEfficiencies } from "./speichermodellBattery";
import {
  AUX_PRODUCTION_POWER_W,
  AUX_SENSITIVITY,
  AUX_SENSITIVITY_POWERS_W,
  CHARGE_BOUNDARY_MATRIX,
  DIMENSIONING_STABILITY,
  EFFICIENCY_SETS,
  NUMERICAL_STUDIES,
  REFERENCE_SCENARIOS,
  RESERVE_DIMENSIONING_BARS,
  RESERVE_DIMENSIONING_CONFIGURATIONS,
  SENSITIVITY_RANGES,
  STABILITY_RESERVES_KWH,
  STUDY_REF_IDS,
  STUDY_REF_SITES,
  VALIDATION_SCOPE_CARDS,
  WEATHER_YEAR_SPREAD,
  chargeBoundaryRunCount,
  efficiencySetRoundTrip,
  stabilityConfigurationCount,
} from "./speichermodellValidation";

const MANIFEST = fileURLToPath(
  new URL("../../../../../docs/internal/speichermodell-numerical-evidence.md", import.meta.url)
);

describe("speichermodellValidation: owner's numerical investigations (sections 13 and 14)", () => {
  it("defines exactly the three internal studies V1 to V3 with the specified metadata", () => {
    expect(NUMERICAL_STUDIES.map((s) => s.id)).toEqual(["V1", "V2", "V3"]);
    const [v1, v2, v3] = NUMERICAL_STUDIES;
    expect([v1.periodLabel, v1.period, v1.models]).toEqual(["Datum", "26. Dezember 2026", "1.2.0"]);
    expect([v2.periodLabel, v2.period, v2.models]).toEqual(["Zeitraum", "Dezember 2026", "1.2.0 und 1.3.0"]);
    expect([v3.periodLabel, v3.period, v3.models]).toEqual(["Zeitraum", "Dezember 2026", "1.3.1"]);
    // study identifiers must not collide with the external source numbers [1] [2] [13] [14]
    for (const study of NUMERICAL_STUDIES) expect(study.id).toMatch(/^V[1-3]$/);
  });

  it("has unique reference ids and every id of STUDY_REF_IDS has exactly one site", () => {
    const ids = Object.values(STUDY_REF_IDS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(STUDY_REF_SITES.map((s) => s.refId).sort()).toEqual([...ids].sort());
  });

  it("every evidence id used by the article exists in the evidence manifest", () => {
    const manifest = readFileSync(MANIFEST, "utf8");
    const used = new Set<string>([
      ...STUDY_REF_SITES.flatMap((s) => s.evidence),
      ...VALIDATION_SCOPE_CARDS.map((c) => c.evidence),
    ]);
    expect(used.size).toBeGreaterThan(20);
    for (const id of used) {
      expect(manifest, id).toMatch(new RegExp(`\\| ${id} \\|`));
    }
    // the manifest does not list claims that the article does not use
    const listed = [...manifest.matchAll(/^\| (E-1[34]-\d{2}) \|/gm)].map((m) => m[1]);
    expect(new Set(listed)).toEqual(used);
  });

  it("the manifest contains no credentials, private data or raw research output", () => {
    const manifest = readFileSync(MANIFEST, "utf8");
    expect(manifest).not.toMatch(/@[a-z0-9-]+\.(com|de)|api[_-]?key|secret|token|password|service_role/i);
    expect(manifest).not.toMatch(/\/Users\//);
  });

  it("derives the 450 annual runs and the 20 comparison configurations from the matrices", () => {
    expect(chargeBoundaryRunCount()).toBe(450);
    expect(CHARGE_BOUNDARY_MATRIX.capacitiesKwh).toEqual([5, 10, 15]);
    expect(CHARGE_BOUNDARY_MATRIX.reservesKwh).toEqual([0, 2]);
    expect(stabilityConfigurationCount()).toBe(20);
    expect(STABILITY_RESERVES_KWH).toEqual([0, 1.5, 2, 3]);
    const cards = Object.fromEntries(VALIDATION_SCOPE_CARDS.map((c) => [c.count, c]));
    expect(Object.keys(cards).map(Number).sort((a, b) => a - b)).toEqual([20, 96, 242, 420, 450]);
    expect(cards[450].model).toBe("Modell 1.3.1");
    expect(cards[96].study).toBe("V1");
    // 420 = 15 weather years · 28 capacities (3 to 30 kWh)
    expect(15 * 28).toBe(420);
  });

  it("the dimensioning table agrees with the production planning formula ⌈(C_tech + R)/0,8⌉", () => {
    expect(DIMENSIONING_STABILITY.map((r) => r.scenario)).toEqual(["A", "B", "C", "D", "E"]);
    for (const row of DIMENSIONING_STABILITY) {
      STABILITY_RESERVES_KWH.forEach((reserve, i) => {
        const production = deriveRecommendedInitialCapacityKwh({
          technicalSizeKwh: row.technicalLimitKwh,
          backupReserveKwh: reserve,
        });
        expect(row.initialCapacityKwh[i], `${row.scenario} R=${reserve}`).toBe(production);
      });
    }
  });

  it("reproduces the corrected round-trip efficiencies from the parameter products", () => {
    const [reference, b, c] = EFFICIENCY_SETS;
    // the reference set is the production model
    const eff = modelEfficiencies();
    expect(reference.conversion).toBe(eff.etaPvToBat);
    expect(reference.conversion).toBe(eff.etaBatToAc);
    expect(reference.internal).toBe(eff.etaChemCh);
    expect(reference.internal).toBe(eff.etaChemDis);
    expect(efficiencySetRoundTrip(reference)).toBeCloseTo(eff.etaRoundTrip, 12);
    expect(efficiencySetRoundTrip(reference) * 100).toBeCloseTo(94.13, 2);
    // B: 0,96 · √0,96 · √0,96 · 0,96 = 0,96³ = 0,884736; C: 0,94³ = 0,830584
    expect(efficiencySetRoundTrip(b)).toBeCloseTo(0.96 ** 3, 12);
    expect(efficiencySetRoundTrip(b)).toBeCloseTo(0.884736, 9);
    expect(efficiencySetRoundTrip(c)).toBeCloseTo(0.94 ** 3, 12);
    expect(efficiencySetRoundTrip(c)).toBeCloseTo(0.830584, 9);
    expect((efficiencySetRoundTrip(b) * 100).toFixed(2)).toBe("88.47");
    expect((efficiencySetRoundTrip(c) * 100).toFixed(2)).toBe("83.06");
    // the wrong values of the early research text (0,96⁴ and 0,94⁴) are not used
    expect(efficiencySetRoundTrip(b)).not.toBeCloseTo(0.96 ** 4, 3);
    expect(efficiencySetRoundTrip(c)).not.toBeCloseTo(0.94 ** 4, 3);
  });

  it("auxiliary table: archived integer capacities, 15 W is the production assumption", () => {
    expect(AUX_SENSITIVITY_POWERS_W).toEqual([0, 15, 60]);
    expect(AUX_PRODUCTION_POWER_W).toBe(15);
    expect(AUX_SENSITIVITY.map((r) => [r.scenario, ...r.limitKwh])).toEqual([
      ["A", 4, 4, 5],
      ["B", 7, 7, 8],
      ["C", 9, 9, 10],
      ["D", 10, 10, 10],
      ["E", 7, 8, 8],
    ]);
    // 15 W column equals the technical limits of the dimensioning table (no reserve)
    DIMENSIONING_STABILITY.forEach((row, i) => {
      expect(AUX_SENSITIVITY[i].limitKwh[1]).toBe(row.technicalLimitKwh);
    });
    for (const row of AUX_SENSITIVITY) {
      for (const v of row.limitKwh) expect(Number.isInteger(v)).toBe(true);
    }
  });

  it("scenario definitions and sensitivity ranges are internally consistent", () => {
    expect(REFERENCE_SCENARIOS.map((s) => s.id)).toEqual(["A", "B", "C", "D", "E"]);
    for (const range of SENSITIVITY_RANGES) {
      if (range.kind === "observed") {
        expect(range.minKwh!).toBeLessThan(range.maxKwh!);
      } else {
        expect(range.boundKwh!).toBeGreaterThan(0);
      }
    }
    const power = SENSITIVITY_RANGES.find((r) => r.id === "power")!;
    expect(power.boundKwh).toBe(0.25);
    expect(power.outlierKwh).toBe(-1.13);
    expect(Math.abs(power.outlierKwh!)).toBeGreaterThan(power.boundKwh!);
    expect(SENSITIVITY_RANGES.find((r) => r.id === "selfDischarge")!.strict).toBe(true);
  });

  it("Abbildung 14 and 15 data: two bars of 15 configurations; mean above the threshold, 5 of 15 years below", () => {
    expect(RESERVE_DIMENSIONING_CONFIGURATIONS).toBe(DIMENSIONING_STABILITY.length * 3);
    for (const bar of RESERVE_DIMENSIONING_BARS) {
      expect(bar.determined + bar.notDetermined).toBe(RESERVE_DIMENSIONING_CONFIGURATIONS);
    }
    expect(RESERVE_DIMENSIONING_BARS.map((b) => [b.determined, b.notDetermined])).toEqual([
      [1, 14],
      [15, 0],
    ]);
    const w = WEATHER_YEAR_SPREAD;
    expect(w.minCyclesPerYear).toBeLessThan(w.thresholdCyclesPerYear);
    expect(w.maxCyclesPerYear).toBeGreaterThan(w.thresholdCyclesPerYear);
    expect(w.meanCyclesPerYear).toBeGreaterThan(w.thresholdCyclesPerYear);
    expect(w.weatherYears).toBe(15);
    expect(w.yearsBelowThreshold).toBe(5);
    expect(w.meanCyclesPerYear).toBeGreaterThan(w.minCyclesPerYear);
    expect(w.meanCyclesPerYear).toBeLessThan(w.maxCyclesPerYear);
  });
});
