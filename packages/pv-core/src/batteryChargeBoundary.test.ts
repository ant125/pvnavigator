import { describe, expect, it } from "vitest";
import {
  BATTERY_MODEL_VERSION,
  calculateBatterySimulation,
  DEFAULT_BATTERY_SPEC,
  type BatterySpec,
} from "./battery";

/**
 * Battery model 1.3.1: normal charging boundary.
 *
 *   E_raw    = min(PV_rem, E_free / η_chg, remaining charge budget)
 *   E_stored = E_raw · η_chg
 *
 * E_free = (maxSoc − SoC)·C is stored (internal) energy. Up to 1.3.0 the
 * input before losses was capped at E_free, so a full charge stored only
 * E_free · η_chg. Steps in which E_free / η_chg does not bind keep the 1.3.0
 * arithmetic exactly.
 */
const DT = 0.25;
const ETA_HYBRID = 0.98 * 0.99; // pvToBattery · chemical charge, as resolved in the kernel
const ETA_ROUNDTRIP = Math.sqrt(0.94);
const clean: BatterySpec = { ...DEFAULT_BATTERY_SPEC, auxiliaryPowerW: 0, selfDischargePerMonth: 0 };
const z = (n: number) => new Array<number>(n).fill(0);
const run = (pv: number[], C: number, R: number, spec: BatterySpec = clean, load = z(pv.length)) =>
  calculateBatterySimulation(load, pv, C, spec, R, { timeStepHours: DT, includeHourly: true });

/** Per-step AC/DC checks shared by the scenarios below. */
function expectStepBalances(
  res: ReturnType<typeof run>,
  pv: number[],
  load: number[],
  C: number,
  maxSoc = 1,
) {
  for (let h = 0; h < pv.length; h++) {
    // AC bus: pv + import + discharge = load + aux + charge + export (aux = 0 here).
    const lhs = pv[h] + res.hourlyGridImportKwh![h] + res.hourlyDischargeKwh![h];
    const rhs = load[h] + res.hourlyChargeKwh![h] + res.hourlyGridExportKwh![h];
    expect(Math.abs(lhs - rhs)).toBeLessThan(1e-12);
    expect(res.socHourly[h]).toBeLessThanOrEqual(maxSoc);
    expect(res.socHourly[h] * C).toBeGreaterThanOrEqual(-1e-12);
  }
  expect(Math.abs(res.energyBalanceErrorKwh)).toBeLessThan(1e-9);
}

