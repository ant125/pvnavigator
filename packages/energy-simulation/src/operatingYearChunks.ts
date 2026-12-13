/**
 * Chunked operating-year simulation (B7): split the operating years into
 * windows, simulate each window in its own request on an identically
 * prepared scenario, then merge. Every battery-year simulation is
 * independent and the baseline does not depend on the operating year, so
 * the merged result equals the single run exactly. The merge verifies that
 * instead of assuming it: any difference in parameters or in the baseline
 * (bit for bit) throws.
 */
import {
  DEFAULT_OPERATING_YEARS,
  OperatingYearSimulationError,
  type OperatingYearSimulationResult,
} from "./operatingYears";

/** Split operating years into consecutive windows of at most `size` years. */
export function operatingYearWindows(
  size: number,
  operatingYears: readonly number[] = DEFAULT_OPERATING_YEARS,
): number[][] {
  if (!Number.isInteger(size) || size < 1) {
    throw new OperatingYearSimulationError("window size must be an integer ≥ 1");
  }
  const windows: number[][] = [];
  for (let i = 0; i < operatingYears.length; i += size) {
    windows.push(operatingYears.slice(i, i + size));
  }
  return windows;
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}

export function mergeOperatingYearResults(
  parts: readonly OperatingYearSimulationResult[],
): OperatingYearSimulationResult {
  if (parts.length === 0) {
    throw new OperatingYearSimulationError("No chunks to merge");
  }
  const first = parts[0];
  const seenYears = new Set<number>();
  for (const part of parts) {
    if (
      part.capacityCurveId !== first.capacityCurveId ||
      part.capacitySampling !== first.capacitySampling ||
      part.batteryModelVersion !== first.batteryModelVersion ||
      part.zeroStorageBaselineVersion !== first.zeroStorageBaselineVersion ||
      !Object.is(part.backupReserveKwh, first.backupReserveKwh) ||
      !sameNumbers(part.nominalCapacitiesKwh, first.nominalCapacitiesKwh) ||
      !sameNumbers(part.weatherYears, first.weatherYears)
    ) {
      throw new OperatingYearSimulationError("Chunks differ in simulation parameters");
    }
    const a = part.baseline.weatherYears;
    const b = first.baseline.weatherYears;
    const baselineEqual =
      a.length === b.length &&
      a.every(
        (row, i) =>
          row.weatherYear === b[i].weatherYear &&
          Object.is(row.pvKwh, b[i].pvKwh) &&
          Object.is(row.loadKwh, b[i].loadKwh) &&
          Object.is(row.evHomeKwh, b[i].evHomeKwh) &&
          Object.is(row.selfConsumptionKwh, b[i].selfConsumptionKwh) &&
          Object.is(row.gridImportKwh, b[i].gridImportKwh) &&
          Object.is(row.gridExportKwh, b[i].gridExportKwh),
      );
    if (!baselineEqual) {
      throw new OperatingYearSimulationError("Chunks differ in the 0 kWh baseline");
    }
    for (const year of part.operatingYears) {
      if (seenYears.has(year)) {
        throw new OperatingYearSimulationError(`Operating year ${year} appears in two chunks`);
      }
      seenYears.add(year);
    }
  }
  const ordered = [...parts].sort((x, y) => x.operatingYears[0] - y.operatingYears[0]);
  const operatingYears = ordered.flatMap((p) => p.operatingYears);
  for (let i = 1; i < operatingYears.length; i++) {
    if (operatingYears[i] <= operatingYears[i - 1]) {
      throw new OperatingYearSimulationError("Chunks overlap or are not in ascending order");
    }
  }
  // Same key order as simulateOperatingYears.
  return {
    capacityCurveId: first.capacityCurveId,
    capacitySampling: first.capacitySampling,
    batteryModelVersion: first.batteryModelVersion,
    ...(first.zeroStorageBaselineVersion
      ? { zeroStorageBaselineVersion: first.zeroStorageBaselineVersion }
      : {}),
    backupReserveKwh: first.backupReserveKwh,
    nominalCapacitiesKwh: first.nominalCapacitiesKwh.slice(),
    operatingYears,
    weatherYears: first.weatherYears.slice(),
    baseline: first.baseline,
    results: ordered.flatMap((p) => p.results),
  };
}
