import { describe, expect, it } from "vitest";

import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "../../../../../packages/pv-core";
import {
  TIME_STEP_ENERGY_DEFAULT_POWER_KW,
  TIME_STEP_MINUTES,
  energyOfTimeStepKwh,
  formatDeNumber,
  simulationScope,
  texNumberDe,
  timeStepEnergyPowerOptionsKw,
} from "./timeStepEnergy";

describe("timeStepEnergy", () => {
  it("computes E = P·Δt for one 15-minute step", () => {
    expect(energyOfTimeStepKwh(4)).toBe(1);
    expect(energyOfTimeStepKwh(0.5)).toBe(0.125);
    expect(energyOfTimeStepKwh(0)).toBe(0);
    expect(energyOfTimeStepKwh(10)).toBe(2.5);
    expect(TIME_STEP_ENERGY_DEFAULT_POWER_KW).toBe(4);
    expect(TIME_STEP_MINUTES).toBe(15);
  });

  it("rejects invalid power instead of returning a plausible value", () => {
    expect(() => energyOfTimeStepKwh(-1)).toThrow();
    expect(() => energyOfTimeStepKwh(Number.NaN)).toThrow();
    expect(() => energyOfTimeStepKwh(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("offers 0–10 kW in 0.5 kW steps (21 values) including the default", () => {
    const options = timeStepEnergyPowerOptionsKw();
    expect(options).toHaveLength(21);
    expect(options[0]).toBe(0);
    expect(options[options.length - 1]).toBe(10);
    expect(options).toContain(TIME_STEP_ENERGY_DEFAULT_POWER_KW);
    options.slice(1).forEach((value, i) => expect(value - options[i]).toBe(0.5));
  });

  it("formats numbers with a decimal comma for text and TeX", () => {
    expect(texNumberDe(0.25, 2)).toBe("0{,}25");
    expect(texNumberDe(4, 1)).toBe("4");
    expect(texNumberDe(0.125, 3)).toBe("0{,}125");
    expect(formatDeNumber(35040, 0)).toBe("35.040");
    expect(formatDeNumber(525600, 0)).toBe("525.600");
  });

  it("derives the simulation scope from the production constants", () => {
    const scope = simulationScope();
    expect(scope.timeStepHours).toBe(0.25);
    expect(scope.hoursPerYear).toBe(8760);
    expect(scope.stepsPerYear).toBe(35040);
    expect(scope.stepsPerYear).toBe(STEPS_PER_NON_LEAP_YEAR_15);
    expect(scope.hoursPerYear / scope.timeStepHours).toBe(scope.stepsPerYear);
    expect(scope.weatherYears).toBe(15);
    expect(scope.weatherYears).toBe(DEFAULT_MULTI_YEAR_YEARS.length);
    expect(scope.firstWeatherYear).toBe(2006);
    expect(scope.lastWeatherYear).toBe(2020);
    expect(scope.stepsPerCapacity).toBe(525600);
    expect(scope.stepsPerCapacity).toBe(scope.weatherYears * scope.stepsPerYear);
    expect(scope.capacityCount).toBe(28);
    expect(scope.capacityCount).toBe(DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH.length);
    expect(scope.referenceScenarios).toBe(1);
  });

  it("covers 3–30 kWh with the production capacity series", () => {
    expect(DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH[0]).toBe(3);
    expect(
      DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH[DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH.length - 1]
    ).toBe(30);
  });
});
