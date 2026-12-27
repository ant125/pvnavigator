import {
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  TIME_STEP_HOURS_15,
  resolveBatteryPowerLimitsKw,
} from "../../../../../packages/pv-core";
import { simulationScope } from "@/lib/methodik/timeStepEnergy";

/**
 * Numbers of `/methodik/physikalisches-speichermodell`, sections 04–10
 * (Abbildungen 3 bis 8, the parameter tables and the worked examples).
 *
 * Efficiencies, the power-limit function and the capacity series come from
 * the production constants of `@pv-core`; nothing is re-declared here. The
 * illustrative inputs of Abbildung 3 are the only own numbers.
 */

// ——— Wirkungsgrade (Abschnitt 06) ———

export type ModelEfficiencies = {
  etaPvToBat: number;
  etaChemCh: number;
  etaChemDis: number;
  etaBatToAc: number;
  /** η_ch = η_PV→Bat · η_chem,ch */
  etaCh: number;
  /** η_dis = η_chem,dis · η_Bat→AC */
  etaDis: number;
  /** η_RT = η_ch · η_dis */
  etaRoundTrip: number;
  /** η_chem,RT = η_chem,ch · η_chem,dis */
  etaChemRoundTrip: number;
};

/** Frozen production values (battery model 1.3.1, hybrid efficiency model). */
export function modelEfficiencies(): ModelEfficiencies {
  const spec = DEFAULT_BATTERY_SPEC;
  const { pvToBatteryEfficiency, batteryChargeEfficiency, batteryDischargeEfficiency, batteryToAcEfficiency } = spec;
  if (
    spec.efficiencyModel !== "hybrid" ||
    pvToBatteryEfficiency === undefined ||
    batteryChargeEfficiency === undefined ||
    batteryDischargeEfficiency === undefined ||
    batteryToAcEfficiency === undefined
  ) {
    throw new Error(
      "speichermodellBattery: the production battery spec must use the hybrid efficiency model with four partial efficiencies"
    );
  }
  const etaCh = pvToBatteryEfficiency * batteryChargeEfficiency;
  const etaDis = batteryDischargeEfficiency * batteryToAcEfficiency;
  return {
    etaPvToBat: pvToBatteryEfficiency,
    etaChemCh: batteryChargeEfficiency,
    etaChemDis: batteryDischargeEfficiency,
    etaBatToAc: batteryToAcEfficiency,
    etaCh,
    etaDis,
    etaRoundTrip: etaCh * etaDis,
    etaChemRoundTrip: batteryChargeEfficiency * batteryDischargeEfficiency,
  };
}

export type ConversionStage = {
  id: "charge-path-input" | "after-charge-conversion" | "stored" | "after-chemical-discharge" | "ac-output";
  label: string;
  /** Energy remaining after this stage (Wh). */
  remainingWh: number;
  /** Energy lost in the conversion that leads to this stage (Wh); 0 for the input. */
  lossWh: number;
  /** Partial efficiency of that conversion; null for the input. */
  efficiency: number | null;
  /** Symbol of the partial efficiency (TeX); null for the input. */
  efficiencySymbolTex: string | null;
};

export type ConversionChain = {
  inputWh: number;
  stages: readonly ConversionStage[];
  totalLossWh: number;
  outputWh: number;
};

/** Abbildung 4: one full cycle without self-discharge and auxiliary energy. */
export function conversionChain(inputWh: number): ConversionChain {
  if (!Number.isFinite(inputWh) || inputWh <= 0) {
    throw new Error("conversionChain: inputWh must be a finite number > 0");
  }
  const e = modelEfficiencies();
  const afterCharge = inputWh * e.etaPvToBat;
  const stored = afterCharge * e.etaChemCh;
  const afterChemicalDischarge = stored * e.etaChemDis;
  const output = afterChemicalDischarge * e.etaBatToAc;
  const stages: ConversionStage[] = [
    {
      id: "charge-path-input",
      label: "Energie am Ladepfad",
      remainingWh: inputWh,
      lossWh: 0,
      efficiency: null,
      efficiencySymbolTex: null,
    },
    {
      id: "after-charge-conversion",
      label: "Nach Energieumwandlung beim Laden",
      remainingWh: afterCharge,
      lossWh: inputWh - afterCharge,
      efficiency: e.etaPvToBat,
      efficiencySymbolTex: String.raw`\eta_{\mathrm{PV\rightarrow Bat}}`,
    },
    {
      id: "stored",
      label: "Intern gespeicherte Energie",
      remainingWh: stored,
      lossWh: afterCharge - stored,
      efficiency: e.etaChemCh,
      efficiencySymbolTex: String.raw`\eta_{\mathrm{chem,ch}}`,
    },
    {
      id: "after-chemical-discharge",
      label: "DC-seitige Entladeenergie",
      remainingWh: afterChemicalDischarge,
      lossWh: stored - afterChemicalDischarge,
      efficiency: e.etaChemDis,
      efficiencySymbolTex: String.raw`\eta_{\mathrm{chem,dis}}`,
    },
    {
      id: "ac-output",
      label: "AC-seitig abgegebene Energie",
      remainingWh: output,
      lossWh: afterChemicalDischarge - output,
      efficiency: e.etaBatToAc,
      efficiencySymbolTex: String.raw`\eta_{\mathrm{Bat\rightarrow AC}}`,
    },
  ];
  return { inputWh, stages, totalLossWh: inputWh - output, outputWh: output };
}

