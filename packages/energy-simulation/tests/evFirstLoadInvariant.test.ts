/** Limits calculated by hand from distance, consumption and workplace energy. */
import { describe, expect, it } from "vitest";

import { evFirstLoadDifferenceLimitKwh, prepareScenario, runScenarioKernel } from "../src/index";
import { ev, scenarioInput } from "./fixtures";

const trips = { annualKm: 15000, consumptionKwhPer100Km: 18 }; // 2 700 kWh per year

describe("largest load difference the EV energy balance allows", () => {
  it("is only the solver closure without workplace charging", () => {
    const limit = evFirstLoadDifferenceLimitKwh({ ...trips, workplace: { enabled: false } });
    expect(limit).toBeGreaterThan(0);
    expect(limit).toBeLessThan(2e-5);
    expect(evFirstLoadDifferenceLimitKwh(trips)).toBe(limit);
  });

  it("is the workplace energy, at most the driving demand", () => {
    const at = (kwhPerMonth: number) =>
      evFirstLoadDifferenceLimitKwh({ ...trips, workplace: { enabled: true, kwhPerMonth, chargingDaysPerMonth: 10 } });
    expect(at(50)).toBeCloseTo(600, 4);
    expect(at(500)).toBeCloseTo(2700, 4);
  });

  it("refuses an input without a usable driving demand", () => {
    for (const bad of [null, {}, { ...trips, annualKm: -1 }, { ...trips, consumptionKwhPer100Km: Number.NaN },
      { ...trips, workplace: { enabled: true } }]) {
      expect(() => evFirstLoadDifferenceLimitKwh(bad)).toThrow();
    }
  });

  it.each([
    ["no workplace charging", { enabled: false } as const],
    ["workplace charging", { enabled: true, kwhPerMonth: 60, chargingDaysPerMonth: 12 } as const],
  ])("holds in the simulation: %s", async (_name, workplace) => {
    const input = ev({ chargingStrategy: "pv-surplus", reserveKwh: 10, maxHomeChargePowerKw: 3.7, workplace });
    const scenario = await prepareScenario(scenarioInput({ ev: input }));
    const kernel = await runScenarioKernel(scenario, { batterySizes: [5] });
    for (const year of kernel.years) {
      expect(Math.abs(year.loadWithoutStorageKwh! - year.loadKwh)).toBeLessThanOrEqual(
        evFirstLoadDifferenceLimitKwh(input),
      );
    }
  }, 60_000);
});
