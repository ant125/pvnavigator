import { describe, expect, it } from "vitest";

import {
  HEAT_PUMP_CONSUMPTION_MESSAGE,
  assertValidHeatPumpConsumption,
  isValidHeatPumpConsumption,
} from "./heatPumpConsumption";

describe("isValidHeatPumpConsumption", () => {
  it("accepts a finite consumption above zero", () => {
    expect(isValidHeatPumpConsumption(3200)).toBe(true);
    expect(isValidHeatPumpConsumption(0.5)).toBe(true);
  });

  it("rejects missing, zero, negative, non-finite and non-numeric values", () => {
    for (const value of [
      undefined,
      null,
      0,
      -0,
      -500,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "3200",
      true,
      {},
    ]) {
      expect(isValidHeatPumpConsumption(value), String(value)).toBe(false);
    }
  });
});

describe("assertValidHeatPumpConsumption", () => {
  it("rejects an enabled heat pump without a valid consumption", () => {
    for (const heatPumpConsumptionKWh of [undefined, 0, -100, Number.NaN, "3200"]) {
      expect(
        () => assertValidHeatPumpConsumption({ heatPumpEnabled: true, heatPumpConsumptionKWh }),
        String(heatPumpConsumptionKWh),
      ).toThrow(HEAT_PUMP_CONSUMPTION_MESSAGE);
    }
  });

  it("accepts a disabled or omitted heat pump without a consumption", () => {
    expect(() => assertValidHeatPumpConsumption({ heatPumpEnabled: false })).not.toThrow();
    expect(() => assertValidHeatPumpConsumption({})).not.toThrow();
  });

  it("returns the params unchanged, without correcting any value", () => {
    const params = {
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3200,
      annualConsumptionKWh: 4500,
    };
    const result = assertValidHeatPumpConsumption(params);
    expect(result).toBe(params);
    expect(result).toEqual({
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: 3200,
      annualConsumptionKWh: 4500,
    });
  });
});
