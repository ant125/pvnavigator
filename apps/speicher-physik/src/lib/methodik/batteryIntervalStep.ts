import {
  DEFAULT_BATTERY_SPEC,
  TIME_STEP_HOURS_15,
  resolveBatteryPowerLimitsKw,
  type BatterySpec,
} from "../../../../../packages/pv-core";

/**
 * Single-interval battery dispatch for Methodik demos.
 *
 * Mirrors the hybrid path inside `calculateBatterySimulation` for one step,
 * with the SoC already taken as post–self-discharge (retention skipped).
 * Production kernel code is not modified.
 */

export const BATTERY_INTERVAL_DEMO_TIME_STEP_HOURS = TIME_STEP_HOURS_15;

export type BatteryIntervalScenarioId = "ladung" | "entladung";

export type BatteryIntervalInputs = {
  /** Mean PV power over the interval (kW). */
  pvPowerKw: number;
  /** Mean household load power over the interval (kW). */
  loadPowerKw: number;
  /** Usable storage capacity (kWh). */
  usableCapacityKwh: number;
  /** Relative SoC after self-discharge, before charge/discharge (0–1). */
  socAfterSelfDischarge: number;
  /** Configured backup reserve (kWh). */
  reserveKwh: number;
};

export type BatteryIntervalStepResult = {
  timeStepHours: number;
  pvKwh: number;
  loadKwh: number;
  directPvToHouseholdKwh: number;
  auxiliaryKwh: number;
  directPvToAuxiliaryKwh: number;
  chargePathKwh: number;
  storedKwh: number;
  dischargeAcKwh: number;
  dischargeFromSocKwh: number;
  chargeLossKwh: number;
  dischargeLossKwh: number;
  batteryToHouseholdKwh: number;
  batteryToAuxiliaryKwh: number;
  gridToHouseholdKwh: number;
  gridToAuxiliaryKwh: number;
  gridImportTotalKwh: number;
  gridExportKwh: number;
  socBefore: number;
  socAfter: number;
  socBeforePct: number;
  socAfterPct: number;
  powerLimitKw: number;
  minSoc: number;
  /** SoC ledger residual; should be ~0 (no artificial energy from clamping). */
  energyBalanceErrorKwh: number;
  /** AC bus residual; should be ~0. */
  acBalanceErrorKwh: number;
  etaCharge: number;
  etaDischarge: number;
};

export const BATTERY_INTERVAL_SCENARIOS: Record<
  BatteryIntervalScenarioId,
  BatteryIntervalInputs
> = {
  ladung: {
    pvPowerKw: 8,
    loadPowerKw: 2,
    usableCapacityKwh: 10,
    socAfterSelfDischarge: 0.4,
    reserveKwh: 0,
  },
  entladung: {
    pvPowerKw: 0.5,
    loadPowerKw: 3,
    usableCapacityKwh: 10,
    socAfterSelfDischarge: 0.6,
    reserveKwh: 0,
  },
};

/** Display labels for frozen production hybrid parameters. */
export function getBatteryIntervalModelParams(spec: BatterySpec = DEFAULT_BATTERY_SPEC) {
  const pvToBattery = spec.pvToBatteryEfficiency ?? 0.98;
  const chemCharge = spec.batteryChargeEfficiency ?? 0.99;
  const chemDischarge = spec.batteryDischargeEfficiency ?? 0.99;
  const batteryToAc = spec.batteryToAcEfficiency ?? 0.98;
  return {
    pvToBatteryEfficiency: pvToBattery,
    batteryChargeEfficiency: chemCharge,
    batteryDischargeEfficiency: chemDischarge,
    batteryToAcEfficiency: batteryToAc,
    etaCharge: pvToBattery * chemCharge,
    etaDischarge: chemDischarge * batteryToAc,
    auxiliaryPowerW: spec.auxiliaryPowerW ?? 15,
    powerLimitAtOrBelow5Kwh: 2.5,
    powerLimitAbove5Kwh: 5,
  } as const;
}

