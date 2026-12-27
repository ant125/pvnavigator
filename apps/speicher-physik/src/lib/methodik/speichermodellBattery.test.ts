import { describe, expect, it } from "vitest";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  calculateBatterySimulation,
  type BatterySpec,
} from "../../../../../packages/pv-core";
import { simulateBatteryIntervalStep } from "./batteryIntervalStep";
import {
  CAPACITY_WINDOW_EXAMPLE,
  capacityWindow,
  conversionChain,
  maxEnergyPerStepKwh,
  maxPowerKw,
  modelEfficiencies,
  powerLimitSegments,
} from "./speichermodellBattery";
import { formatDeNumber } from "./timeStepEnergy";

/** Specification of the worked examples: no auxiliary load, no self-discharge. */
const EXAMPLE_SPEC: BatterySpec = {
  ...DEFAULT_BATTERY_SPEC,
  auxiliaryPowerW: 0,
  selfDischargePerMonth: 0,
};
const STEP_H = 0.25;

function simulate(load: number[], pv: number[], capacityKwh: number, reserveKwh?: number) {
  return calculateBatterySimulation(load, pv, capacityKwh, EXAMPLE_SPEC, reserveKwh, {
    timeStepHours: STEP_H,
    includeHourly: true,
  });
}

describe("model efficiencies (section 06)", () => {
  it("derives the four partial efficiencies and the totals of the article", () => {
    const e = modelEfficiencies();
    expect([e.etaPvToBat, e.etaChemCh, e.etaChemDis, e.etaBatToAc]).toEqual([
      0.98, 0.99, 0.99, 0.98,
    ]);
    expect(e.etaCh).toBeCloseTo(0.9702, 12);
    expect(e.etaDis).toBeCloseTo(0.9702, 12);
    expect(e.etaRoundTrip).toBeCloseTo(0.94128804, 12);
    expect(e.etaChemRoundTrip).toBeCloseTo(0.9801, 12);
    expect(formatDeNumber(e.etaRoundTrip * 100, 2)).toBe("94,13");
  });

  it("states the published comparison values consistently (Orth et al. 2023, Abb. 6 and Tabelle VI)", () => {
    // Published: battery efficiency 87.9 … 98.0 %, mean 96.0 %;
    // mean AC2BAT 94.9 %, BAT2AC 94.6 % (p. 9–10 and 14, verified in the PDF).
    const e = modelEfficiencies();
    expect(e.etaChemRoundTrip).toBeGreaterThan(0.96);
    expect(e.etaChemRoundTrip).toBeGreaterThanOrEqual(0.98);
    expect(e.etaCh).toBeGreaterThan(0.949);
    expect(e.etaDis).toBeGreaterThan(0.946);
  });
});

describe("conversion chain (Abbildung 4)", () => {
  it("reproduces the approved stage values for 1000 Wh from the constants", () => {
    const chain = conversionChain(1000);
    expect(chain.stages.map((s) => s.label)).toEqual([
      "Energie am Ladepfad",
      "Nach Energieumwandlung beim Laden",
      "Intern gespeicherte Energie",
      "DC-seitige Entladeenergie",
      "AC-seitig abgegebene Energie",
    ]);
    expect(chain.stages.map((s) => formatDeNumber(s.remainingWh, 2))).toEqual([
      "1.000,00",
      "980,00",
      "970,20",
      "960,50",
      "941,29",
    ]);
    expect(chain.stages.slice(1).map((s) => formatDeNumber(s.lossWh, 2))).toEqual([
      "20,00",
      "9,80",
      "9,70",
      "19,21",
    ]);
    expect(formatDeNumber(chain.totalLossWh, 2)).toBe("58,71");
  });

  it("closes the energy balance and equals the round-trip efficiency", () => {
    const chain = conversionChain(1000);
    const lost = chain.stages.reduce((sum, s) => sum + s.lossWh, 0);
    expect(chain.outputWh + lost).toBeCloseTo(1000, 10);
    expect(chain.outputWh / chain.inputWh).toBeCloseTo(modelEfficiencies().etaRoundTrip, 12);
    expect(() => conversionChain(0)).toThrow();
    expect(() => conversionChain(Number.NaN)).toThrow();
  });
});