// ——— Kapazitätsfenster (Abschnitt 04) ———

export type CapacityWindowInput = {
  /** Usable capacity C (kWh). */
  usableCapacityKwh: number;
  /** Requested absolute reserve R (kWh). */
  reserveKwh: number;
  /** Relative state of charge s. */
  soc: number;
};

export type CapacityWindow = {
  usableCapacityKwh: number;
  /** R_eff = min(R, C) */
  reserveEffKwh: number;
  sMin: number;
  sMax: number;
  /** C_Betrieb = C − R_eff */
  operatingCapacityKwh: number;
  soc: number;
  /** E_SOC = C · s */
  storedKwh: number;
  /** E_verf = max(0, C (s − s_min)) */
  dischargeableKwh: number;
  /** E_frei = C (s_max − s) */
  freeKwh: number;
};

/** Relations of section 04 (Technische Referenz F-05.1, F-06.1). */
export function capacityWindow(input: CapacityWindowInput): CapacityWindow {
  const { usableCapacityKwh: C, reserveKwh: R, soc: s } = input;
  if (!(C > 0) || !Number.isFinite(C)) throw new Error("capacityWindow: C must be > 0");
  if (!Number.isFinite(R) || R < 0) throw new Error("capacityWindow: R must be ≥ 0");
  const sMax = DEFAULT_BATTERY_SPEC.depthOfDischarge;
  if (!Number.isFinite(s) || s < 0 || s > sMax) {
    throw new Error("capacityWindow: s must lie between 0 and s_max");
  }
  const reserveEffKwh = Math.min(R, C);
  const sMin = reserveEffKwh / C;
  return {
    usableCapacityKwh: C,
    reserveEffKwh,
    sMin,
    sMax,
    operatingCapacityKwh: C - reserveEffKwh,
    soc: s,
    storedKwh: C * s,
    dischargeableKwh: Math.max(0, C * (s - sMin)),
    freeKwh: C * (sMax - s),
  };
}

/** Illustrative example of Abbildung 3 (own numbers, no measured data). */
export const CAPACITY_WINDOW_EXAMPLE: CapacityWindowInput = {
  usableCapacityKwh: 10,
  reserveKwh: 2,
  soc: 0.6,
};

// ——— Leistungsgrenze (Abschnitt 07) ———

/** P_max(C) of the production model (charge and discharge are equal). */
export function maxPowerKw(usableCapacityKwh: number): number {
  const { chargePowerKw, dischargePowerKw } = resolveBatteryPowerLimitsKw(
    usableCapacityKwh,
    DEFAULT_BATTERY_SPEC
  );
  if (chargePowerKw !== dischargePowerKw) {
    throw new Error("maxPowerKw: charge and discharge limits differ in the production model");
  }
  return chargePowerKw;
}

/** E_max = P_max · Δt for one 15-minute step (kWh). */
export function maxEnergyPerStepKwh(usableCapacityKwh: number): number {
  return maxPowerKw(usableCapacityKwh) * TIME_STEP_HOURS_15;
}

export type PowerLimitSegment = {
  /** Lower bound of the segment (exclusive except for the first one). */
  fromKwh: number;
  /** Upper bound of the segment (inclusive). */
  toKwh: number;
  powerKw: number;
};

/**
 * Steps of P_max(C) between the smallest and largest simulated capacity.
 * The break points are found by bisection on the production function
 * (the function is evaluated, not copied).
 */
