import {
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  TIME_STEP_HOURS_15,
  resolveBatteryPowerLimitsKw,
} from "../../../../../packages/pv-core";

/**
 * Numbers of `/methodik/physikalisches-speichermodell`, sections 04–07
 * (Abbildungen 3 bis 5 and the parameter tables).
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