describe("capacity window (Abbildung 3, section 04)", () => {
  it("evaluates the illustrative example", () => {
    const w = capacityWindow(CAPACITY_WINDOW_EXAMPLE);
    expect(w.usableCapacityKwh).toBe(10);
    expect(w.reserveEffKwh).toBe(2);
    expect(w.sMin).toBeCloseTo(0.2, 12);
    expect(w.sMax).toBe(1);
    expect(w.operatingCapacityKwh).toBe(8);
    expect(w.storedKwh).toBeCloseTo(6, 12);
    expect(w.dischargeableKwh).toBeCloseTo(4, 12);
    expect(w.freeKwh).toBeCloseTo(4, 12);
    // reserve + available + free = C
    expect(w.reserveEffKwh + w.dischargeableKwh + w.freeKwh).toBeCloseTo(10, 12);
  });

  it("caps the reserve at the usable capacity and rejects invalid input", () => {
    const w = capacityWindow({ usableCapacityKwh: 3, reserveKwh: 5, soc: 1 });
    expect(w.reserveEffKwh).toBe(3);
    expect(w.sMin).toBe(1);
    expect(w.dischargeableKwh).toBe(0);
    expect(() => capacityWindow({ usableCapacityKwh: 0, reserveKwh: 0, soc: 0 })).toThrow();
    expect(() => capacityWindow({ usableCapacityKwh: 10, reserveKwh: -1, soc: 0 })).toThrow();
    expect(() => capacityWindow({ usableCapacityKwh: 10, reserveKwh: 0, soc: 1.2 })).toThrow();
  });

  it("matches the initial state of the production kernel (E_SOC,0 = R_eff)", () => {
    const hour = [0];
    const withReserve = simulate(hour, hour, 10, 2);
    expect(withReserve.socStartKwh).toBe(2);
    expect(withReserve.reserveTargetKwh).toBe(2);
    expect(simulate(hour, hour, 10).socStartKwh).toBe(0);
    const capped = simulate(hour, hour, 3, 5);
    expect(capped.socStartKwh).toBe(3);
  });
});

describe("power limit (Abbildung 5, section 07)", () => {
  it("finds the production break point and the two steps", () => {
    const segments = powerLimitSegments();
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({ fromKwh: 3, powerKw: 2.5 });
    expect(segments[0].toKwh).toBeCloseTo(5, 9);
    expect(segments[1].fromKwh).toBeCloseTo(5, 9);
    expect(segments[1]).toMatchObject({ toKwh: 30, powerKw: 5 });
  });

  it("evaluates P_max(C) ≤ 5 kWh inclusive and the 15-minute budget", () => {
    expect(maxPowerKw(3)).toBe(2.5);
    expect(maxPowerKw(5)).toBe(2.5);
    expect(maxPowerKw(5.0001)).toBe(5);
    expect(maxPowerKw(30)).toBe(5);
    expect(maxEnergyPerStepKwh(5)).toBe(0.625);
    expect(maxEnergyPerStepKwh(6)).toBe(1.25);
  });

  it("covers the production series of 28 integer capacities from 3 to 30 kWh", () => {
    const series = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;
    expect(series).toHaveLength(28);
    expect(series[0]).toBe(3);
    expect(series[27]).toBe(30);
    expect(series.every((c) => Number.isInteger(c))).toBe(true);
    for (const c of series) expect([2.5, 5]).toContain(maxPowerKw(c));
  });
});

