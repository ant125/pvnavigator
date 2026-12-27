import { describe, expect, it } from "vitest";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  calculateBatterySimulation,
  runPhysicalKernel,
  type BatterySpec,
  type PhysicalKernelBatteryYearResult,
} from "../../../../../packages/pv-core";
import {
  DC_CYCLE_DEMO,
  ENERGY_BALANCE_EXAMPLE_INPUT,
  auxiliaryModel,
  chargeIntervalBalance,
  dcCycleEnergiesFromAc,
  dcCycleEnergiesFromInternal,
  modelEfficiencies,
} from "./speichermodellBattery";
import { formatDeNumber } from "./timeStepEnergy";

/**
 * Part 4 of the article "Physikalisches Speichermodell": section 11
 * (Energiebilanz, Abbildung 9) and section 12 (äquivalente DC-Vollzyklen,
 * Abbildung 10). Every statement is checked against the frozen production
 * kernel (battery model 1.3.1); nothing here changes an expected value of the
 * engine.
 */

const STEP_H = 0.25;
const STEPS = 35040;
const TOL = 1e-6;

const sum = (a: readonly number[]) => a.reduce((s, v) => s + v, 0);

/** Deterministic pseudo-random numbers (no Math.random: reproducible). */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Year = { pv: number[]; load: number[]; evLoad: number[] };

/** Synthetic non-leap year with 15-minute steps: PV day bell with seasons and clouds, evening load, EV evenings. */
function syntheticYear(seed: number): Year {
  const rnd = lcg(seed);
  const pv: number[] = [];
  const load: number[] = [];
  const evLoad: number[] = [];
  for (let i = 0; i < STEPS; i++) {
    const day = Math.floor(i / 96);
    const hour = (i % 96) / 4;
    const season = 0.55 + 0.45 * Math.sin(((day - 80) / 365) * 2 * Math.PI);
    const bell = hour > 5 && hour < 20 ? Math.sin(((hour - 5) / 15) * Math.PI) : 0;
    const cloud = 0.3 + 0.7 * rnd();
    pv.push(Math.max(0, 1.6 * season * bell * cloud));
    const evening = hour >= 17 && hour < 23 ? 0.12 : 0;
    load.push(0.04 + 0.05 * rnd() + evening);
    evLoad.push(day % 2 === 0 && hour >= 18 && hour < 21 ? 0.7 * (0.6 + 0.4 * rnd()) : 0);
  }
  return { pv, load, evLoad };
}

function addSeries(a: number[], b: number[]): number[] {
  return a.map((v, i) => v + b[i]);
}

describe("worked example: energy balance of one charging interval (section 11, Abbildung 9)", () => {
  it("reproduces the table values of the article", () => {
    const b = chargeIntervalBalance();
    expect(ENERGY_BALANCE_EXAMPLE_INPUT).toMatchObject({ usableCapacityKwh: 10, initialSocKwh: 0, reserveKwh: 0, pvKwh: 2, loadKwh: 0.5 });
    expect(formatDeNumber(b.pvKwh, 5)).toBe("2,00000");
    expect(formatDeNumber(b.loadKwh, 5)).toBe("0,50000");
    expect(formatDeNumber(b.auxKwh, 5)).toBe("0,00375");
    expect(formatDeNumber(b.maxChargePathKwh, 2)).toBe("1,25");
    expect(formatDeNumber(b.surplusAfterAuxKwh, 5)).toBe("1,49625");
    expect(formatDeNumber(b.chargePathKwh, 5)).toBe("1,25000");
    expect(formatDeNumber(b.storedKwh, 5)).toBe("1,21275");
    expect(formatDeNumber(b.chargeLossKwh, 5)).toBe("0,03725");
    expect(formatDeNumber(b.exportKwh, 5)).toBe("0,24625");
    expect(formatDeNumber(b.importKwh, 5)).toBe("0,00000");
    expect(Math.abs(b.balanceResidualKwh)).toBeLessThan(1e-12);
    // 2 = 0.5 + 0.00375 + 0.24625 + 0.03725 + 1.21275
    expect(b.loadKwh + b.auxKwh + b.exportKwh + b.chargeLossKwh + b.storedKwh).toBeCloseTo(2, 12);
  });

  it("matches the production kernel for the same single 15-minute step", () => {
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
    const b = chargeIntervalBalance();
    const r = calculateBatterySimulation([0.5], [2], 10, DEFAULT_BATTERY_SPEC, 0, {
      timeStepHours: STEP_H,
      includeHourly: true,
    });
    expect(r.hourlyChargeKwh![0]).toBeCloseTo(b.chargePathKwh, 12);
    expect(r.totalChargedStoredKwh).toBeCloseTo(b.storedKwh, 12);
    expect(r.chargeLossKwh).toBeCloseTo(b.chargeLossKwh, 12);
    expect(r.hourlyGridExportKwh![0]).toBeCloseTo(b.exportKwh, 12);
    expect(r.hourlyGridImportKwh![0]).toBe(0);
    expect(r.gridToHouseholdKwh + r.gridToAuxiliaryKwh + r.gridToReserveKwh).toBe(0);
    expect(r.socStartKwh).toBe(0);
    expect(r.socEndKwh).toBeCloseTo(b.storedKwh, 12);
    expect(auxiliaryModel().energyPerStepKwh).toBeCloseTo(b.auxKwh, 15);
    expect(Math.abs(r.energyBalanceErrorKwh)).toBeLessThan(1e-9);
  });
});

