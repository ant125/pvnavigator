/**
 * Documentation helper mirroring production E/4 expansion for one hour.
 * Input is mean power in kW over one hour → energy kWh, then four equal quarters.
 */

export function hourEnergyFromMeanPowerKw(powerKw: number): number {
  if (!Number.isFinite(powerKw) || powerKw < 0) {
    throw new Error("hourEnergyFromMeanPowerKw: power must be a finite ≥ 0 kW");
  }
  return powerKw * 1;
}

export function expandHourEnergyToQuarterHours(hourEnergyKwh: number): {
  quartersKwh: readonly [number, number, number, number];
  sumKwh: number;
  differenceKwh: number;
} {
  if (!Number.isFinite(hourEnergyKwh) || hourEnergyKwh < 0) {
    throw new Error(
      "expandHourEnergyToQuarterHours: energy must be a finite ≥ 0 kWh"
    );
  }
  const q = hourEnergyKwh / 4;
  const quartersKwh = [q, q, q, q] as const;
  const sumKwh = quartersKwh.reduce((sum, value) => sum + value, 0);
  return {
    quartersKwh,
    sumKwh,
    differenceKwh: sumKwh - hourEnergyKwh,
  };
}

/** Synthetic no-storage interval balances for the documentation demo. */
export function syntheticNoStorageBalance(
  pvKwh: readonly number[],
  loadKwh: readonly number[]
): {
  pvEnergyKwh: number;
  loadEnergyKwh: number;
  directSelfConsumptionKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
} {
  if (pvKwh.length !== loadKwh.length) {
    throw new Error("syntheticNoStorageBalance: length mismatch");
  }
  let direct = 0;
  let imp = 0;
  let exp = 0;
  let pvSum = 0;
  let loadSum = 0;
  for (let i = 0; i < pvKwh.length; i++) {
    const p = pvKwh[i]!;
    const l = loadKwh[i]!;
    if (![p, l].every((v) => Number.isFinite(v) && v >= 0)) {
      throw new Error("syntheticNoStorageBalance: non-finite or negative");
    }
    pvSum += p;
    loadSum += l;
    const d = Math.min(p, l);
    direct += d;
    exp += p - d;
    imp += l - d;
  }
  return {
    pvEnergyKwh: pvSum,
    loadEnergyKwh: loadSum,
    directSelfConsumptionKwh: direct,
    gridImportKwh: imp,
    gridExportKwh: exp,
  };
}

export const TEMPORAL_DISTRIBUTION_LOAD_KWH = [0.5, 0.5, 0, 0] as const;
export const TEMPORAL_DISTRIBUTION_PROFILE_A_KWH = [0, 0, 0.5, 0.5] as const;
export const TEMPORAL_DISTRIBUTION_PROFILE_B_KWH = [
  0.25, 0.25, 0.25, 0.25,
] as const;
