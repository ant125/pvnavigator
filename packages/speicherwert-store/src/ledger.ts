/**
 * Persisted form of the B6 operating-year ledger.
 *
 * One header document (simulation parameters + 0 kWh baseline) and one
 * document per operating year (all nominal capacities × weather years).
 * `assembleLedger` rebuilds exactly the `OperatingYearSimulationResult` of
 * `simulateOperatingYears` / `mergeOperatingYearResults` (same key order).
 *
 * `validateLedger` re-checks a stored ledger without physics: coverage of
 * operating years 1–15, parameters against the job input, per-row meter
 * balance, the avoided-import / lost-export arithmetic against the baseline,
 * capacity curve, power class, reserve flag and all means (bit-exact, same
 * arithmetic as the simulator). Any deviation throws.
 *
 * Reserve maintenance: ledgers of battery model ≥ 1.3.0 must carry
 * `gridToReserveKwh` per row and in the means, and it is part of the import
 * (`import = household + auxiliary + reserve`). Ledgers of earlier models
 * have no such flow; they are validated as before and must not carry it.
 */
import {
  DEFAULT_BATTERY_SPEC,
  modelVersionHasReserveMaintenance,
  resolveHybridBatteryPowerLimitKw,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "@pv-core/calculations";
import {
  METER_BALANCE_TOLERANCE_KWH,
  meanOver,
  USABLE_CAPACITY_CONSTANT_100_VERIFICATION,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  type BaselineMeterYear,
  type CapacityCurve,
  type OperatingYearCapacityResult,
  type OperatingYearSimulationResult,
} from "@energy-simulation/core";
import { sha256Hex } from "./payloadCodec";

export const LEDGER_HEADER_FORMAT = "speicherwert-ledger-header/v1" as const;
export const LEDGER_YEAR_FORMAT = "speicherwert-ledger-year/v1" as const;
export const LEDGER_MANIFEST_FORMAT = "speicherwert-ledger-manifest/v1" as const;
export const LEDGER_VALIDATOR_ID = "speicherwert-ledger-validation/v1" as const;

export class SpeicherwertLedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpeicherwertLedgerError";
  }
}

/** Capacity curves a job may reference (by registry id). */
export const KNOWN_CAPACITY_CURVES: Readonly<Record<string, CapacityCurve>> = {
  [USABLE_CAPACITY_LINEAR_100_80_70_V1.id]: USABLE_CAPACITY_LINEAR_100_80_70_V1,
  [USABLE_CAPACITY_CONSTANT_100_VERIFICATION.id]: USABLE_CAPACITY_CONSTANT_100_VERIFICATION,
};

export function capacityCurveById(id: string): CapacityCurve {
  const curve = KNOWN_CAPACITY_CURVES[id];
  if (!curve) throw new SpeicherwertLedgerError(`Unknown capacity curve ${id}`);
  return curve;
}

export type LedgerHeaderDocument = {
  formatVersion: typeof LEDGER_HEADER_FORMAT;
  capacityCurveId: string;
  capacitySampling: OperatingYearSimulationResult["capacitySampling"];
  batteryModelVersion: OperatingYearSimulationResult["batteryModelVersion"];
  zeroStorageBaselineVersion?: OperatingYearSimulationResult["zeroStorageBaselineVersion"];
  backupReserveKwh: number;
  nominalCapacitiesKwh: number[];
  weatherYears: number[];
  baseline: OperatingYearSimulationResult["baseline"];
};

export type LedgerYearDocument = {
  formatVersion: typeof LEDGER_YEAR_FORMAT;
  operatingYear: number;
  results: OperatingYearCapacityResult[];
};

export function ledgerHeaderOf(result: OperatingYearSimulationResult): LedgerHeaderDocument {
  return {
    formatVersion: LEDGER_HEADER_FORMAT,
    capacityCurveId: result.capacityCurveId,
    capacitySampling: result.capacitySampling,
    batteryModelVersion: result.batteryModelVersion,
    ...(result.zeroStorageBaselineVersion
      ? { zeroStorageBaselineVersion: result.zeroStorageBaselineVersion }
      : {}),
    backupReserveKwh: result.backupReserveKwh,
    nominalCapacitiesKwh: result.nominalCapacitiesKwh.slice(),
    weatherYears: result.weatherYears.slice(),
    baseline: result.baseline,
  };
}

export function ledgerYearsOf(result: OperatingYearSimulationResult): LedgerYearDocument[] {
  return result.operatingYears.map((operatingYear) => ({
    formatVersion: LEDGER_YEAR_FORMAT,
    operatingYear,
    results: result.results.filter((r) => r.operatingYear === operatingYear),
  }));
}