type Strategy = "load-only" | "unmanaged-ev" | "ev-grid-only" | "storage-first-ev";

/** Runs the production kernel for one year, one capacity, with hourly series. */
function runYear(strategy: Strategy, reserveKwh: number, seed: number, capacity = 8) {
  const { pv, load, evLoad } = syntheticYear(seed);
  let loadSeries = load;
  let gridOnly: number[] | undefined;
  let evFirst: Parameters<typeof runPhysicalKernel>[0]["applyStorageFirstEv"];
  if (strategy === "unmanaged-ev") {
    // Standardladen: the EV load is part of the household load series.
    loadSeries = addSeries(load, evLoad);
  } else if (strategy === "ev-grid-only") {
    // EV-first: part of the EV load is served by the grid only, inside the load series.
    loadSeries = addSeries(load, evLoad);
    gridOnly = evLoad.map((v) => v * 0.5);
  } else if (strategy === "storage-first-ev") {
    evFirst = ({ residualKwh }) => ({
      surplusKwh: residualKwh.map((v) => v * 0.5),
      gridKwh: residualKwh.map((_, i) => (i % 96 === 80 ? 0.05 : 0)),
    });
  }
  const kernel = runPhysicalKernel({
    years: [2018],
    batterySizes: [capacity],
    getLoadForYear: () => loadSeries,
    getPvForYear: () => pv,
    ...(gridOnly ? { getEvGridOnlyForYear: () => gridOnly } : {}),
    ...(evFirst ? { applyStorageFirstEv: evFirst } : {}),
    backupReserveKwh: reserveKwh,
    timeStepHours: STEP_H,
    includeHourly: true,
  });
  const row = kernel.years[0].batteries[0];
  return { row, pv, load: loadSeries, evHomeKwh: row.evHomeKwh ?? 0 };
}

/**
 * Annual balance of section 11:
 *   E_PV + E_Netz,Bezug = E_Last + E_Aux + E_Netz,Ein + E_Verlust,Bat + ΔE_SOC
 * (E_Last includes the EV home charging energy of storage-first).
 */
function annualResidual(row: PhysicalKernelBatteryYearResult, pv: number[], load: number[], evHome: number) {
  const left = sum(pv) + row.gridImportKwh;
  const lossBat = row.chargeLossKwh + row.dischargeLossKwh + row.selfDischargeLossKwh;
  const right =
    sum(load) + evHome + row.auxiliaryConsumptionKwh + row.gridExportKwh + lossBat + (row.socEndKwh - row.socStartKwh);
  return left - right;
}