function clampSoc(soc: number, maxSoc: number): number {
  if (soc < 0) return 0;
  if (soc > maxSoc) return maxSoc;
  return soc;
}

/**
 * One hybrid dispatch step with SoC already after self-discharge.
 */
export function simulateBatteryIntervalStep(
  inputs: BatteryIntervalInputs,
  spec: BatterySpec = DEFAULT_BATTERY_SPEC,
  timeStepHours: number = BATTERY_INTERVAL_DEMO_TIME_STEP_HOURS
): BatteryIntervalStepResult {
  const usableCapacityKwh = inputs.usableCapacityKwh;
  if (
    !(usableCapacityKwh > 0) ||
    !Number.isFinite(usableCapacityKwh) ||
    !Number.isFinite(timeStepHours) ||
    timeStepHours <= 0
  ) {
    throw new Error("Invalid battery interval inputs");
  }

  const pvKwh = Math.max(0, inputs.pvPowerKw) * timeStepHours;
  const loadKwh = Math.max(0, inputs.loadPowerKw) * timeStepHours;
  const maxSoc = spec.depthOfDischarge;
  const minSoc = Math.min(
    Math.max(Math.max(0, inputs.reserveKwh) / usableCapacityKwh, 0),
    maxSoc
  );

  let soc = clampSoc(inputs.socAfterSelfDischarge, maxSoc);
  const socBefore = soc;
  const socStartKwh = socBefore * usableCapacityKwh;

  const auxiliaryPowerW = spec.auxiliaryPowerW ?? 0;
  const auxiliaryKwh = (auxiliaryPowerW / 1000) * timeStepHours;

  const useHybrid = (spec.efficiencyModel ?? "hybrid") === "hybrid";
  const etaPvToBatt = spec.pvToBatteryEfficiency ?? 0.98;
  const etaChemChg = spec.batteryChargeEfficiency ?? 0.99;
  const etaBattDis = spec.batteryDischargeEfficiency ?? 0.99;
  const etaBattToAc = spec.batteryToAcEfficiency ?? 0.98;
  const etaChg = useHybrid
    ? etaPvToBatt * etaChemChg
    : Math.sqrt(spec.roundtripEfficiency);
  const etaDis = useHybrid
    ? etaBattDis * etaBattToAc
    : Math.sqrt(spec.roundtripEfficiency);

  const { chargePowerKw, dischargePowerKw } = resolveBatteryPowerLimitsKw(
    usableCapacityKwh,
    spec
  );
  const powerLimitKw = Math.max(chargePowerKw, dischargePowerKw);
  const maxChargeEnergyKwh = chargePowerKw * timeStepHours;
  const maxDischargeEnergyKwh = dischargePowerKw * timeStepHours;

  let pvRem = pvKwh;
  const directPvToHouseholdKwh = Math.min(pvRem, loadKwh);
  pvRem -= directPvToHouseholdKwh;

  const directPvToAuxiliaryKwh = Math.min(pvRem, auxiliaryKwh);
  pvRem -= directPvToAuxiliaryKwh;

  let houseNeedRem = loadKwh - directPvToHouseholdKwh;
  let auxNeedRem = auxiliaryKwh - directPvToAuxiliaryKwh;

  let chargePathKwh = 0;
  let storedKwh = 0;
  let chargeLossKwh = 0;
  if (pvRem > 0) {
    const chargeRoom = (maxSoc - soc) * usableCapacityKwh;
    chargePathKwh = Math.min(pvRem, Math.max(0, chargeRoom), maxChargeEnergyKwh);
    if (useHybrid) {
      const afterPvPath = chargePathKwh * etaPvToBatt;
      storedKwh = afterPvPath * etaChemChg;
    } else {
      storedKwh = chargePathKwh * etaChg;
    }
    chargeLossKwh = chargePathKwh - storedKwh;
    soc += storedKwh / usableCapacityKwh;
    pvRem -= chargePathKwh;
  }

  const gridExportKwh = pvRem;

  let remainingBattEnergy = maxDischargeEnergyKwh;
  let batteryToHouseholdKwh = 0;
  let batteryToAuxiliaryKwh = 0;
  let dischargeFromSocKwh = 0;
  let dischargeLossKwh = 0;

  if (houseNeedRem > 0 && soc > minSoc) {
    const maxDischargeRaw = (soc - minSoc) * usableCapacityKwh;
    const maxDischargeAvailable = maxDischargeRaw * etaDis;
    const fromBattH = Math.min(
      houseNeedRem,
      maxDischargeAvailable,
      remainingBattEnergy
    );
    const fromSocKwh = fromBattH / etaDis;
    soc -= fromSocKwh / usableCapacityKwh;
    batteryToHouseholdKwh = fromBattH;
    dischargeFromSocKwh += fromSocKwh;
    dischargeLossKwh += fromSocKwh - fromBattH;
    remainingBattEnergy -= fromBattH;
    houseNeedRem -= fromBattH;
  }

  if (auxNeedRem > 0 && soc > minSoc) {
    const maxDischargeRaw = (soc - minSoc) * usableCapacityKwh;
    const maxDischargeAvailable = maxDischargeRaw * etaDis;
    const fromBattA = Math.min(
      auxNeedRem,
      maxDischargeAvailable,
      remainingBattEnergy
    );
    const fromSocKwh = fromBattA / etaDis;
    soc -= fromSocKwh / usableCapacityKwh;
    batteryToAuxiliaryKwh = fromBattA;
    dischargeFromSocKwh += fromSocKwh;
    dischargeLossKwh += fromSocKwh - fromBattA;
    remainingBattEnergy -= fromBattA;
    auxNeedRem -= fromBattA;
  }

  // Numerical safety only — do not replenish reserve via upward minSoc clamp.
  soc = clampSoc(soc, maxSoc);

  const gridToHouseholdKwh = houseNeedRem;
  const gridToAuxiliaryKwh = auxNeedRem;
  const gridImportTotalKwh = gridToHouseholdKwh + gridToAuxiliaryKwh;
  const dischargeAcKwh = batteryToHouseholdKwh + batteryToAuxiliaryKwh;

  const socAfter = soc;
  const socEndKwh = socAfter * usableCapacityKwh;
  const energyBalanceErrorKwh =
    socEndKwh - socStartKwh - (storedKwh - dischargeFromSocKwh);

  const acBalanceErrorKwh =
    pvKwh +
    gridImportTotalKwh +
    dischargeAcKwh -
    (loadKwh + auxiliaryKwh + chargePathKwh + gridExportKwh);

  return {
    timeStepHours,
    pvKwh,
    loadKwh,
    directPvToHouseholdKwh,
    auxiliaryKwh,
    directPvToAuxiliaryKwh,
    chargePathKwh,
    storedKwh,
    dischargeAcKwh,
    dischargeFromSocKwh,
    chargeLossKwh,
    dischargeLossKwh,
    batteryToHouseholdKwh,
    batteryToAuxiliaryKwh,
    gridToHouseholdKwh,
    gridToAuxiliaryKwh,
    gridImportTotalKwh,
    gridExportKwh,
    socBefore,
    socAfter,
    socBeforePct: socBefore * 100,
    socAfterPct: socAfter * 100,
    powerLimitKw,
    minSoc,
    energyBalanceErrorKwh,
    acBalanceErrorKwh,
    etaCharge: etaChg,
    etaDischarge: etaDis,
  };
}

export function formatBatteryIntervalKwh(value: number, digits = 5): string {
  return `${value.toLocaleString("de-DE", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} kWh`;
}

export function formatBatteryIntervalKw(value: number, digits = 2): string {
  return `${value.toLocaleString("de-DE", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} kW`;
}

export function formatBatteryIntervalPct(value: number, digits = 2): string {
  return `${value.toLocaleString("de-DE", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} %`;
}