describe("normal charging boundary (battery model 1.3.1)", () => {
  it("is model 1.3.1", () => {
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
  });

  for (const soc0 of [0.9, 0.95, 0.99, 1.0]) {
    it(`SoC ${Math.round(soc0 * 100)} %: ample PV fills exactly to maxSoc; stored = E_free`, () => {
      const C = 10;
      const pv = [5, 5, 5];
      const res = run(pv, C, soc0 * C); // reserve = start SoC, no self-discharge → no maintenance
      const free = (1 - soc0) * C;
      expect(res.hourlyChargeKwh![0]).toBeCloseTo(free / ETA_HYBRID, 12);
      expect(res.socHourly[0]).toBe(1);
      // Full battery: later steps take nothing; all PV is exported.
      expect(res.hourlyChargeKwh![1]).toBe(0);
      expect(res.hourlyGridExportKwh![1]).toBe(5);
      // Stored energy is E_free (not E_free · η as in ≤ 1.3.0), losses = raw − stored.
      expect(res.totalChargedStoredKwh).toBeCloseTo(free, 12);
      expect(res.chargeLossKwh).toBeCloseTo(free / ETA_HYBRID - free, 12);
      expect(res.chargeLossPvToBatteryKwh + res.chargeLossChemicalKwh).toBeCloseTo(res.chargeLossKwh, 12);
      expectStepBalances(res, pv, z(3), C);
    });
  }

  it("insufficient PV: the whole surplus charges, stored = PV · η_chg (boundary not binding, 1.3.0 arithmetic)", () => {
    const C = 10;
    const pv = [0.1];
    const res = run(pv, C, 9); // free 1 kWh needs 1/η ≈ 1.031 kWh of PV
    expect(res.hourlyChargeKwh![0]).toBe(0.1);
    // Bit-identical to the pre-1.3.1 two-stage arithmetic.
    expect(res.totalChargedStoredKwh).toBe(0.1 * 0.98 * 0.99);
    expect(res.socHourly[0]).toBe(0.9 + (0.1 * 0.98 * 0.99) / C);
    expect(res.hourlyGridExportKwh![0]).toBe(0);
  });

  it("power limit binds before the boundary: raw = P·Δt until the remaining E_free / η fits", () => {
    const spec: BatterySpec = { ...clean, maxChargePowerKw: 2 };
    const C = 10;
    const pv = [5, 5, 5];
    const res = run(pv, C, 9, spec); // free 1 kWh → 1.03 kWh raw > 2 kW · 0.25 h = 0.5 kWh
    expect(res.hourlyChargeKwh![0]).toBe(0.5);
    expect(res.hourlyChargeKwh![1]).toBe(0.5);
    expect(res.socHourly[1]).toBeLessThan(1);
    // Third step: the rest (1 − 2 · 0.5 · η) / η fits the budget and fills exactly.
    expect(res.hourlyChargeKwh![2]).toBeCloseTo((1 - 2 * 0.5 * ETA_HYBRID) / ETA_HYBRID, 12);
    expect(res.socHourly[2]).toBe(1);
    expectStepBalances(res, pv, z(3), C);
  });

  it("consecutive intervals from empty: charges until exactly full, never above", () => {
    const C = 3;
    const pv = new Array<number>(12).fill(0.4);
    const res = run(pv, C, 0);
    const firstFull = res.socHourly.findIndex((s) => s === 1);
    expect(firstFull).toBeGreaterThan(0);
    for (let h = 0; h < firstFull; h++) expect(res.hourlyChargeKwh![h]).toBe(0.4);
    for (let h = firstFull + 1; h < pv.length; h++) {
      expect(res.socHourly[h]).toBe(1);
      expect(res.hourlyChargeKwh![h]).toBe(0);
    }
    expect(res.totalChargedStoredKwh).toBeCloseTo(C, 12);
    expectStepBalances(res, pv, z(pv.length), C);
  });

  it("reserve maintenance then normal charging share one budget and fill exactly", () => {
    const spec: BatterySpec = { ...DEFAULT_BATTERY_SPEC, auxiliaryPowerW: 0 }; // with self-discharge
    for (const R of [1.5, 2.25]) {
      const C = 8;
      const pv = new Array<number>(200).fill(1);
      const res = run(pv, C, R, spec);
      // After filling, every step restores the self-discharge and stays exactly full.
      const tail = res.socHourly.slice(150);
      expect(tail.every((s) => s === 1)).toBe(true);
      expect(res.gridToReserveKwh).toBe(0); // ample PV, never grid
      expect(res.reserveDeficitSteps).toBe(0);
      expectStepBalances(res, pv, z(pv.length), C);
    }
  });

  it("degraded effective capacity (C = 8.1 kWh) and maxSoc < 1 are filled exactly to maxSoc", () => {
    const pv = new Array<number>(40).fill(0.9);
    const degraded = run(pv, 8.1, 0);
    expect(degraded.socHourly[39]).toBe(1);
    expectStepBalances(degraded, pv, z(40), 8.1);
    const capped: BatterySpec = { ...clean, depthOfDischarge: 0.9 };
    const res = run(pv, 8.1, 0, capped);
    expect(res.socHourly[39]).toBe(0.9);
    expect(Math.max(...res.socHourly)).toBe(0.9);
    expectStepBalances(res, pv, z(40), 8.1, 0.9);
  });

  it("legacy roundtrip branch uses its own η_chg = √η_rt", () => {
    const spec: BatterySpec = { ...clean, efficiencyModel: "roundtrip", roundtripEfficiency: 0.94 };
    const C = 10;
    const pv = [5, 5];
    const res = run(pv, C, 9, spec);
    expect(res.hourlyChargeKwh![0]).toBeCloseTo(1 / ETA_ROUNDTRIP, 12);
    expect(res.socHourly[0]).toBe(1);
    expect(res.totalChargedStoredKwh).toBeCloseTo(1, 12);
    expectStepBalances(res, pv, z(2), C);
  });

  it("annual run with self-discharge, load and reserve: balance closes, SoC never above maxSoc", () => {
    const n = 35040;
    const load = Array.from({ length: n }, (_, i) => 0.08 + 0.12 * Math.sin(i / 40) ** 2);
    const pv = Array.from({ length: n }, (_, i) => {
      const h = (i % 96) / 4;
      return h > 6 && h < 18 ? 1.2 * Math.sin(((h - 6) / 12) * Math.PI) : 0;
    });
    for (const R of [0, 1.5, 3]) {
      const res = run(pv, 6, R, { ...DEFAULT_BATTERY_SPEC }, load);
      expect(Math.abs(res.energyBalanceErrorKwh)).toBeLessThan(1e-8);
      expect(Math.max(...res.socHourly)).toBeLessThanOrEqual(1);
      // The battery reaches full charge on sunny days (asymptotic before 1.3.1).
      expect(res.socHourly.some((s) => s === 1)).toBe(true);
    }
  });
});