export function powerLimitSegments(
  lowerKwh: number = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH[0],
  upperKwh: number = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH[DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH.length - 1]
): PowerLimitSegment[] {
  const breaks: number[] = [];
  let left = lowerKwh;
  const step = 0.5;
  for (let right = lowerKwh + step; right <= upperKwh + 1e-9; right += step) {
    if (maxPowerKw(right) !== maxPowerKw(left)) {
      let lo = left;
      let hi = right;
      const before = maxPowerKw(lo);
      for (let i = 0; i < 60; i += 1) {
        const mid = (lo + hi) / 2;
        if (maxPowerKw(mid) === before) lo = mid;
        else hi = mid;
      }
      breaks.push(lo);
    }
    left = right;
  }
  const bounds = [lowerKwh, ...breaks, upperKwh];
  return bounds.slice(0, -1).map((from, i) => ({
    fromKwh: from,
    toKwh: bounds[i + 1],
    powerKw: maxPowerKw(i === 0 ? from : (from + bounds[i + 1]) / 2),
  }));
}

/** Capacities that are simulated (production series, 3 to 30 kWh). */
export function simulatedCapacitiesKwh(): readonly number[] {
  return DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;
}

// ——— Hilfsenergie (Abschnitt 08) ———

export type AuxiliaryModel = {
  /** P_Aux in W (production: `DEFAULT_BATTERY_SPEC.auxiliaryPowerW`). */
  powerW: number;
  /** E_Aux,i = P_Aux / 1000 · Δt for one 15-minute step (kWh). */
  energyPerStepKwh: number;
  /** The same in Wh. */
  energyPerStepWh: number;
  /** E_Aux,a = P_Aux / 1000 · 8760 h (kWh/a). */
  annualKwh: number;
  /** E_Aux,i · steps per model year; equals `annualKwh` (Technische Referenz F-08.1). */
  annualKwhFromSteps: number;
};

/** Constant auxiliary load of the production battery model 1.3.1. */
export function auxiliaryModel(): AuxiliaryModel {
  const powerW = DEFAULT_BATTERY_SPEC.auxiliaryPowerW;
  if (powerW === undefined || !(powerW > 0)) {
    throw new Error("speichermodellBattery: the production battery spec has no auxiliary power");
  }
  const scope = simulationScope();
  const energyPerStepKwh = (powerW / 1000) * scope.timeStepHours;
  return {
    powerW,
    energyPerStepKwh,
    energyPerStepWh: energyPerStepKwh * 1000,
    annualKwh: (powerW / 1000) * scope.hoursPerYear,
    annualKwhFromSteps: energyPerStepKwh * scope.stepsPerYear,
  };
}

export type StandbyMeasurement = {
  /** Operating state in which the standby power was measured. */
  state: "discharged" | "charged";
  label: string;
  minW: number;
  maxW: number;
  meanW: number;
  medianW: number;
};

/**
 * Published standby power consumption of 26 commercial PV battery systems
 * (Orth et al. 2023, Journal of Energy Storage 65, 107299, Kap. 2.6, S. 17,
 * Abb. 16, S. 18; values checked in the full text). Measured data, not model
 * values: they are not production constants.
 */
export const ORTH_STANDBY_MEASUREMENTS: readonly StandbyMeasurement[] = [
  { state: "discharged", label: "Vollständig entladen", minW: 2, maxW: 71, meanW: 18, medianW: 12 },
  { state: "charged", label: "Vollständig geladen", minW: 1, maxW: 45, meanW: 9, medianW: 5 },
] as const;

// ——— Selbstentladung (Abschnitt 09) ———

export type SelfDischargeModel = {
  /** r_m: relative loss per mean model month (production: 0.01). */
  monthlyRate: number;
  /** h̄_m = 8760 / 12 (h). */
  hoursPerMonth: number;
  /** f_h = (1 − r_m)^(1 / h̄_m) */
  retentionPerHour: number;
  /** f_Δt = (1 − r_m)^(Δt / h̄_m) for the 15-minute step. */
  retentionPerStep: number;
};

export function selfDischargeModel(): SelfDischargeModel {
  const rate = DEFAULT_BATTERY_SPEC.selfDischargePerMonth;
  if (rate === undefined || !(rate > 0) || !(rate < 1)) {
    throw new Error("speichermodellBattery: the production battery spec has no usable self-discharge rate");
  }
  const scope = simulationScope();
  const hoursPerMonth = scope.hoursPerYear / 12;
  return {
    monthlyRate: rate,
    hoursPerMonth,
    retentionPerHour: Math.pow(1 - rate, 1 / hoursPerMonth),
    retentionPerStep: Math.pow(1 - rate, scope.timeStepHours / hoursPerMonth),
  };
}

