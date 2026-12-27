/**
 * Default hybrid inverter usable power (charge and discharge, AC side, kW)
 * for home LiFePO4 systems used by the battery dispatcher.
 * Energy per step is `kW × timeStepHours` inside the simulation loop.
 */

/** Optional overrides read from `BatterySpec` for power resolution. */
export interface BatteryPowerLimitFields {
  /** Explicit max charge power (kW). Highest precedence per side. */
  maxChargePowerKw?: number;
  /** Explicit max discharge power (kW). Highest precedence per side. */
  maxDischargePowerKw?: number;
  /** Charge power as C-rate × usable capacity when kW override is absent. */
  maxChargeCRate?: number;
  /** Discharge power as C-rate × usable capacity when kW override is absent. */
  maxDischargeCRate?: number;
}

/**
 * Indicative modern hybrid LiFePO₄ home storage inverter power curve (AC usable power, kW),
 * not a manufacturer-specific datasheet. Used when neither kW nor C-rate overrides are set.
 */
export function resolveHybridBatteryPowerLimitKw(
  storageSizeKwh: number,
  curve: "current" | "legacy" = "current"
): number {
  if (storageSizeKwh <= 5) return 2.5;
  if (curve === "legacy") {
    if (storageSizeKwh < 10) return 3.5;
    if (storageSizeKwh > 15) return 6.0;
  }
  return 5.0;
}

/**
 * Power-limit curve of the model that produced a stored result.
 * Models before 1.2.0 used the former limits ("legacy"); 1.2.0 and every
 * later model use the current ones (the 1.3.0 reserve maintenance does not
 * change power limits). Unparsable versions are treated as legacy.
 */
export function powerLimitCurveForModelVersion(
  version: string
): "current" | "legacy" {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) return "legacy";
  const major = Number(m[1]);
  const minor = Number(m[2]);
  return major > 1 || (major === 1 && minor >= 2) ? "current" : "legacy";
}

function resolveChargePowerKw(
  usableCapacityKwh: number,
  spec: BatteryPowerLimitFields
): number {
  if (
    typeof spec.maxChargePowerKw === "number" &&
    Number.isFinite(spec.maxChargePowerKw)
  ) {
    return spec.maxChargePowerKw;
  }
  if (
    typeof spec.maxChargeCRate === "number" &&
    Number.isFinite(spec.maxChargeCRate)
  ) {
    return usableCapacityKwh * spec.maxChargeCRate;
  }
  return resolveHybridBatteryPowerLimitKw(usableCapacityKwh);
}

function resolveDischargePowerKw(
  usableCapacityKwh: number,
  spec: BatteryPowerLimitFields
): number {
  if (
    typeof spec.maxDischargePowerKw === "number" &&
    Number.isFinite(spec.maxDischargePowerKw)
  ) {
    return spec.maxDischargePowerKw;
  }
  if (
    typeof spec.maxDischargeCRate === "number" &&
    Number.isFinite(spec.maxDischargeCRate)
  ) {
    return usableCapacityKwh * spec.maxDischargeCRate;
  }
  return resolveHybridBatteryPowerLimitKw(usableCapacityKwh);
}

/**
 * Charge/discharge power caps in kW. Converted to kWh per simulation step in
 * `calculateBatterySimulation` as `powerKw × timeStepHours`.
 *
 * Precedence per side: explicit kW → C-rate × usable kWh → hybrid default curve.
 */
export function resolveBatteryPowerLimitsKw(
  usableCapacityKwh: number,
  spec: BatteryPowerLimitFields
): { chargePowerKw: number; dischargePowerKw: number } {
  return {
    chargePowerKw: resolveChargePowerKw(usableCapacityKwh, spec),
    dischargePowerKw: resolveDischargePowerKw(usableCapacityKwh, spec),
  };
}
