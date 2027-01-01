/**
 * Physical kernel – serializable multi-year battery physics result.
 * Pure math, no I/O, no React, no Server Actions.
 *
 * Pipeline:
 *   Calculation Input
 *     → PhysicalKernelResult   (this module; kept server-side)
 *       → SpeicherGrenzPayload (compact averages for the free UI)
 *         → future DB persistence of PhysicalKernelResult
 */

import {
  calculateBatterySimulation,
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  DEFAULT_TIME_STEP_HOURS,
  type BatterySpec,
  type BatterySimulationResult,
} from "./battery";
import { calculateEigenverbrauch } from "./eigenverbrauch";
import { expectedStepsPerYearForTimeStepHours } from "./quarterHourGrid";

/**
 * Version of the 0 kWh baseline rule for EV-first PV-surplus charging:
 * `SC0 = Σ min(pv, load − evGridOnly)` per step (grid-only EV top-up is
 * entirely grid import). The legacy rule `Σ min(pv, load)` is v1. Other EV
 * modes never differed between v1 and v2 and carry no marker.
 * Independent of `BATTERY_MODEL_VERSION`, which this rule does not change.
 */
export const ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY =
  "zero-storage-baseline/v2" as const;

/**
 * Current 0 kWh baseline rule for EV-first PV-surplus charging. Same formula
 * as v2, but applied to the EV plan of a house without a battery system:
 * `SC0 = Σ min(pv, load0 − evGridOnly0)`, where `load0` and `evGridOnly0`
 * come from a plan that reserves no PV for battery standby demand
 * (`RunPhysicalKernelParams.getEvFirstWithoutStorageForYear`). v2 applied the
 * formula to the plan of the battery runs, which reserves that standby
 * demand although no battery exists. Baseline grid import is `load0 − SC0`:
 * never combine this SC0 with the battery runs' load.
 * Independent of `BATTERY_MODEL_VERSION`; battery rows are unchanged.
 */
export const ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY =
  "zero-storage-baseline/v3" as const;

/** Inclusive start of the physical weather-year reference period (PVGIS-SARAH2). */
export const DEFAULT_MULTI_YEAR_START = 2006;
/** Inclusive end of the physical weather-year reference period (PVGIS-SARAH2). */
export const DEFAULT_MULTI_YEAR_END = 2020;

/** Default weather years: 2006–2020 (15 independent simulations). */
export const DEFAULT_MULTI_YEAR_YEARS: ReadonlyArray<number> = Array.from(
  { length: DEFAULT_MULTI_YEAR_END - DEFAULT_MULTI_YEAR_START + 1 },
  (_, i) => DEFAULT_MULTI_YEAR_START + i
);

/**
 * Investigated usable capacities for a new calculation, 1 kWh steps.
 * Stored reports keep the `batterySizes` written into their snapshot.
 * Registry: `sim-usable-capacity-3-30`.
 */
export const CAPACITY_SWEEP_ID = "usable-kwh-3-30-v1" as const;

export const DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH: ReadonlyArray<number> =
  Array.from({ length: 28 }, (_, i) => i + 3);

/**
 * Shape version of PhysicalKernelResult (independent of battery physics).
 * Bump when adding/removing/renaming kernel fields, not when changing
 * efficiencies or dispatch (that is BATTERY_MODEL_VERSION).
 *
 * 1.1.0: meta.timeStepHours / timeStepMinutes / stepsPerYear added.
 * 1.2.0: reserve-maintenance flows (`gridToReserveKwh`, `pvToReserveKwh`,
 * `reserveRestoredStoredKwh`, `reserveChargeLossKwh`, deficit fields) per
 * battery and year, their multi-year averages, and `pvToReserveKwh` /
 * `gridToReserveKwh` in the hourly series. `gridImportKwh` now includes the
 * reserve grid import.
 *
 * 1.3.0: load of the 0 kWh case for EV-first PV-surplus charging
 * (`loadWithoutStorageKwh` per year, `averageLoadWithoutStorageKwhAnnual`) and
 * `zeroStorageBaselineVersion` "zero-storage-baseline/v3". All three are
 * absent in every other charging mode. Battery rows are unchanged.
 *
 * Not to be confused with the former battery model 1.3.0
 * (`BATTERY_MODEL_VERSION`, now 1.3.1); the two are numbered independently.
 */
export const PHYSICAL_KERNEL_SCHEMA_VERSION = "1.3.0" as const;

/** Production PVGIS radiation database used by the orchestrator. */
export const DEFAULT_WEATHER_DATABASE = "PVGIS-SARAH2" as const;

/**
 * Per-step battery + grid series for one (year, size) pair.
 * PV and load are stored once per weather year, not here.
 * Field names remain `hourly*` for API compatibility; one sample per
 * simulation step (a clock hour only when `timeStepHours` is 1).
 */