/** Interaction ranges of Abbildung 7. */
export const SELF_DISCHARGE_CHART = {
  energyMinKwh: 1,
  energyMaxKwh: 30,
  energyStepKwh: 1,
  energyDefaultKwh: 10,
  monthsMin: 1,
  monthsMax: 24,
  monthsDefault: 12,
  /** x range of the chart (months). */
  axisMonths: 24,
} as const;

/** Remaining energy fraction after `months` mean model months: (1 − r_m)^m. */
export function selfDischargeRetention(months: number): number {
  return Math.pow(1 - selfDischargeModel().monthlyRate, months);
}

export type SelfDischargeState = {
  initialKwh: number;
  months: number;
  /** E(m) = E_0 · (1 − r_m)^m */
  remainingKwh: number;
  lossKwh: number;
  /** Remaining share (0–1). */
  remainingShare: number;
};

/** Isolated storage without any charge, discharge, auxiliary load or reserve. */
export function selfDischargeState(initialKwh: number, months: number): SelfDischargeState {
  if (!Number.isFinite(initialKwh) || initialKwh < 0) {
    throw new Error("selfDischargeState: initial energy must be ≥ 0");
  }
  if (!Number.isFinite(months) || months < 0) {
    throw new Error("selfDischargeState: months must be ≥ 0");
  }
  const remainingShare = selfDischargeRetention(months);
  const remainingKwh = initialKwh * remainingShare;
  return { initialKwh, months, remainingKwh, lossKwh: initialKwh - remainingKwh, remainingShare };
}

// ——— Reservenerhaltung (Abschnitt 10) ———

export type ReserveMaintenanceExample = {
  reserveKwh: number;
  /** E_SD,Res,i = R (1 − f_Δt) per 15-minute step (kWh). */
  stepLossKwh: number;
  /** N_Jahr · R (1 − f_Δt): stored energy restored per model year (kWh/a). */
  restoredStoredKwhPerYear: number;
  /** Divided by η_ch: grid import per model year (kWh/a). */
  gridImportKwhPerYear: number;
};

/**
 * Isolated example of section 10: the storage sits exactly at the reserve
 * limit at the start of every step, no PV surplus is available and the
 * reserve is fully restored from the grid after every step.
 */
export function reserveMaintenanceExample(reserveKwh: number): ReserveMaintenanceExample {
  if (!Number.isFinite(reserveKwh) || reserveKwh < 0) {
    throw new Error("reserveMaintenanceExample: reserve must be ≥ 0");
  }
  const { retentionPerStep } = selfDischargeModel();
  const { etaCh } = modelEfficiencies();
  const steps = simulationScope().stepsPerYear;
  const stepLossKwh = reserveKwh * (1 - retentionPerStep);
  const restoredStoredKwhPerYear = steps * stepLossKwh;
  return {
    reserveKwh,
    stepLossKwh,
    restoredStoredKwhPerYear,
    gridImportKwhPerYear: restoredStoredKwhPerYear / etaCh,
  };
}

// ——— Energiebilanz (Abschnitt 11, Abbildung 9) ———

/** Inputs of the worked example "Energiebilanz eines Ladeintervalls". */
export const ENERGY_BALANCE_EXAMPLE_INPUT = {
  usableCapacityKwh: 10,
  initialSocKwh: 0,
  reserveKwh: 0,
  pvKwh: 2,
  loadKwh: 0.5,
} as const;

export type ChargeIntervalBalance = {
  usableCapacityKwh: number;
  pvKwh: number;
  loadKwh: number;
  /** E_Aux,i (kWh per 15-minute step; production auxiliary power). */
  auxKwh: number;
  /** E_sur,Aux,i = E_PV − E_Last − E_Aux */
  surplusAfterAuxKwh: number;
  /** E_Bat,ch,max,i = P_max · Δt */
  maxChargePathKwh: number;
  /** E_Bat,ch,i = min(E_sur,Aux, E_Bat,ch,max) (capacity room is not limiting here). */
  chargePathKwh: number;
  /** E_stored,i = E_Bat,ch,i · η_ch */
  storedKwh: number;
  /** E_loss,ch,i = E_Bat,ch,i − E_stored,i */
  chargeLossKwh: number;
  exportKwh: number;
  importKwh: number;
  /** Left side of the balance minus the sum of the destinations (must be 0). */
  balanceResidualKwh: number;
};