describe("complete energy balance with the production kernel (section 11)", () => {
  const strategies: Strategy[] = ["load-only", "unmanaged-ev", "ev-grid-only", "storage-first-ev"];
  for (const reserveKwh of [0, 2]) {
    for (const strategy of strategies) {
      it(`closes annually and per step: ${strategy}, reserve ${reserveKwh} kWh`, () => {
        const { row, pv, load, evHomeKwh } = runYear(strategy, reserveKwh, 7);
        const h = row.hourly!;
        expect(h.batteryChargeKwh).toHaveLength(STEPS);

        // annual identity (whole building)
        expect(Math.abs(annualResidual(row, pv, load, evHomeKwh))).toBeLessThan(TOL);
        expect(Math.abs(row.energyBalanceErrorKwh)).toBeLessThan(TOL);

        // the model must actually exercise the paths
        expect(row.chargeLossKwh).toBeGreaterThan(0);
        expect(row.dischargeLossKwh).toBeGreaterThan(0);
        expect(row.selfDischargeLossKwh).toBeGreaterThan(0);
        expect(row.gridExportKwh).toBeGreaterThan(0);
        if (reserveKwh > 0) expect(row.gridToReserveKwh).toBeGreaterThan(0);
        else expect(row.gridToReserveKwh).toBe(0);
        if (strategy === "storage-first-ev") expect(evHomeKwh).toBeGreaterThan(0);

        // per-step AC-equivalent identity (not for storage-first: its EV
        // allocation is booked after the battery run, see the whole-year test)
        if (strategy !== "storage-first-ev") {
          const aux = auxiliaryModel().energyPerStepKwh;
          const gridRes = h.gridToReserveKwh!;
          let worst = 0;
          for (let i = 0; i < STEPS; i++) {
            const left = pv[i] + (h.gridImportKwh[i] + gridRes[i]) + h.batteryDischargeKwh[i];
            const right = load[i] + aux + (h.batteryChargeKwh[i] + gridRes[i]) + h.gridExportKwh[i];
            worst = Math.max(worst, Math.abs(left - right));
          }
          expect(worst).toBeLessThan(1e-9);
        }
      });
    }
  }

  it("per-step internal balance E_SOC,i+1 = E_SOC,i·f + E_stored − E_entnommen (self-discharge as retention)", () => {
    const capacity = 8;
    const { row } = runYear("unmanaged-ev", 2, 11, capacity);
    const h = row.hourly!;
    const { etaCh, etaDis } = modelEfficiencies();
    const f = Math.pow(1 - 0.01, STEP_H / (8760 / 12));
    let soc = row.socStartKwh;
    let worst = 0;
    for (let i = 0; i < STEPS; i++) {
      const afterSd = soc * f;
      // stored energy of the step: all charge-path energy including the PV part of the reserve
      // restoration; grid→reserve is added on top (it is not part of batteryChargeKwh).
      const stored = (h.batteryChargeKwh[i] + h.gridToReserveKwh![i]) * etaCh;
      const withdrawn = h.batteryDischargeKwh[i] / etaDis;
      soc = afterSd + stored - withdrawn;
      worst = Math.max(worst, Math.abs(soc - h.soc[i] * capacity));
    }
    expect(worst).toBeLessThan(1e-9);
  });

  it("the initial reserve content is a boundary condition: no grid import is booked for it", () => {
    const { row } = runYear("load-only", 2, 3);
    expect(row.socStartKwh).toBeCloseTo(2, 12);
    // the identity only closes with ΔE_SOC measured from that start value
    // and grid import that excludes the initial fill
    const imp = row.gridToHouseholdKwh + row.gridToAuxiliaryKwh + row.gridToReserveKwh;
    expect(row.gridImportKwh).toBeCloseTo(imp, 9);
  });

  it("two independent weather years: each year closes, so the mean balance closes as well", () => {
    const a = runYear("unmanaged-ev", 2, 21);
    const b = runYear("unmanaged-ev", 2, 22);
    const ra = annualResidual(a.row, a.pv, a.load, 0);
    const rb = annualResidual(b.row, b.pv, b.load, 0);
    expect(Math.abs((ra + rb) / 2)).toBeLessThan(TOL);
    expect(a.row.gridImportKwh).not.toBeCloseTo(b.row.gridImportKwh, 3);
  });
});