export type PhysicalKernelHourlySeries = {
  /** SoC fraction after the step (same convention as `socHourly`). */
  soc: number[];
  /** AC surplus entering the charge path (`toChargeRaw`), kWh per step. */
  batteryChargeKwh: number[];
  /** AC energy delivered from the battery (household + aux), kWh per step. */
  batteryDischargeKwh: number[];
  /** Grid import serving residual household + auxiliary, kWh per step. */
  gridImportKwh: number[];
  /** PV surplus not stored → export, kWh per step. */
  gridExportKwh: number[];
  /** PV surplus (AC) used to restore the backup reserve, kWh per step. */
  pvToReserveKwh?: number[];
  /** Grid import (AC) used only to restore the backup reserve, kWh per step. */
  gridToReserveKwh?: number[];
};

/**
 * Annual physical result for one weather year × one battery size.
 * JSON-serializable; no class instances.
 */
export type PhysicalKernelBatteryYearResult = {
  usableCapacityKwh: number;
  selfConsumptionWithStorageKwh: number;
  gridToHouseholdKwh: number;
  gridToAuxiliaryKwh: number;
  /**
   * Grid import used only to restore the protected backup reserve
   * (model ≥ 1.3.0). Not household, auxiliary or EV consumption.
   */
  gridToReserveKwh: number;
  /** PV surplus (AC) used to restore the backup reserve. */
  pvToReserveKwh: number;
  /** Stored energy added by reserve restoration (after charge losses). */
  reserveRestoredStoredKwh: number;
  /** Charge-path losses of reserve restoration (inside `chargeLossKwh`). */
  reserveChargeLossKwh: number;
  /** Effective reserve (stored kWh): min(R, C · depthOfDischarge). */
  reserveTargetKwh: number;
  /** Requested reserve beyond the capacity; can never be held. */
  reserveCapacityShortfallKwh: number;
  /** Stored-energy deficit below the reserve after the last step. */
  reserveDeficitEndKwh: number;
  /** Largest deficit left after any step. */
  reserveDeficitMaxKwh: number;
  /** Steps that ended with a deficit (charging-power limit). */
  reserveDeficitSteps: number;
  /**
   * Total purchased electricity:
   * gridToHouseholdKwh + gridToAuxiliaryKwh + gridToReserveKwh.
   */
  gridImportKwh: number;
  gridExportKwh: number;
  batteryChargedKwh: number;
  batteryDischargedKwh: number;
  batteryChargedStoredKwh: number;
  batteryDischargedFromSocKwh: number;
  /**
   * Current-model cycles: AC discharged / usable capacity.
   * Not a rainflow or degradation result.
   */
  equivalentFullCyclesAc: number;
  chargeLossKwh: number;
  dischargeLossKwh: number;
  chargeLossPvToBatteryKwh?: number;
  chargeLossChemicalKwh?: number;
  dischargeLossChemicalKwh?: number;
  dischargeLossBatteryToAcKwh?: number;
  selfDischargeLossKwh: number;
  /** chargeLoss + dischargeLoss + selfDischarge (UI Batterieverluste). */
  batteryLossesKwh: number;
  auxiliaryConsumptionKwh: number;
  directPvToHouseholdKwh: number;
  directPvToAuxiliaryKwh: number;
  batteryToHouseholdKwh: number;
  batteryToAuxiliaryKwh: number;
  socStartKwh: number;
  socStartPct: number;
  socEndKwh: number;
  socEndPct: number;
  energyBalanceErrorKwh: number;
  /**
   * Household Eigenverbrauch / household load (0–1). Diagnostic only.
   * Aggregated Autarkie remains the quotient of multi-year means.
   */
  autarkie: number;
  /**
   * Household Eigenverbrauch / PV yield (0–1). Diagnostic only.
   * Aggregated Eigenverbrauchsquote remains the quotient of means.
   */
  eigenverbrauchsquote: number;
  /** Present only when hourly collection is enabled for this size. */
  hourly?: PhysicalKernelHourlySeries;
  /**
   * Home-charging energy of PV-Überschussladen at this capacity.
   * Absent on Standardladen and on kernels without that strategy.
   */
  evHomeKwh?: number;
  evSurplusKwh?: number;
  evGridKwh?: number;
};

export type PhysicalKernelYearResult = {
  year: number;
  pvYieldKwh: number;
  loadKwh: number;
  selfConsumptionWithoutStorageKwh: number;
  /**
   * Load of the 0 kWh case (household + heat pump + EV planned without a
   * battery system). Present only for EV-first PV-surplus with baseline v3;
   * otherwise the 0 kWh case has the load `loadKwh`.
   */
  loadWithoutStorageKwh?: number;
  /**
   * PV series for this weather year (one sample per simulation step).
   * Stored once (not per battery size). Present only when `includeHourly` is true.
   */
  hourlyPvKwh?: number[];
  /**
   * Household (+ merged HP) load for this weather year (one sample per step).
   * Stored once. Present only when `includeHourly` is true.
   */
  hourlyLoadKwh?: number[];
  batteries: PhysicalKernelBatteryYearResult[];
  /** PV-Überschussladen without a home battery. Absent otherwise. */
  evHomeWithoutStorageKwh?: number;
  evSurplusWithoutStorageKwh?: number;
  evGridWithoutStorageKwh?: number;
};