export function assembleLedger(
  header: LedgerHeaderDocument,
  years: readonly LedgerYearDocument[],
): OperatingYearSimulationResult {
  if (header.formatVersion !== LEDGER_HEADER_FORMAT) {
    throw new SpeicherwertLedgerError(`Unknown header format ${String(header.formatVersion)}`);
  }
  const ordered = [...years].sort((a, b) => a.operatingYear - b.operatingYear);
  for (const doc of ordered) {
    if (doc.formatVersion !== LEDGER_YEAR_FORMAT) {
      throw new SpeicherwertLedgerError(`Unknown year format ${String(doc.formatVersion)}`);
    }
  }
  return {
    capacityCurveId: header.capacityCurveId,
    capacitySampling: header.capacitySampling,
    batteryModelVersion: header.batteryModelVersion,
    ...(header.zeroStorageBaselineVersion
      ? { zeroStorageBaselineVersion: header.zeroStorageBaselineVersion }
      : {}),
    backupReserveKwh: header.backupReserveKwh,
    nominalCapacitiesKwh: header.nominalCapacitiesKwh.slice(),
    operatingYears: ordered.map((d) => d.operatingYear),
    weatherYears: header.weatherYears.slice(),
    baseline: header.baseline,
    results: ordered.flatMap((d) => d.results),
  };
}

/** Same digest as private.speicherwert_ledger_manifest_sha (SQL). */
export function ledgerManifestSha256(
  headerContentSha256: string,
  years: ReadonlyArray<{ operatingYear: number; contentSha256: string }>,
): string {
  const lines = [...years]
    .sort((a, b) => a.operatingYear - b.operatingYear)
    .map((y) => `year:${y.operatingYear}:${y.contentSha256}`);
  return sha256Hex(
    `${LEDGER_MANIFEST_FORMAT}\nheader:${headerContentSha256}\n${lines.join("\n")}`,
  );
}

export type LedgerExpectation = {
  operatingYears: readonly number[];
  weatherYears: readonly number[];
  nominalCapacitiesKwh: readonly number[];
  capacityCurveId: string;
  capacitySampling: string;
  batteryModelVersion: string;
  backupReserveKwh: number;
  /** EV-first PV-surplus source: the ledger must carry the baseline rule of its job. */
  evFirst: boolean;
  zeroStorageBaselineVersion: string;
  /**
   * EV-first with baseline v3: largest load difference the EV energy balance
   * allows between the 0 kWh case and the battery rows
   * (`evFirstLoadDifferenceLimitKwh`). Null for every other ledger.
   */
  evFirstLoadDifferenceLimitKwh: number | null;
};

export type LedgerValidationReport = {
  validator: typeof LEDGER_VALIDATOR_ID;
  status: "passed";
  operatingYears: number;
  capacities: number;
  weatherYears: number;
  rowsChecked: number;
  maxAbsMeterBalanceErrorKwh: number;
  meterBalanceToleranceKwh: number;
};

function fail(message: string): never {
  throw new SpeicherwertLedgerError(message);
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}