describe("worked examples checked against the production battery kernel (model 1.3.1)", () => {
  it("runs model 1.3.1, the version the article describes", () => {
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
  });

  it("complete charge: 9 → 10 kWh, 1.5 kWh surplus (section 05)", () => {
    const eta = modelEfficiencies().etaCh;
    // Seven power-limited steps (1.25 kWh in, 1.21275 kWh stored each), one
    // partial step that brings the content to exactly 9 kWh, then the example.
    const pv: number[] = Array(7).fill(1.25);
    const stored7 = 7 * 1.25 * eta;
    pv.push((9 - stored7) / eta);
    pv.push(1.5);
    const load = Array(pv.length).fill(0);
    const r = simulate(load, pv, 10);

    expect(r.socHourly[7] * 10).toBeCloseTo(9, 10);
    const charged = r.hourlyChargeKwh![8];
    const exported = r.hourlyGridExportKwh![8];
    expect(charged).toBeCloseTo(1 / 0.9702, 10);
    expect(formatDeNumber(charged, 6)).toBe("1,030715");
    expect(formatDeNumber(charged * eta, 6)).toBe("1,000000");
    expect(formatDeNumber(charged - charged * eta, 6)).toBe("0,030715");
    expect(formatDeNumber(exported, 6)).toBe("0,469285");
    expect(r.socHourly[8]).toBe(1);
    expect(r.socEndKwh).toBe(10);
    expect(formatDeNumber(1 / 0.9702, 6)).toBe("1,030715");
    // the power budget (5 kW · 0.25 h) is not the binding term
    expect(5 * 0.25).toBe(1.25);
    expect(charged).toBeLessThan(1.25);
    expect(Math.abs(r.energyBalanceErrorKwh)).toBeLessThan(1e-9);
  });

  it("discharge down to the reserve: 2.5 kWh stored, 2 kWh reserve, 1 kWh demand (section 05)", () => {
    // Charging step: 0.5 kWh stored needs 0.5 / η_ch at the input.
    const pv = [0.5 / modelEfficiencies().etaCh, 0];
    const load = [0, 1];
    const r = simulate(load, pv, 10, 2);

    expect(r.socHourly[0] * 10).toBeCloseTo(2.5, 10);
    expect(formatDeNumber(r.hourlyDischargeKwh![1], 4)).toBe("0,4851");
    expect(formatDeNumber(r.hourlyGridImportKwh![1], 4)).toBe("0,5149");
    expect(formatDeNumber(0.5 - r.hourlyDischargeKwh![1], 4)).toBe("0,0149");
    expect(formatDeNumber(r.totalDischargedFromSocKwh, 4)).toBe("0,5000");
    expect(formatDeNumber(r.socEndKwh, 4)).toBe("2,0000");
    expect(r.socEndKwh).toBeCloseTo(2, 10);
    expect(Math.abs(r.energyBalanceErrorKwh)).toBeLessThan(1e-9);
  });

  it("power-limited charge: 2 kWh surplus, 5 kW, 15 min (section 07)", () => {
    const r = simulate([0], [2], 10);
    expect(r.hourlyChargeKwh![0]).toBeCloseTo(1.25, 12);
    expect(r.totalChargedStoredKwh).toBeCloseTo(1.21275, 10);
    expect(r.gridExportKwh).toBeCloseTo(0.75, 12);
    expect(1.25 * 0.9702).toBeCloseTo(1.21275, 12);
  });

  it("charges reserve maintenance and normal charging from one shared power budget (section 07)", () => {
    const etaCh = modelEfficiencies().etaCh;
    const budget = 5 * 0.25; // P_ch,max · Δt for C = 10 kWh
    // Reserve 2 kWh, content 0 kWh (deficit 2 kWh), 10 kW PV surplus for 15 min.
    const large = simulateBatteryIntervalStep(
      { pvPowerKw: 10, loadPowerKw: 0, usableCapacityKwh: 10, socAfterSelfDischarge: 0, reserveKwh: 2 },
      EXAMPLE_SPEC
    );
    expect(large.chargePathKwh).toBeCloseTo(budget, 12);
    expect(large.pvToReserveKwh).toBeCloseTo(budget, 12);
    expect(large.gridToReserveKwh).toBe(0);
    expect(large.gridExportKwh).toBeCloseTo(2.5 - budget, 12);

    // Deficit of 0.5 kWh: the restoration leaves only the rest of the budget for normal charging.
    const small = simulateBatteryIntervalStep(
      { pvPowerKw: 10, loadPowerKw: 0, usableCapacityKwh: 10, socAfterSelfDischarge: 0.15, reserveKwh: 2 },
      EXAMPLE_SPEC
    );
    const restoration = 0.5 / etaCh;
    expect(small.pvToReserveKwh).toBeCloseTo(restoration, 12);
    expect(small.chargePathKwh).toBeCloseTo(budget, 12);
    expect(small.chargePathKwh - small.pvToReserveKwh).toBeCloseTo(budget - restoration, 12);
  });
});
