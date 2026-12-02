import { describe, expect, it } from "vitest";
import {
  resolveBatteryPowerLimitsKw,
  resolveHybridBatteryPowerLimitKw,
} from "./batteryPowerLimit";

describe("resolveHybridBatteryPowerLimitKw", () => {
  it("uses one 5 kW step above 5 kWh", () => {
    expect(resolveHybridBatteryPowerLimitKw(5)).toBe(2.5);
    expect(resolveHybridBatteryPowerLimitKw(5.1)).toBe(5);
    expect(resolveHybridBatteryPowerLimitKw(30)).toBe(5);
  });

  it("preserves the former limits for saved reports", () => {
    expect(resolveHybridBatteryPowerLimitKw(5, "legacy")).toBe(2.5);
    expect(resolveHybridBatteryPowerLimitKw(9, "legacy")).toBe(3.5);
    expect(resolveHybridBatteryPowerLimitKw(10, "legacy")).toBe(5);
    expect(resolveHybridBatteryPowerLimitKw(16, "legacy")).toBe(6);
  });
});

describe("resolveBatteryPowerLimitsKw", () => {
  it("applies explicit kW overrides per side", () => {
    const r = resolveBatteryPowerLimitsKw(20, {
      maxChargePowerKw: 4,
      maxDischargePowerKw: 8,
    });
    expect(r).toEqual({ chargePowerKw: 4, dischargePowerKw: 8 });
  });

  it("supports legacy 0.5C via C-rate override", () => {
    const r = resolveBatteryPowerLimitsKw(10, {
      maxChargeCRate: 0.5,
      maxDischargeCRate: 0.5,
    });
    expect(r).toEqual({ chargePowerKw: 5, dischargePowerKw: 5 });
  });

  it("prefers explicit kW over C-rate on that side", () => {
    const r = resolveBatteryPowerLimitsKw(10, {
      maxChargePowerKw: 2,
      maxChargeCRate: 0.5,
      maxDischargeCRate: 0.5,
    });
    expect(r.chargePowerKw).toBe(2);
    expect(r.dischargePowerKw).toBe(5);
  });

  it("defaults both sides to the hybrid curve without overrides", () => {
    expect(resolveBatteryPowerLimitsKw(10, {})).toEqual({
      chargePowerKw: 5,
      dischargePowerKw: 5,
    });
  });
});
