/**
 * Meter-level ledger (grid import / export) per weather year, derived from
 * the pv-core kernel result only. Independent of any stored snapshot format.
 *
 * Spec: docs/internal/speicherwert-model.md §6–§7.
 *
 * Baseline (0 kWh): `Imp_0 = load + evHome_0 − SC0`, `Exp_0 = pv − SC0`,
 * where SC0 is the kernel's `selfConsumptionWithoutStorageKwh`:
 * - no EV / Standardladen: Σ min(pv, load)
 * - EV-first PV-surplus: Σ min(pv, load0 − evGridOnly0) (zero-storage-baseline/v3);
 *   `load0` is the load with the EV planned without a battery system and
 *   replaces `load` in `Imp_0`
 * - storage-first PV-surplus: Σ min(pv, load) + EV surplus without storage;
 *   `evHome_0` is the EV home charging without storage (surplus + grid).
 *
 * Battery rows: import = gridToHousehold + gridToAuxiliary + gridToReserve,
 * export = gridExport, exactly as simulated. Conversion losses,
 * self-discharge, standby, ΔSoC and storage-first EV charging are already
 * inside them. `gridToReserve` (battery model ≥ 1.3.0) is electricity bought
 * only to restore the protected backup reserve: a meter import that is not
 * household, auxiliary or EV consumption. PV used for the reserve is not
 * exported, so it shows up as lost export. The charge-path losses of both
 * are inside `batteryLossesKwh`; the restored energy is inside ΔSoC.
 */
import type {
  PhysicalKernelBatteryYearResult,
  PhysicalKernelYearResult,
} from "@pv-core/calculations";

/**
 * Largest accepted |meter balance error| per weather year (kWh). Float
 * accumulation over 35 040 steps stays far below this; a larger error is a
 * ledger defect and fails explicitly.
 */
export const METER_BALANCE_TOLERANCE_KWH = 1e-6;

export class MeterLedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MeterLedgerError";
  }
}

export type BaselineMeterYear = {
  weatherYear: number;
  pvKwh: number;
  /**
   * Load of the 0 kWh case: household + heat pump (+ EV unless storage-first).
   * EV-first: with the EV plan without a battery system, so it may differ from
   * `loadKwh` of the battery rows.
   */
  loadKwh: number;
  /** Storage-first EV home charging without storage; 0 otherwise. */
  evHomeKwh: number;
  selfConsumptionKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
};

export type BatteryMeterYear = {
  weatherYear: number;
  /** Simulated (effective) usable capacity. */
  usableCapacityKwh: number;
  pvKwh: number;
  loadKwh: number;
  /** Storage-first EV home charging at this capacity; 0 otherwise. */
  evHomeKwh: number;
  auxiliaryKwh: number;
  /** Charge + discharge conversion losses + self-discharge. */
  batteryLossesKwh: number;
  /** socEnd − socStart (kWh). */
  socDeltaKwh: number;
  batteryDischargedKwh: number;
  gridToHouseholdKwh: number;
  gridToAuxiliaryKwh: number;
  /** Purchased electricity that only restores the protected backup reserve. */
  gridToReserveKwh: number;
  /** gridToHousehold + gridToAuxiliary + gridToReserve */
  gridImportKwh: number;
  gridExportKwh: number;
  /**
   * pv + import − (load + evHome + auxiliary + losses + ΔSoC + export).
   * |value| ≤ METER_BALANCE_TOLERANCE_KWH, otherwise the ledger throws.
   */
  meterBalanceErrorKwh: number;
};

function assertFinite(value: number | undefined, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new MeterLedgerError(`${label} is not a finite number`);
  }
  return value;
}

