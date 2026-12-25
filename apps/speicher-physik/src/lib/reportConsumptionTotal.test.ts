import { describe, expect, it } from "vitest";

import { reportConsumptionTotalKwh } from "./reportConsumptionTotal";

describe("reportConsumptionTotalKwh", () => {
  it("returns the household consumption without a heat pump", () => {
    expect(
      reportConsumptionTotalKwh({
        annualConsumptionKwh: 4000,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
      }),
    ).toBe(4000);
    // Omitted flag (legacy snapshot) is a legitimately absent component.
    expect(
      reportConsumptionTotalKwh({
        annualConsumptionKwh: 4000,
        heatPumpEnabled: undefined,
        heatPumpConsumptionKwh: undefined,
      }),
    ).toBe(4000);
  });

  it("adds the entered heat-pump consumption when the heat pump is enabled", () => {
    expect(
      reportConsumptionTotalKwh({
        annualConsumptionKwh: 3000,
        heatPumpEnabled: true,
        heatPumpConsumptionKwh: 5000,
      }),
    ).toBe(8000);
    expect(
      reportConsumptionTotalKwh({
        annualConsumptionKwh: 4321,
        heatPumpEnabled: true,
        heatPumpConsumptionKwh: 2345.5,
      }),
    ).toBe(4321 + 2345.5);
  });

  it("ignores a stored consumption of a disabled heat pump", () => {
    expect(
      reportConsumptionTotalKwh({
        annualConsumptionKwh: 4000,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: 3000,
      }),
    ).toBe(4000);
  });

  it("is unavailable when the household consumption is missing", () => {
    for (const annualConsumptionKwh of [undefined, Number.NaN]) {
      expect(
        reportConsumptionTotalKwh({
          annualConsumptionKwh,
          heatPumpEnabled: false,
          heatPumpConsumptionKwh: undefined,
        }),
      ).toBeNull();
      expect(
        reportConsumptionTotalKwh({
          annualConsumptionKwh,
          heatPumpEnabled: true,
          heatPumpConsumptionKwh: 5000,
        }),
      ).toBeNull();
    }
  });

  it("is unavailable when an enabled heat pump has no valid consumption", () => {
    for (const heatPumpConsumptionKwh of [undefined, 0, -100, Number.NaN]) {
      expect(
        reportConsumptionTotalKwh({
          annualConsumptionKwh: 4000,
          heatPumpEnabled: true,
          heatPumpConsumptionKwh,
        }),
        String(heatPumpConsumptionKwh),
      ).toBeNull();
    }
  });
});