/**
 * One 15-minute charging interval with PV surplus: empty storage, no reserve,
 * PV 2 kWh, household load 0.5 kWh. Derived only from the production
 * constants; checked against `calculateBatterySimulation` in the tests.
 */
export function chargeIntervalBalance(
  input: { usableCapacityKwh: number; pvKwh: number; loadKwh: number } = ENERGY_BALANCE_EXAMPLE_INPUT
): ChargeIntervalBalance {
  const { usableCapacityKwh, pvKwh, loadKwh } = input;
  const { etaCh } = modelEfficiencies();
  const auxKwh = auxiliaryModel().energyPerStepKwh;
  const surplusAfterAuxKwh = pvKwh - loadKwh - auxKwh;
  if (!(surplusAfterAuxKwh > 0)) {
    throw new Error("chargeIntervalBalance: the example needs a PV surplus after load and auxiliary energy");
  }
  const maxChargePathKwh = maxEnergyPerStepKwh(usableCapacityKwh);
  const roomChargePathKwh = usableCapacityKwh / etaCh; // empty storage, no reserve
  const chargePathKwh = Math.min(surplusAfterAuxKwh, maxChargePathKwh, roomChargePathKwh);
  const storedKwh = chargePathKwh * etaCh;
  const chargeLossKwh = chargePathKwh - storedKwh;
  const exportKwh = surplusAfterAuxKwh - chargePathKwh;
  const importKwh = 0;
  const balanceResidualKwh =
    pvKwh + importKwh - (loadKwh + auxKwh + exportKwh + chargeLossKwh + storedKwh);
  return {
    usableCapacityKwh,
    pvKwh,
    loadKwh,
    auxKwh,
    surplusAfterAuxKwh,
    maxChargePathKwh,
    chargePathKwh,
    storedKwh,
    chargeLossKwh,
    exportKwh,
    importKwh,
    balanceResidualKwh,
  };
}

// ——— Äquivalente DC-Vollzyklen (Abschnitt 12, Abbildung 10) ———

/** Interaction ranges of Abbildung 10 (freely chosen inputs, not simulated results). */
export const DC_CYCLE_DEMO = {
  capacityMinKwh: 3,
  capacityMaxKwh: 30,
  capacityStepKwh: 1,
  capacityDefaultKwh: 10,
  acMinKwh: 0,
  acMaxKwh: 6000,
  acStepKwh: 50,
  acDefaultKwh: 2450,
} as const;

export type DcCycleEnergies = {
  usableCapacityKwh: number;
  /** E_entnommen: energy withdrawn from the internal store (kWh). */
  internalKwh: number;
  /** E_dis,DC = E_entnommen · η_chem,dis = E_dis,AC / η_Bat→AC (kWh). */
  dcKwh: number;
  /** E_dis,AC = E_dis,DC · η_Bat→AC = E_entnommen · η_dis (kWh). */
  acKwh: number;
  /** E_loss,Bat→AC = E_dis,DC − E_dis,AC (kWh). */
  lossBatToAcKwh: number;
  /** n_DC = E_dis,DC / C (per year when the energies are annual sums). */
  dcCycles: number;
};

/** Internal withdrawal given: forward through the discharge chain. */
export function dcCycleEnergiesFromInternal(usableCapacityKwh: number, internalKwh: number): DcCycleEnergies {
  if (!(usableCapacityKwh > 0) || !Number.isFinite(usableCapacityKwh)) {
    throw new Error("dcCycleEnergies: capacity must be > 0");
  }
  if (!Number.isFinite(internalKwh) || internalKwh < 0) {
    throw new Error("dcCycleEnergies: energy must be ≥ 0");
  }
  const { etaChemDis, etaBatToAc } = modelEfficiencies();
  const dcKwh = internalKwh * etaChemDis;
  const acKwh = dcKwh * etaBatToAc;
  return {
    usableCapacityKwh,
    internalKwh,
    dcKwh,
    acKwh,
    lossBatToAcKwh: dcKwh - acKwh,
    dcCycles: dcKwh / usableCapacityKwh,
  };
}

/** AC discharge given (the quantity reported by the model): backwards through the chain. */
export function dcCycleEnergiesFromAc(usableCapacityKwh: number, acKwh: number): DcCycleEnergies {
  if (!Number.isFinite(acKwh) || acKwh < 0) {
    throw new Error("dcCycleEnergies: energy must be ≥ 0");
  }
  const { etaDis } = modelEfficiencies();
  return dcCycleEnergiesFromInternal(usableCapacityKwh, acKwh / etaDis);
}