function finite(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label} is not finite`);
  return value;
}

function checkBaseline(rows: readonly BaselineMeterYear[], weatherYears: readonly number[]): void {
  if (rows.length !== weatherYears.length) fail("Baseline weather-year count differs");
  rows.forEach((row, w) => {
    if (row.weatherYear !== weatherYears[w]) fail(`Baseline weather-year order at ${w}`);
    const pv = finite(row.pvKwh, "baseline pv");
    const load = finite(row.loadKwh, "baseline load");
    const ev = finite(row.evHomeKwh, "baseline EV");
    const sc = finite(row.selfConsumptionKwh, "baseline self-consumption");
    if (!Object.is(row.gridImportKwh, load + ev - sc)) fail(`Baseline import ${row.weatherYear}`);
    if (!Object.is(row.gridExportKwh, pv - sc)) fail(`Baseline export ${row.weatherYear}`);
    const tol = METER_BALANCE_TOLERANCE_KWH;
    if (row.gridImportKwh < -tol || row.gridExportKwh < -tol) fail(`Baseline negative ${row.weatherYear}`);
  });
}

export function validateLedger(
  ledger: OperatingYearSimulationResult,
  expected: LedgerExpectation,
): LedgerValidationReport {
  const curve = capacityCurveById(expected.capacityCurveId);
  if (ledger.capacityCurveId !== curve.id || ledger.capacitySampling !== curve.sampling) {
    fail("Capacity curve differs from the job");
  }
  if (curve.sampling !== expected.capacitySampling) fail("Capacity sampling differs from the job");
  if (ledger.batteryModelVersion !== expected.batteryModelVersion) fail("Battery model differs");
  if (expected.evFirst) {
    if (ledger.zeroStorageBaselineVersion !== expected.zeroStorageBaselineVersion) {
      fail("EV-first ledger without the corrected zero-storage baseline");
    }
  } else if (ledger.zeroStorageBaselineVersion !== undefined) {
    fail("Zero-storage baseline marker on a non-EV-first ledger");
  }
  if (!Object.is(ledger.backupReserveKwh, expected.backupReserveKwh)) fail("Backup reserve differs");
  if (!sameNumbers(ledger.nominalCapacitiesKwh, expected.nominalCapacitiesKwh)) fail("Capacities differ");
  if (!sameNumbers(ledger.weatherYears, expected.weatherYears)) fail("Weather years differ");
  if (!sameNumbers(ledger.operatingYears, expected.operatingYears)) {
    fail(`Operating years ${ledger.operatingYears.join(",")} ≠ ${expected.operatingYears.join(",")}`);
  }

  const baseline = ledger.baseline.weatherYears;
  checkBaseline(baseline, expected.weatherYears);
  if (!Object.is(ledger.baseline.mean.gridImportKwh, meanOver(baseline, (r) => r.gridImportKwh))
    || !Object.is(ledger.baseline.mean.gridExportKwh, meanOver(baseline, (r) => r.gridExportKwh))) {
    fail("Baseline mean differs");
  }

  // Baseline v3 (EV-first) has its own EV plan, so its load may differ from the
  // battery rows, but only within the EV energy balance. Those rows still
  // share one load per weather year. Every other
  // ledger, including stored EV-first ledgers with v2, has the baseline load.
  const ownBaselineLoad =
    ledger.zeroStorageBaselineVersion === ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY;
  const batteryLoadKwh = baseline.map((base, w) =>
    ownBaselineLoad ? ledger.results[0]?.weatherYears[w]?.loadKwh : base.loadKwh,
  );
  if (ownBaselineLoad) {
    const limit = expected.evFirstLoadDifferenceLimitKwh;
    if (limit === null || !Number.isFinite(limit)) fail("EV-first ledger without its load balance limit");
    baseline.forEach((base, w) => {
      const year = base.weatherYear;
      if (!(base.loadKwh > 0)) fail(`Baseline load must be above 0 kWh (${year})`);
      if (base.pvKwh < 0 || base.selfConsumptionKwh < 0) fail(`Baseline negative energy (${year})`);
      // EV-first loads contain the car; separate EV energy would count it twice.
      if (base.evHomeKwh !== 0) fail(`Separate EV energy on an EV-first baseline (${year})`);
      // Same household, heat pump and trips: only home charging may differ.
      const difference = Math.abs(base.loadKwh - finite(batteryLoadKwh[w], `battery load ${year}`));
      if (difference > limit) {
        fail(`Baseline and battery load differ by ${difference} kWh, EV balance allows ${limit} kWh (${year})`);
      }
    });
  }

  const caps = expected.nominalCapacitiesKwh;
  if (ledger.results.length !== expected.operatingYears.length * caps.length) {
    fail(`Ledger has ${ledger.results.length} rows, expected ${expected.operatingYears.length * caps.length}`);
  }
  const maxSoc = DEFAULT_BATTERY_SPEC.depthOfDischarge;
  const reserveMaintained = modelVersionHasReserveMaintenance(ledger.batteryModelVersion);
  let maxAbs = 0;
  let rowsChecked = 0;
  ledger.results.forEach((result, index) => {
    const t = expected.operatingYears[Math.floor(index / caps.length)];
    const nominal = caps[index % caps.length];
    const label = `${nominal} kWh / year ${t}`;
    if (result.operatingYear !== t || !Object.is(result.nominalCapacityKwh, nominal)) {
      fail(`Ledger order at ${label}`);
    }
    const soh = curve.stateOfHealth(t);
    if (!Object.is(result.stateOfHealth, soh)) fail(`SoH ${label}`);
    if (!Object.is(result.effectiveCapacityKwh, nominal * soh)) fail(`Effective capacity ${label}`);
    if (!Object.is(result.powerLimitKw, resolveHybridBatteryPowerLimitKw(nominal))) {
      fail(`Power limit ${label}`);
    }
    if (result.reserveCoversCapacity !== (expected.backupReserveKwh / result.effectiveCapacityKwh >= maxSoc)) {
      fail(`Reserve flag ${label}`);
    }
    const rows = result.weatherYears;
    if (rows.length !== baseline.length) fail(`Weather-year rows ${label}`);
    rows.forEach((row, w) => {
      const base = baseline[w];
      if (row.weatherYear !== base.weatherYear) fail(`Weather-year order ${label}`);
      if (!Object.is(row.usableCapacityKwh, result.effectiveCapacityKwh)) fail(`Row capacity ${label}`);
      finite(row.loadKwh, `load ${label} ${row.weatherYear}`);
      if (!Object.is(row.pvKwh, base.pvKwh) || !Object.is(row.loadKwh, batteryLoadKwh[w])) {
        fail(`PV or load differs from the baseline (${label}, ${row.weatherYear})`);
      }
      const values = [
        row.evHomeKwh, row.auxiliaryKwh, row.batteryLossesKwh, row.socDeltaKwh,
        row.batteryDischargedKwh, row.gridToHouseholdKwh, row.gridToAuxiliaryKwh,
        row.gridImportKwh, row.gridExportKwh,
      ];
      values.forEach((v) => finite(v, `row ${label} ${row.weatherYear}`));
      let expectedImport = row.gridToHouseholdKwh + row.gridToAuxiliaryKwh;
      if (reserveMaintained) {
        const reserveImport = finite(row.gridToReserveKwh, `reserve import ${label} ${row.weatherYear}`);
        if (reserveImport < 0) fail(`Negative reserve import ${label} ${row.weatherYear}`);
        expectedImport += reserveImport;
      } else if (row.gridToReserveKwh !== undefined) {
        fail(`Reserve import on a ledger of battery model ${ledger.batteryModelVersion}`);
      }
      if (!Object.is(row.gridImportKwh, expectedImport)) {
        fail(`Import split ${label} ${row.weatherYear}`);
      }
      const balance =
        row.pvKwh + row.gridImportKwh -
        (row.loadKwh + row.evHomeKwh + row.auxiliaryKwh + row.batteryLossesKwh +
          row.socDeltaKwh + row.gridExportKwh);
      if (!Object.is(balance, row.meterBalanceErrorKwh)) fail(`Stored balance error ${label} ${row.weatherYear}`);
      if (!(Math.abs(balance) <= METER_BALANCE_TOLERANCE_KWH)) {
        fail(`Meter balance ${balance} kWh (${label}, ${row.weatherYear})`);
      }
      maxAbs = Math.max(maxAbs, Math.abs(balance));
      if (!Object.is(row.avoidedImportKwh, base.gridImportKwh - row.gridImportKwh)) {
        fail(`Avoided import ${label} ${row.weatherYear}`);
      }
      if (!Object.is(row.lostExportKwh, base.gridExportKwh - row.gridExportKwh)) {
        fail(`Lost export ${label} ${row.weatherYear}`);
      }
      rowsChecked += 1;
    });
    const m = result.mean;
    if (reserveMaintained) {
      if (!Object.is(finite(m.gridToReserveKwh, `mean reserve import ${label}`),
        meanOver(rows, (r) => r.gridToReserveKwh))) {
        fail(`Mean gridToReserve ${label}`);
      }
    } else if (m.gridToReserveKwh !== undefined) {
      fail(`Mean reserve import on a ledger of battery model ${ledger.batteryModelVersion}`);
    }
    const checks: Array<[number, (r: (typeof rows)[number]) => number, string]> = [
      [m.gridToHouseholdKwh, (r) => r.gridToHouseholdKwh, "gridToHousehold"],
      [m.gridToAuxiliaryKwh, (r) => r.gridToAuxiliaryKwh, "gridToAuxiliary"],
      [m.gridImportKwh, (r) => r.gridImportKwh, "gridImport"],
      [m.gridExportKwh, (r) => r.gridExportKwh, "gridExport"],
      [m.avoidedImportKwh, (r) => r.avoidedImportKwh, "avoidedImport"],
      [m.lostExportKwh, (r) => r.lostExportKwh, "lostExport"],
    ];
    for (const [stored, pick, name] of checks) {
      if (!Object.is(stored, meanOver(rows, pick))) fail(`Mean ${name} ${label}`);
    }
  });

  return {
    validator: LEDGER_VALIDATOR_ID,
    status: "passed",
    operatingYears: expected.operatingYears.length,
    capacities: caps.length,
    weatherYears: expected.weatherYears.length,
    rowsChecked,
    maxAbsMeterBalanceErrorKwh: maxAbs,
    meterBalanceToleranceKwh: METER_BALANCE_TOLERANCE_KWH,
  };
}