describe("equivalent DC full cycles (section 12)", () => {
  it("worked example: 2 450 kWh/a AC, C = 10 kWh gives 250 cycles per year", () => {
    const e = dcCycleEnergiesFromAc(10, DC_CYCLE_DEMO.acDefaultKwh);
    expect(formatDeNumber(e.internalKwh, 2)).toBe("2.525,25");
    expect(formatDeNumber(e.dcKwh, 2)).toBe("2.500,00");
    expect(formatDeNumber(e.acKwh, 2)).toBe("2.450,00");
    expect(formatDeNumber(e.dcCycles, 0)).toBe("250");
    expect(e.dcKwh).toBeCloseTo(2450 / 0.98, 9);
    expect(e.dcCycles).toBeCloseTo(250, 9);
  });

  it("demo ranges and defaults are those of Abbildung 10", () => {
    expect(DC_CYCLE_DEMO).toMatchObject({
      capacityMinKwh: 3,
      capacityMaxKwh: 30,
      capacityStepKwh: 1,
      capacityDefaultKwh: 10,
      acMinKwh: 0,
      acMaxKwh: 6000,
      acStepKwh: 50,
      acDefaultKwh: 2450,
    });
    expect(dcCycleEnergiesFromAc(3, 0).dcCycles).toBe(0);
    expect(dcCycleEnergiesFromAc(3, 6000).dcCycles).toBeCloseTo(6000 / 0.98 / 3, 9);
    expect(dcCycleEnergiesFromAc(30, 6000).dcCycles).toBeCloseTo(6000 / 0.98 / 30, 9);
  });

  it("the AC→DC conversion uses η_Bat→AC = 98 %, not the 99 % of the charge side", () => {
    const e = dcCycleEnergiesFromAc(10, 98);
    expect(e.dcKwh).toBeCloseTo(100, 9);
    expect(98 / 0.99).not.toBeCloseTo(100, 3);
    expect(e.lossBatToAcKwh).toBeCloseTo(2, 9);
  });

  it("a full 10 kWh internal withdrawal gives DC 9,9 kWh, AC 9,702 kWh and n_DC = 0,99", () => {
    const e = dcCycleEnergiesFromInternal(10, 10);
    expect(formatDeNumber(e.dcKwh, 3)).toBe("9,900");
    expect(formatDeNumber(e.acKwh, 3)).toBe("9,702");
    expect(formatDeNumber(e.dcCycles, 2)).toBe("0,99");
    // an internal-withdrawal metric would give exactly 1
    expect(e.internalKwh / 10).toBe(1);

    // same with the kernel: fill 10 kWh in one step, then drain it completely (no aux, no self-discharge)
    const spec: BatterySpec = {
      ...DEFAULT_BATTERY_SPEC,
      auxiliaryPowerW: 0,
      selfDischargePerMonth: 0,
      maxChargePowerKw: 100,
      maxDischargePowerKw: 100,
    };
    const { etaCh } = modelEfficiencies();
    const r = calculateBatterySimulation([0, 100], [10 / etaCh, 0], 10, spec, 0, {
      timeStepHours: STEP_H,
      includeHourly: true,
    });
    expect(r.totalChargedStoredKwh).toBeCloseTo(10, 9);
    expect(r.totalDischargedFromSocKwh).toBeCloseTo(10, 9);
    expect(r.totalDischargedKwh).toBeCloseTo(9.702, 9);
    expect((r.totalDischargedKwh + (r.dischargeLossBatteryToAcKwh ?? NaN)) / 10).toBeCloseTo(0.99, 9);
    expect(r.cyclesPerYear).toBeCloseTo(9.702 / 10, 9); // the kernel's own cycle number is AC-based
  });

  it("matches the kernel over a full year: DC = AC discharge + Bat→AC loss, incl. auxiliary discharge", () => {
    for (const reserveKwh of [0, 2]) {
      const { row } = runYear("unmanaged-ev", reserveKwh, 5);
      const { etaChemDis, etaBatToAc } = modelEfficiencies();
      const dc = row.batteryDischargedKwh + (row.dischargeLossBatteryToAcKwh ?? NaN);
      expect(dc).toBeCloseTo(row.batteryDischargedFromSocKwh * etaChemDis, 6);
      expect(dc).toBeCloseTo(row.batteryDischargedKwh / etaBatToAc, 6);
      // auxiliary discharge is part of the discharged AC energy
      expect(row.batteryToAuxiliaryKwh).toBeGreaterThan(0);
      expect(row.batteryDischargedKwh).toBeCloseTo(row.batteryToHouseholdKwh + row.batteryToAuxiliaryKwh, 6);
      // the article's helper gives the same numbers
      const e = dcCycleEnergiesFromAc(8, row.batteryDischargedKwh);
      expect(e.dcKwh).toBeCloseTo(dc, 6);
      expect(e.dcCycles).toBeCloseTo(dc / 8, 9);
      // AC-based cycles of the kernel are smaller by exactly η_Bat→AC
      expect(row.equivalentFullCyclesAc).toBeCloseTo(row.batteryDischargedKwh / 8, 9);
      expect(row.equivalentFullCyclesAc).toBeLessThan(e.dcCycles);
    }
  });

  it("reserve maintenance and self-discharge generate no cycles", () => {
    const zeros = Array(STEPS).fill(0);
    const kernel = runPhysicalKernel({
      years: [2018],
      batterySizes: [10],
      getLoadForYear: () => zeros,
      getPvForYear: () => zeros,
      backupReserveKwh: 4,
      timeStepHours: STEP_H,
    });
    const row = kernel.years[0].batteries[0];
    // The only energy flows are auxiliary power served from the grid, because the
    // reserve is protected, and the restoration of the reserve from the grid.
    expect(row.gridToReserveKwh).toBeGreaterThan(0);
    expect(row.selfDischargeLossKwh).toBeGreaterThan(0);
    expect(row.batteryDischargedKwh).toBe(0);
    expect(row.batteryDischargedFromSocKwh).toBe(0);
    expect(row.equivalentFullCyclesAc).toBe(0);
    expect(dcCycleEnergiesFromAc(10, row.batteryDischargedKwh).dcCycles).toBe(0);
  });
});