export type PhysicalKernelMeta = {
  /** Battery physics model (`BATTERY_MODEL_VERSION`). */
  modelVersion: typeof BATTERY_MODEL_VERSION;
  /** PhysicalKernelResult JSON shape version. */
  kernelSchemaVersion: typeof PHYSICAL_KERNEL_SCHEMA_VERSION;
  weatherDatabase: string;
  weatherPeriod: {
    startYear: number;
    endYear: number;
  };
  createdAt: string;
  includeHourly: boolean;
  /** Sizes that actually received hourly series (empty when includeHourly is false). */
  hourlyBatterySizes: number[];
  /** Simulation step duration in hours (production: 0.25). */
  timeStepHours: number;
  /** Simulation step duration in minutes (production: 15). */
  timeStepMinutes: number;
  /** Steps per weather year (production: 35040). */
  stepsPerYear: number;
};

/**
 * Compact multi-year averages — identical semantics to Phase 2.
 * These fields are copied into SpeicherGrenzPayload for the free UI.
 */
export type PhysicalKernelAggregates = {
  average: Record<number, number>;
  averageBatteryChargedKwh: Record<number, number>;
  averageBatteryDischargedKwh: Record<number, number>;
  averageDirectPvToHouseholdKwh: Record<number, number>;
  averageDirectPvToAuxiliaryKwh: Record<number, number>;
  averageBatteryToHouseholdKwh: Record<number, number>;
  averageBatteryToAuxiliaryKwh: Record<number, number>;
  averageGridToHouseholdKwh: Record<number, number>;
  averageGridToAuxiliaryKwh: Record<number, number>;
  averageGridExportKwh: Record<number, number>;
  averageAuxiliaryConsumptionKwh: Record<number, number>;
  averageChargeLossKwh: Record<number, number>;
  averageDischargeLossKwh: Record<number, number>;
  averageChargeLossPvToBatteryKwh: Record<number, number>;
  averageChargeLossChemicalKwh: Record<number, number>;
  averageDischargeLossChemicalKwh: Record<number, number>;
  averageDischargeLossBatteryToAcKwh: Record<number, number>;
  averageSocStartKwh: Record<number, number>;
  averageSocEndKwh: Record<number, number>;
  averageSocEndPct: Record<number, number>;
  averageEnergyBalanceErrorKwh: Record<number, number>;
  averageSelfDischargeLossKwh: Record<number, number>;
  /** Reserve maintenance (model ≥ 1.3.0); all 0 without a backup reserve. */
  averageGridToReserveKwh: Record<number, number>;
  averagePvToReserveKwh: Record<number, number>;
  averageReserveRestoredStoredKwh: Record<number, number>;
  averageReserveChargeLossKwh: Record<number, number>;
  averageReserveDeficitEndKwh: Record<number, number>;
  averageSelfConsumptionWithoutStorageKwh: number;
  averagePvYieldKwhAnnual: number;
  averageLoadKwhAnnual: number;
  /** Mean of `loadWithoutStorageKwh`. Present only with baseline v3. */
  averageLoadWithoutStorageKwhAnnual?: number;
  /**
   * Present only for PV-Überschussladen mit Bedarfsabsicherung.
   * `averageLoadKwhAnnual` stays the inflexible load. Home charging is
   * added per capacity so the comparison uses the same strategy.
   */
  storageFirstEv?: {
    averageHomeWithoutStorageKwh: number;
    averageSurplusWithoutStorageKwh: number;
    averageGridWithoutStorageKwh: number;
    averageHomeKwh: Record<number, number>;
    averageSurplusKwh: Record<number, number>;
    averageGridKwh: Record<number, number>;
  };
};

/**
 * Internal serializable physical result.
 * Must not be sent to the browser as-is (use compact aggregates instead).
 */
export type PhysicalKernelResult = PhysicalKernelAggregates & {
  meta: PhysicalKernelMeta;
  batterySizes: number[];
  /**
   * Compact Eigenverbrauch index year → size → kWh.
   * Same shape as Phase 2 `yearly`; full ledgers live in `years`.
   */
  yearly: Record<number, Record<number, number>>;
  years: PhysicalKernelYearResult[];
  batteryModelVersion: typeof BATTERY_MODEL_VERSION;
  /**
   * Present only when `getEvGridOnlyForYear` was supplied (EV-first): v3 with
   * `getEvFirstWithoutStorageForYear`, v2 without it.
   */
  zeroStorageBaselineVersion?:
    | typeof ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY
    | typeof ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY;
};

/** EV-first load of one weather year in a house without a battery system. */
export type EvFirstWithoutStorageYear = {
  /** Household + heat pump + EV per step. */
  loadKwh: readonly number[];
  /** EV grid top-up contained in `loadKwh` per step. */
  evGridOnlyKwh: readonly number[];
};