export function baselineMeterYear(year: PhysicalKernelYearResult): BaselineMeterYear {
  const pvKwh = assertFinite(year.pvYieldKwh, `pv ${year.year}`);
  const loadKwh = assertFinite(
    year.loadWithoutStorageKwh ?? year.loadKwh,
    `load ${year.year}`,
  );
  const selfConsumptionKwh = assertFinite(
    year.selfConsumptionWithoutStorageKwh,
    `baseline self-consumption ${year.year}`,
  );
  const evHomeKwh =
    year.evHomeWithoutStorageKwh == null
      ? 0
      : assertFinite(year.evHomeWithoutStorageKwh, `EV home without storage ${year.year}`);
  const gridImportKwh = loadKwh + evHomeKwh - selfConsumptionKwh;
  const gridExportKwh = pvKwh - selfConsumptionKwh;
  const tolerance = METER_BALANCE_TOLERANCE_KWH;
  if (gridImportKwh < -tolerance || gridExportKwh < -tolerance) {
    throw new MeterLedgerError(
      `Baseline meter flows negative in ${year.year}: import ${gridImportKwh}, export ${gridExportKwh}`,
    );
  }
  return {
    weatherYear: year.year,
    pvKwh,
    loadKwh,
    evHomeKwh,
    selfConsumptionKwh,
    gridImportKwh,
    gridExportKwh,
  };
}

export function batteryMeterYear(
  year: PhysicalKernelYearResult,
  battery: PhysicalKernelBatteryYearResult,
): BatteryMeterYear {
  const label = `${year.year} / ${battery.usableCapacityKwh} kWh`;
  const pvKwh = assertFinite(year.pvYieldKwh, `pv ${label}`);
  const loadKwh = assertFinite(year.loadKwh, `load ${label}`);
  const evHomeKwh =
    battery.evHomeKwh == null ? 0 : assertFinite(battery.evHomeKwh, `EV home ${label}`);
  const auxiliaryKwh = assertFinite(battery.auxiliaryConsumptionKwh, `auxiliary ${label}`);
  const batteryLossesKwh = assertFinite(battery.batteryLossesKwh, `losses ${label}`);
  const socDeltaKwh =
    assertFinite(battery.socEndKwh, `socEnd ${label}`) -
    assertFinite(battery.socStartKwh, `socStart ${label}`);
  const gridToHouseholdKwh = assertFinite(battery.gridToHouseholdKwh, `grid→household ${label}`);
  const gridToAuxiliaryKwh = assertFinite(battery.gridToAuxiliaryKwh, `grid→auxiliary ${label}`);
  const gridToReserveKwh = assertFinite(battery.gridToReserveKwh, `grid→reserve ${label}`);
  const gridImportKwh = gridToHouseholdKwh + gridToAuxiliaryKwh + gridToReserveKwh;
  const gridExportKwh = assertFinite(battery.gridExportKwh, `export ${label}`);
  const meterBalanceErrorKwh =
    pvKwh +
    gridImportKwh -
    (loadKwh + evHomeKwh + auxiliaryKwh + batteryLossesKwh + socDeltaKwh + gridExportKwh);
  if (!(Math.abs(meterBalanceErrorKwh) <= METER_BALANCE_TOLERANCE_KWH)) {
    throw new MeterLedgerError(
      `Meter balance error ${meterBalanceErrorKwh} kWh exceeds tolerance (${label})`,
    );
  }
  return {
    weatherYear: year.year,
    usableCapacityKwh: battery.usableCapacityKwh,
    pvKwh,
    loadKwh,
    evHomeKwh,
    auxiliaryKwh,
    batteryLossesKwh,
    socDeltaKwh,
    batteryDischargedKwh: assertFinite(battery.batteryDischargedKwh, `discharged ${label}`),
    gridToHouseholdKwh,
    gridToAuxiliaryKwh,
    gridToReserveKwh,
    gridImportKwh,
    gridExportKwh,
    meterBalanceErrorKwh,
  };
}

/**
 * Equally weighted mean over weather years, summed in the given order then
 * divided by the count (same arithmetic as the kernel's `averageBySize`).
 */
export function meanOver<T>(rows: readonly T[], pick: (row: T) => number): number {
  if (rows.length === 0) {
    throw new MeterLedgerError("Mean over an empty weather-year set");
  }
  let sum = 0;
  for (const row of rows) sum += pick(row);
  return sum / rows.length;
}
