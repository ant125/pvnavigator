import { describe, expect, it } from "vitest";
import {
  BATTERY_MODEL_VERSION,
  calculateBatterySimulation,
  DEFAULT_BATTERY_SPEC,
  modelVersionHasReserveMaintenance,
  RESERVE_MAINTENANCE_MODEL_VERSION,
} from "./battery";
import { powerLimitCurveForModelVersion } from "./batteryPowerLimit";

// Physical-model 1.3.0: automatic backup-reserve maintenance (unchanged in 1.3.1).
const DT = 0.25;
const N_YEAR = 35040;
const ETA_IN = 0.98 * 0.99; // pvToBattery x chemical charge
const idle = { ...DEFAULT_BATTERY_SPEC, auxiliaryPowerW: 0 } as const;
const z = (n: number) => new Array<number>(n).fill(0);
const run = (load: number[], pv: number[], C: number, R: number, spec = idle) =>
  calculateBatterySimulation(load, pv, C, spec, R, { timeStepHours: DT, includeHourly: true });
const rStep = Math.pow(Math.pow(1 - 0.01, 1 / ((365 * 24) / 12)), DT);

describe("reserve maintenance (battery model 1.3.0)", () => {
  it("exposes the version helpers", () => {
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
    expect(RESERVE_MAINTENANCE_MODEL_VERSION).toBe("1.3.0");
    expect(modelVersionHasReserveMaintenance("1.3.0")).toBe(true);
    expect(modelVersionHasReserveMaintenance("1.3.1")).toBe(true);
    expect(modelVersionHasReserveMaintenance("1.2.0")).toBe(false);
    expect(powerLimitCurveForModelVersion("1.2.0")).toBe("current");
    expect(powerLimitCurveForModelVersion("1.3.0")).toBe("current");
    expect(powerLimitCurveForModelVersion("1.3.1")).toBe("current");
  });

  it("isolated reserve: annual restoration equals N·R·(1−r_step), paid by the grid via η_in", () => {
    for (const R of [1.5, 2, 3]) {
      const res = run(z(N_YEAR), z(N_YEAR), 10, R);
      const stored = N_YEAR * R * (1 - rStep);
      expect(res.reserveRestoredStoredKwh).toBeCloseTo(stored, 6);
      expect(res.gridToReserveKwh).toBeCloseTo(stored / ETA_IN, 6);
      expect(res.pvToReserveKwh).toBe(0);
      expect(res.reserveDeficitEndKwh).toBe(0);
      expect(res.gridToHouseholdKwh).toBe(0);
      expect(res.batteryToHouseholdKwh).toBe(0);
      expect(res.totalDischargedKwh).toBe(0);
      expect(res.socEndKwh).toBeCloseTo(R, 9);
      expect(Math.abs(res.energyBalanceErrorKwh)).toBeLessThan(1e-9);
    }
  });

  it("reserve-free runs carry no reserve flow", () => {
    const load = Array.from({ length: 2000 }, (_, i) => 0.05 + 0.1 * Math.sin(i / 50) ** 2);
    const pv = Array.from({ length: 2000 }, (_, i) => Math.max(0, 0.3 * Math.sin(i / 90)));
    const res = run(load, pv, 8, 0);
    expect(res.gridToReserveKwh).toBe(0);
    expect(res.pvToReserveKwh).toBe(0);
    expect(res.reserveRestoredStoredKwh).toBe(0);
    expect(res.reserveChargeLossKwh).toBe(0);
    expect(res.reserveDeficitEndKwh).toBe(0);
  });

  it("restores from PV surplus first, then the grid, within one shared budget", () => {
    const deficitRaw = (2 * (1 - rStep)) / ETA_IN; // AC-side energy for one step's self-discharge
    // Step 0: PV smaller than the deficit → all PV goes to the reserve, the grid pays the rest.
    const small = run(z(3), [2e-6, 0, 0], 10, 2);
    expect(small.hourlyPvToReserveKwh![0]).toBeCloseTo(2e-6, 15);
    expect(small.hourlyGridToReserveKwh![0]).toBeCloseTo(deficitRaw - 2e-6, 12);
    expect(small.hourlyGridExportKwh![0]).toBe(0);
    expect(small.hourlyPvToReserveKwh![1]).toBe(0);
    expect(small.hourlyGridToReserveKwh![1]).toBeCloseTo(deficitRaw, 12);
    // PV larger than the deficit → no grid; the remainder charges the normal capacity.
    const big = run(z(3), [4e-4, 0, 0], 10, 2);
    expect(big.hourlyPvToReserveKwh![0]).toBeCloseTo(deficitRaw, 12);
    expect(big.hourlyGridToReserveKwh![0]).toBe(0);
    expect(big.hourlyChargeKwh![0]).toBeGreaterThan(big.hourlyPvToReserveKwh![0]);
    // Never charged above the target by the maintenance itself.
    for (let i = 0; i < 3; i++) expect(small.socHourly[i] * 10).toBeLessThanOrEqual(2 + 1e-12);
  });

  it("a power-limited charge path leaves a recorded deficit that later steps restore", () => {
    const spec = { ...idle, maxChargePowerKw: 1e-5 };
    const res = run(z(40), z(40), 10, 2, spec);
    expect(res.reserveDeficitSteps).toBeGreaterThan(0);
    expect(res.reserveDeficitMaxKwh).toBeGreaterThan(0);
    // Chargeable per step ≤ P·dt (raw AC side); restoration never exceeds the budget.
    for (const g of res.hourlyGridToReserveKwh!) expect(g).toBeLessThanOrEqual(1e-5 * DT + 1e-15);
  });

  it("reserve ≥ capacity: effective reserve equals the capacity, shortfall recorded, no ordinary discharge", () => {
    const res = run(z(2000).map(() => 0.05), z(2000), 3, 5);
    expect(res.reserveTargetKwh).toBeCloseTo(3, 9);
    expect(res.reserveCapacityShortfallKwh).toBeCloseTo(2, 9);
    expect(res.batteryToHouseholdKwh).toBe(0);
    expect(res.gridToHouseholdKwh).toBeCloseTo(2000 * 0.05, 9);
  });

  it("zero self-discharge needs no maintenance", () => {
    const res = run(z(N_YEAR), z(N_YEAR), 10, 2, { ...idle, selfDischargePerMonth: 0 });
    expect(res.gridToReserveKwh).toBe(0);
    expect(res.reserveRestoredStoredKwh).toBe(0);
  });

  it("household and PV AC balances close with reserve flows (grid import excludes the reserve)", () => {
    const n = 4000;
    const load = Array.from({ length: n }, (_, i) => 0.03 + 0.12 * Math.max(0, Math.sin(i / 30)));
    const pv = Array.from({ length: n }, (_, i) => Math.max(0, 0.4 * Math.sin(i / 70)));
    const res = run(load, pv, 6, 2, { ...DEFAULT_BATTERY_SPEC });
    const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
    // Whole-run AC bus: PV + grid(household, aux) + discharge = load + aux + charge path + export.
    const lhs = sum(pv) + sum(res.hourlyGridImportKwh!) + sum(res.hourlyDischargeKwh!);
    const rhs = sum(load) + res.auxiliaryConsumptionKwh + sum(res.hourlyChargeKwh!) + sum(res.hourlyGridExportKwh!);
    expect(Math.abs(lhs - rhs)).toBeLessThan(1e-9);
    expect(res.gridToReserveKwh).toBeGreaterThan(0);
    expect(Math.abs(res.energyBalanceErrorKwh)).toBeLessThan(1e-9);
    // Per-step PV identity: direct + charge path + export = PV.
    for (let i = 0; i < n; i++) {
      const direct = Math.min(pv[i], load[i]);
      expect(direct + res.hourlyChargeKwh![i] + res.hourlyGridExportKwh![i]).toBeLessThanOrEqual(pv[i] + 1e-9);
    }
  });
});