export type RunPhysicalKernelParams = {
  years?: ReadonlyArray<number>;
  batterySizes?: ReadonlyArray<number>;
  getLoadForYear: (year: number) => number[];
  getPvForYear: (year: number) => number[];
  /**
   * Optional EV grid top-up inside that year's load. The battery does not
   * serve it. Omit for the unmanaged load path.
   */
  getEvGridOnlyForYear?: (year: number) => number[] | undefined;
  /**
   * EV-first only, together with `getEvGridOnlyForYear`: load and grid top-up
   * of the 0 kWh case, planned without battery standby demand. Used for the
   * baseline only, never for a battery size. Production EV-first runs always
   * supply it; without it the baseline keeps rule v2 and is marked v2.
   */
  getEvFirstWithoutStorageForYear?: (year: number) => EvFirstWithoutStorageYear;
  /**
   * PV-Überschussladen after the home battery. `usableCapacityKwh` null
   * is the same strategy without a battery. Do not combine with
   * `getEvGridOnlyForYear`.
   */
  applyStorageFirstEv?: (request: {
    year: number;
    usableCapacityKwh: number | null;
    residualKwh: readonly number[];
  }) => {
    surplusKwh: readonly number[];
    gridKwh: readonly number[];
  };
  batterySpec?: BatterySpec;
  backupReserveKwh?: number;
  /**
   * Duration of one battery simulation step in hours.
   * Default {@link DEFAULT_TIME_STEP_HOURS} (1) for hourly regression.
   * Production SpeicherGrenze passes {@link TIME_STEP_HOURS_15} (0.25).
   * Year length must match: dt=1 → 8760, dt=0.25 → 35040.
   */
  timeStepHours?: number;
  /**
   * When false (default), no per-step arrays are retained on the result.
   * SpeicherGrenze production path must leave this false.
   * `hourly*` series are per simulation step, not necessarily per clock hour.
   */
  includeHourly?: boolean;
  /**
   * If `includeHourly` is true, collect battery hourly series only for these
   * sizes. Omit to collect for every simulated size. PV/load hourly series
   * are still stored once per year whenever `includeHourly` is true.
   */
  hourlyBatterySizes?: ReadonlyArray<number>;
  weatherDatabase?: string;
  createdAt?: string;
};

function assertYearSeries(
  arr: readonly number[],
  label: string,
  expectedLength: number
): void {
  if (arr.length !== expectedLength) {
    throw new Error(
      `${label} length mismatch: expected ${expectedLength}, got ${arr.length}`
    );
  }
  for (let i = 0; i < expectedLength; i++) {
    const v = arr[i];
    if (!Number.isFinite(v)) {
      throw new Error(`${label}[${i}] is not finite`);
    }
    if (v < 0) {
      throw new Error(`${label}[${i}] is negative`);
    }
  }
}

function sumFinite(values: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  return sum;
}

