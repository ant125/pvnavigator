import { describe, expect, it } from "vitest";
import { calculateBatterySimulation, DEFAULT_BATTERY_SPEC } from "./battery";

describe("EV grid top-up", () => {
  it("imports the top-up without discharging the stationary battery or taking PV", () => {
    const steps = 4;
    const load = [0, 0, 0, 1];
    const pv = [0, 0, 0, 0];
    const gridOnly = [0, 0, 0, 1];
    const spec = {
      ...DEFAULT_BATTERY_SPEC,
      selfDischargePerMonth: 0,
      auxiliaryPowerW: 0,
    };
    const exempt = calculateBatterySimulation(load, pv, 10, spec, 0, {
      timeStepHours: 0.25,
      evGridOnlyKwh: gridOnly,
    });
    const plain = calculateBatterySimulation(
      [0, 0, 0, 0],
      pv,
      10,
      spec,
      0,
      { timeStepHours: 0.25 }
    );

    expect(exempt.totalDischargedKwh).toBeCloseTo(plain.totalDischargedKwh, 9);
    expect(exempt.gridToHouseholdKwh).toBeCloseTo(1, 9);
    expect(exempt.gridExportKwh).toBeCloseTo(0, 9);
    expect(exempt.directPvToHouseholdKwh).toBeCloseTo(0, 9);
  });
});