function averageFiniteYears(
  years: readonly number[],
  yearlyValues: Record<number, number>
): number {
  let sum = 0;
  let count = 0;
  for (const year of years) {
    const v = yearlyValues[year];
    if (typeof v === "number" && Number.isFinite(v)) {
      sum += v;
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}

function toBatteryYearResult(
  size: number,
  result: BatterySimulationResult,
  loadKwhAnnual: number,
  pvYieldKwh: number,
  hourly?: PhysicalKernelHourlySeries
): PhysicalKernelBatteryYearResult {
  const gridImportKwh =
    result.gridToHouseholdKwh +
    result.gridToAuxiliaryKwh +
    result.gridToReserveKwh;
  const batteryLossesKwh =
    result.chargeLossKwh +
    result.dischargeLossKwh +
    result.totalSelfDischargeLossKwh;

  const out: PhysicalKernelBatteryYearResult = {
    usableCapacityKwh: size,
    selfConsumptionWithStorageKwh: result.selfConsumptionWithStorage,
    gridToHouseholdKwh: result.gridToHouseholdKwh,
    gridToAuxiliaryKwh: result.gridToAuxiliaryKwh,
    gridToReserveKwh: result.gridToReserveKwh,
    pvToReserveKwh: result.pvToReserveKwh,
    reserveRestoredStoredKwh: result.reserveRestoredStoredKwh,
    reserveChargeLossKwh: result.reserveChargeLossKwh,
    reserveTargetKwh: result.reserveTargetKwh,
    reserveCapacityShortfallKwh: result.reserveCapacityShortfallKwh,
    reserveDeficitEndKwh: result.reserveDeficitEndKwh,
    reserveDeficitMaxKwh: result.reserveDeficitMaxKwh,
    reserveDeficitSteps: result.reserveDeficitSteps,
    gridImportKwh,
    gridExportKwh: result.gridExportKwh,
    batteryChargedKwh: result.totalChargedKwh,
    batteryDischargedKwh: result.totalDischargedKwh,
    batteryChargedStoredKwh: result.totalChargedStoredKwh,
    batteryDischargedFromSocKwh: result.totalDischargedFromSocKwh,
    equivalentFullCyclesAc: result.cyclesPerYear,
    chargeLossKwh: result.chargeLossKwh,
    dischargeLossKwh: result.dischargeLossKwh,
    selfDischargeLossKwh: result.totalSelfDischargeLossKwh,
    batteryLossesKwh,
    auxiliaryConsumptionKwh: result.auxiliaryConsumptionKwh,
    directPvToHouseholdKwh: result.directPvToHouseholdKwh,
    directPvToAuxiliaryKwh: result.directPvToAuxiliaryKwh,
    batteryToHouseholdKwh: result.batteryToHouseholdKwh,
    batteryToAuxiliaryKwh: result.batteryToAuxiliaryKwh,
    socStartKwh: result.socStartKwh,
    socStartPct: result.socStartPct,
    socEndKwh: result.socEndKwh,
    socEndPct: result.socEndPct,
    energyBalanceErrorKwh: result.energyBalanceErrorKwh,
    autarkie:
      loadKwhAnnual > 0
        ? result.selfConsumptionWithStorage / loadKwhAnnual
        : 0,
    eigenverbrauchsquote:
      pvYieldKwh > 0 ? result.selfConsumptionWithStorage / pvYieldKwh : 0,
  };

  if (typeof result.chargeLossPvToBatteryKwh === "number") {
    out.chargeLossPvToBatteryKwh = result.chargeLossPvToBatteryKwh;
  }
  if (typeof result.chargeLossChemicalKwh === "number") {
    out.chargeLossChemicalKwh = result.chargeLossChemicalKwh;
  }
  if (typeof result.dischargeLossChemicalKwh === "number") {
    out.dischargeLossChemicalKwh = result.dischargeLossChemicalKwh;
  }
  if (typeof result.dischargeLossBatteryToAcKwh === "number") {
    out.dischargeLossBatteryToAcKwh = result.dischargeLossBatteryToAcKwh;
  }
  if (hourly) {
    out.hourly = hourly;
  }
  return out;
}

function sumSeries(values: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum;
}

function assertAllocationSeries(
  values: readonly number[],
  steps: number,
  label: string
): void {
  if (values.length !== steps) {
    throw new Error(`${label} length must match the simulation`);
  }
  for (let i = 0; i < steps; i++) {
    const value = values[i];
    if (!Number.isFinite(value) || value < -1e-9) {
      throw new Error(`${label}[${i}] must be finite and ≥ 0`);
    }
  }
}

/**
 * Move EV surplus from export into self-consumption and add the grid
 * top-up to grid import. The battery SoC ledger is left unchanged.
 */
function applyStorageFirstToBattery(
  result: BatterySimulationResult,
  allocation: { surplusKwh: readonly number[]; gridKwh: readonly number[] },
  steps: number
): { homeKwh: number; surplusKwh: number; gridKwh: number } {
  assertAllocationSeries(allocation.surplusKwh, steps, "EV surplus");
  assertAllocationSeries(allocation.gridKwh, steps, "EV grid");
  const exportSeries = result.gridExportSeriesKwh;
  if (!exportSeries || exportSeries.length !== steps) {
    throw new Error("storage-first EV requires the battery export series");
  }
  let surplus = 0;
  let grid = 0;
  for (let i = 0; i < steps; i++) {
    const taken = allocation.surplusKwh[i];
    if (taken > exportSeries[i] + 1e-6) {
      throw new Error("EV surplus exceeds the residual after the home battery");
    }
    surplus += taken;
    grid += allocation.gridKwh[i];
    if (result.hourlyGridExportKwh) {
      result.hourlyGridExportKwh[i] -= taken;
    }
    if (result.hourlyGridImportKwh) {
      result.hourlyGridImportKwh[i] += allocation.gridKwh[i];
    }
  }
  result.selfConsumptionWithStorage += surplus;
  result.gridExportKwh -= surplus;
  result.gridToHouseholdKwh += grid;
  return { homeKwh: surplus + grid, surplusKwh: surplus, gridKwh: grid };
}

/**
 * 0 kWh self-consumption when part of the load must stay on the grid
 * (EV-first PV-surplus top-up). Per step PV serves only `load − evGridOnly`,
 * with the same bounds check and subtraction as the battery run
 * (`calculateBatterySimulation`), so baseline and battery rows share one
 * grid-only convention. The top-up therefore appears entirely in baseline
 * grid import (`load − SC0`), and PV it no longer serves is exported.
 */
function selfConsumptionExcludingGridOnly(
  loadKwh: readonly number[],
  pvKwh: readonly number[],
  evGridOnlyKwh: readonly number[],
  steps: number
): number {
  if (evGridOnlyKwh.length !== steps) {
    throw new Error("evGridOnlyKwh length must match the simulation");
  }
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const evGrid = evGridOnlyKwh[i];
    if (!(evGrid >= -1e-9) || evGrid > loadKwh[i] + 1e-6) {
      throw new Error(`evGridOnlyKwh[${i}] is outside the step load`);
    }
    sum += Math.min(pvKwh[i], loadKwh[i] - evGrid);
  }
  return sum;
}

function residualWithoutStorage(
  pvKwh: readonly number[],
  loadKwh: readonly number[]
): number[] {
  const residual = new Array<number>(pvKwh.length);
  for (let i = 0; i < pvKwh.length; i++) {
    residual[i] = Math.max(0, pvKwh[i] - loadKwh[i]);
  }
  return residual;
}

function pickHourly(
  result: BatterySimulationResult
): PhysicalKernelHourlySeries | undefined {
  if (
    !result.hourlyChargeKwh ||
    !result.hourlyDischargeKwh ||
    !result.hourlyGridImportKwh ||
    !result.hourlyGridExportKwh
  ) {
    return undefined;
  }
  return {
    soc: result.socHourly,
    batteryChargeKwh: result.hourlyChargeKwh,
    batteryDischargeKwh: result.hourlyDischargeKwh,
    gridImportKwh: result.hourlyGridImportKwh,
    gridExportKwh: result.hourlyGridExportKwh,
    ...(result.hourlyPvToReserveKwh
      ? { pvToReserveKwh: result.hourlyPvToReserveKwh }
      : {}),
    ...(result.hourlyGridToReserveKwh
      ? { gridToReserveKwh: result.hourlyGridToReserveKwh }
      : {}),
  };
}

function averageBySize(
  years: PhysicalKernelYearResult[],
  batterySizes: number[],
  pick: (b: PhysicalKernelBatteryYearResult) => number | undefined
): Record<number, number> {
  const out: Record<number, number> = {};
  for (const size of batterySizes) {
    let sum = 0;
    let count = 0;
    for (const y of years) {
      const b = y.batteries.find((row) => row.usableCapacityKwh === size);
      const v = b ? pick(b) : undefined;
      if (typeof v === "number" && Number.isFinite(v)) {
        sum += v;
        count += 1;
      }
    }
    out[size] = count > 0 ? sum / count : 0;
  }
  return out;
}

export function findKernelYear(
  result: PhysicalKernelResult,
  year: number
): PhysicalKernelYearResult | undefined {
  return result.years.find((y) => y.year === year);
}

export function findKernelYearBattery(
  yearResult: PhysicalKernelYearResult,
  usableCapacityKwh: number
): PhysicalKernelBatteryYearResult | undefined {
  return yearResult.batteries.find(
    (b) => b.usableCapacityKwh === usableCapacityKwh
  );
}

/**
 * Multi-year physical kernel: one independent `calculateBatterySimulation`
 * per (weather year, battery size). Averages are the arithmetic mean of
 * yearly physical results (same as Phase 2). SpeicherGrenze is **not**
 * computed here — it is derived later from the mean Eigenverbrauch curve.
 */
export function runPhysicalKernel(
  params: RunPhysicalKernelParams
): PhysicalKernelResult {
  const years = (params.years ?? DEFAULT_MULTI_YEAR_YEARS).slice();
  const batterySizes = (
    params.batterySizes ?? DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH
  ).slice();
  const spec = params.batterySpec ?? DEFAULT_BATTERY_SPEC;
  const timeStepHours = params.timeStepHours ?? DEFAULT_TIME_STEP_HOURS;
  const stepsPerYear = expectedStepsPerYearForTimeStepHours(timeStepHours);
  const timeStepMinutes = timeStepHours * 60;
  const includeHourly = params.includeHourly === true;
  const hourlySizeSet = new Set(
    (params.hourlyBatterySizes ?? (includeHourly ? batterySizes : [])).slice()
  );
  const hourlyBatterySizes = includeHourly
    ? batterySizes.filter((s) => hourlySizeSet.has(s))
    : [];

  const applyStorageFirstEv = params.applyStorageFirstEv;
  if (applyStorageFirstEv && params.getEvGridOnlyForYear) {
    throw new Error(
      "PV-Überschussladen cannot combine storage-first dispatch with evGridOnly"
    );
  }
  const getEvFirstWithoutStorageForYear = params.getEvFirstWithoutStorageForYear;
  if (getEvFirstWithoutStorageForYear && !params.getEvGridOnlyForYear) {
    throw new Error(
      "getEvFirstWithoutStorageForYear needs getEvGridOnlyForYear (EV-first PV-surplus)"
    );
  }

  if (years.length === 0) {
    throw new Error("years must contain at least one year");
  }
  if (batterySizes.length === 0) {
    throw new Error("batterySizes must contain at least one size");
  }
  if (batterySizes.some((s) => !Number.isFinite(s) || s <= 0)) {
    throw new Error("batterySizes must contain only positive finite numbers");
  }

  const yearResults: PhysicalKernelYearResult[] = [];
  const yearly: Record<number, Record<number, number>> = {};
  const yearlySelfConsumptionWithoutStorage: Record<number, number> = {};
  const yearlyPvYieldKwh: Record<number, number> = {};
  const yearlyLoadKwh: Record<number, number> = {};
  const yearlyLoadWithoutStorageKwh: Record<number, number> = {};

  for (const year of years) {
    const pvProfile = params.getPvForYear(year);
    const loadKwhYear = params.getLoadForYear(year);
    if (pvProfile.length !== loadKwhYear.length) {
      throw new Error(
        `pv/load length mismatch for year ${year}: pv=${pvProfile.length}, load=${loadKwhYear.length}`
      );
    }
    assertYearSeries(pvProfile, `pv year ${year}`, stepsPerYear);
    assertYearSeries(loadKwhYear, `load year ${year}`, stepsPerYear);

    const loadSum = sumFinite(loadKwhYear);
    const pvSum = sumFinite(pvProfile);
    // Read once per weather year: the same grid-only slice applies to the
    // 0 kWh baseline and to every battery size.
    const evGridOnlyKwh = params.getEvGridOnlyForYear?.(year);
    // EV-first PV-surplus: the grid-only EV top-up stays on the grid in the
    // baseline too, exactly as in the battery runs (battery.ts). Without it
    // the baseline used to serve that slice from PV. The 0 kWh case uses its
    // own EV plan (no battery standby reservation) when supplied.
    const withoutStorageYear = getEvFirstWithoutStorageForYear?.(year);
    let loadWithoutStorageKwh: number | undefined;
    if (withoutStorageYear) {
      assertYearSeries(
        withoutStorageYear.loadKwh,
        `load without storage year ${year}`,
        stepsPerYear
      );
      loadWithoutStorageKwh = sumFinite(withoutStorageYear.loadKwh);
      yearlyLoadWithoutStorageKwh[year] = loadWithoutStorageKwh;
    }
    let ev0 = withoutStorageYear
      ? selfConsumptionExcludingGridOnly(
          withoutStorageYear.loadKwh,
          pvProfile,
          withoutStorageYear.evGridOnlyKwh,
          stepsPerYear
        )
      : evGridOnlyKwh
        ? selfConsumptionExcludingGridOnly(
            loadKwhYear,
            pvProfile,
            evGridOnlyKwh,
            stepsPerYear
          )
        : calculateEigenverbrauch(loadKwhYear, pvProfile);
    let evHomeWithoutStorageKwh: number | undefined;
    let evSurplusWithoutStorageKwh: number | undefined;
    let evGridWithoutStorageKwh: number | undefined;
    if (applyStorageFirstEv) {
      const withoutStorage = applyStorageFirstEv({
        year,
        usableCapacityKwh: null,
        residualKwh: residualWithoutStorage(pvProfile, loadKwhYear),
      });
      assertAllocationSeries(
        withoutStorage.surplusKwh,
        stepsPerYear,
        "EV surplus without storage"
      );
      assertAllocationSeries(
        withoutStorage.gridKwh,
        stepsPerYear,
        "EV grid without storage"
      );
      const surplus = sumSeries(withoutStorage.surplusKwh);
      const grid = sumSeries(withoutStorage.gridKwh);
      const residualSum = sumSeries(
        residualWithoutStorage(pvProfile, loadKwhYear)
      );
      if (surplus > residualSum + 1e-6) {
        throw new Error("EV surplus exceeds PV left after inflexible load");
      }
      ev0 += surplus;
      evSurplusWithoutStorageKwh = surplus;
      evGridWithoutStorageKwh = grid;
      evHomeWithoutStorageKwh = surplus + grid;
    }

    yearlyLoadKwh[year] = loadSum;
    yearlyPvYieldKwh[year] = pvSum;
    yearlySelfConsumptionWithoutStorage[year] = ev0;

    const sizeMap: Record<number, number> = {};
    const batteries: PhysicalKernelBatteryYearResult[] = [];

    for (const size of batterySizes) {
      const collectHourlyForSize =
        includeHourly && hourlySizeSet.has(size);
      const result = calculateBatterySimulation(
        loadKwhYear,
        pvProfile,
        size,
        spec,
        params.backupReserveKwh ?? 0,
        {
          includeHourly: collectHourlyForSize,
          timeStepHours,
          includeGridExportSeries: applyStorageFirstEv != null,
          ...(evGridOnlyKwh ? { evGridOnlyKwh } : {}),
        }
      );
      let evAtSize:
        | { homeKwh: number; surplusKwh: number; gridKwh: number }
        | undefined;
      if (applyStorageFirstEv) {
        const series = result.gridExportSeriesKwh;
        if (!series) {
          throw new Error("battery simulation did not return the export series");
        }
        evAtSize = applyStorageFirstToBattery(
          result,
          applyStorageFirstEv({
            year,
            usableCapacityKwh: size,
            residualKwh: series,
          }),
          stepsPerYear
        );
        result.gridExportSeriesKwh = undefined;
      }
      if (result.batteryModelVersion !== BATTERY_MODEL_VERSION) {
        throw new Error(
          `Battery model version mismatch: expected ${BATTERY_MODEL_VERSION}, got ${result.batteryModelVersion}`
        );
      }
      sizeMap[size] = result.selfConsumptionWithStorage;
      const batteryRow = toBatteryYearResult(
        size,
        result,
        evAtSize ? loadSum + evAtSize.homeKwh : loadSum,
        pvSum,
        collectHourlyForSize ? pickHourly(result) : undefined
      );
      if (evAtSize) {
        batteryRow.evHomeKwh = evAtSize.homeKwh;
        batteryRow.evSurplusKwh = evAtSize.surplusKwh;
        batteryRow.evGridKwh = evAtSize.gridKwh;
      }
      batteries.push(batteryRow);
    }

    yearly[year] = sizeMap;

    const yearRow: PhysicalKernelYearResult = {
      year,
      pvYieldKwh: pvSum,
      loadKwh: loadSum,
      selfConsumptionWithoutStorageKwh: ev0,
      ...(loadWithoutStorageKwh != null ? { loadWithoutStorageKwh } : {}),
      batteries,
      ...(evHomeWithoutStorageKwh != null
        ? {
            evHomeWithoutStorageKwh,
            evSurplusWithoutStorageKwh,
            evGridWithoutStorageKwh,
          }
        : {}),
    };
    if (includeHourly) {
      yearRow.hourlyPvKwh = pvProfile;
      yearRow.hourlyLoadKwh = loadKwhYear;
    }
    yearResults.push(yearRow);
  }

  const average = averageBySize(
    yearResults,
    batterySizes,
    (b) => b.selfConsumptionWithStorageKwh
  );
  const averageBatteryChargedKwh = averageBySize(
    yearResults,
    batterySizes,
    (b) => b.batteryChargedKwh
  );
  const averageBatteryDischargedKwh = averageBySize(
    yearResults,
    batterySizes,
    (b) => b.batteryDischargedKwh
  );

  const kernel: PhysicalKernelResult = {
    meta: {
      modelVersion: BATTERY_MODEL_VERSION,
      kernelSchemaVersion: PHYSICAL_KERNEL_SCHEMA_VERSION,
      weatherDatabase: params.weatherDatabase ?? DEFAULT_WEATHER_DATABASE,
      weatherPeriod: {
        startYear: Math.min(...years),
        endYear: Math.max(...years),
      },
      createdAt: params.createdAt ?? new Date().toISOString(),
      includeHourly,
      hourlyBatterySizes,
      timeStepHours,
      timeStepMinutes,
      stepsPerYear,
    },
    batterySizes,
    yearly,
    years: yearResults,
    average,
    averageBatteryChargedKwh,
    averageBatteryDischargedKwh,
    averageDirectPvToHouseholdKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.directPvToHouseholdKwh
    ),
    averageDirectPvToAuxiliaryKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.directPvToAuxiliaryKwh
    ),
    averageBatteryToHouseholdKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.batteryToHouseholdKwh
    ),
    averageBatteryToAuxiliaryKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.batteryToAuxiliaryKwh
    ),
    averageGridToHouseholdKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.gridToHouseholdKwh
    ),
    averageGridToAuxiliaryKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.gridToAuxiliaryKwh
    ),
    averageGridExportKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.gridExportKwh
    ),
    averageAuxiliaryConsumptionKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.auxiliaryConsumptionKwh
    ),
    averageChargeLossKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.chargeLossKwh
    ),
    averageDischargeLossKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.dischargeLossKwh
    ),
    averageChargeLossPvToBatteryKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.chargeLossPvToBatteryKwh
    ),
    averageChargeLossChemicalKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.chargeLossChemicalKwh
    ),
    averageDischargeLossChemicalKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.dischargeLossChemicalKwh
    ),
    averageDischargeLossBatteryToAcKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.dischargeLossBatteryToAcKwh
    ),
    averageSocStartKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.socStartKwh
    ),
    averageSocEndKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.socEndKwh
    ),
    averageSocEndPct: averageBySize(yearResults, batterySizes, (b) => b.socEndPct),
    averageEnergyBalanceErrorKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.energyBalanceErrorKwh
    ),
    averageSelfDischargeLossKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.selfDischargeLossKwh
    ),
    averageGridToReserveKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.gridToReserveKwh
    ),
    averagePvToReserveKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.pvToReserveKwh
    ),
    averageReserveRestoredStoredKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.reserveRestoredStoredKwh
    ),
    averageReserveChargeLossKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.reserveChargeLossKwh
    ),
    averageReserveDeficitEndKwh: averageBySize(
      yearResults,
      batterySizes,
      (b) => b.reserveDeficitEndKwh
    ),
    averageSelfConsumptionWithoutStorageKwh: averageFiniteYears(
      years,
      yearlySelfConsumptionWithoutStorage
    ),
    averagePvYieldKwhAnnual: averageFiniteYears(years, yearlyPvYieldKwh),
    averageLoadKwhAnnual: averageFiniteYears(years, yearlyLoadKwh),
    ...(getEvFirstWithoutStorageForYear
      ? {
          averageLoadWithoutStorageKwhAnnual: averageFiniteYears(
            years,
            yearlyLoadWithoutStorageKwh
          ),
        }
      : {}),
    ...(applyStorageFirstEv
      ? {
          storageFirstEv: {
            averageHomeWithoutStorageKwh: averageFiniteYears(
              years,
              Object.fromEntries(
                yearResults.map((year) => [
                  year.year,
                  year.evHomeWithoutStorageKwh ?? 0,
                ])
              )
            ),
            averageSurplusWithoutStorageKwh: averageFiniteYears(
              years,
              Object.fromEntries(
                yearResults.map((year) => [
                  year.year,
                  year.evSurplusWithoutStorageKwh ?? 0,
                ])
              )
            ),
            averageGridWithoutStorageKwh: averageFiniteYears(
              years,
              Object.fromEntries(
                yearResults.map((year) => [
                  year.year,
                  year.evGridWithoutStorageKwh ?? 0,
                ])
              )
            ),
            averageHomeKwh: averageBySize(
              yearResults,
              batterySizes,
              (battery) => battery.evHomeKwh
            ),
            averageSurplusKwh: averageBySize(
              yearResults,
              batterySizes,
              (battery) => battery.evSurplusKwh
            ),
            averageGridKwh: averageBySize(
              yearResults,
              batterySizes,
              (battery) => battery.evGridKwh
            ),
          },
        }
      : {}),
    batteryModelVersion: BATTERY_MODEL_VERSION,
    ...(params.getEvGridOnlyForYear
      ? {
          zeroStorageBaselineVersion: getEvFirstWithoutStorageForYear
            ? ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY
            : ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
        }
      : {}),
  };

  return kernel;
}
