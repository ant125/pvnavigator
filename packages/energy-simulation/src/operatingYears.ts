/**
 * Operating-year simulation: nominal capacity C × operating year t, each
 * over every weather year of a prepared scenario, on the pv-core kernel.
 *
 * Spec: docs/internal/speicherwert-model.md §4, §6–§7. Takes a
 * PreparedScenario only; it never reads stored snapshots.
 *
 * - Effective capacity C_eff = C · s_t (capacity curve, mid-year sampling).
 * - Charge/discharge power stays P(C) = resolveHybridBatteryPowerLimitKw(C)
 *   via an explicit kW override; without it the kernel would derive the
 *   power from C_eff.
 * - Household, heat-pump and EV demand are the scenario's, unchanged across
 *   operating years. Storage-first EV allocation is recomputed by the kernel
 *   for each effective capacity.
 * - Backup reserve is fixed in kWh. When reserve ≥ C_eff · depthOfDischarge
 *   the kernel's minSoc reaches maxSoc: all remaining capacity is reserved
 *   and normal discharge is zero. The row is flagged; its grid flows are the
 *   simulated ones (reserve restoration after self-discharge, standby included).
 * - Reserve maintenance (battery model ≥ 1.3.0): energy below the effective
 *   reserve is restored from PV surplus first, then from the grid. That grid
 *   energy (`gridToReserveKwh`) is purchased electricity in the ledger and
 *   in `gridImportKwh`; it is neither household consumption nor PV
 *   self-consumption, and the reserve has no monetary value of its own.
 * - The 0 kWh baseline is the kernel's (zero-storage-baseline/v3 for
 *   EV-first: EV planned without battery standby demand). It is taken from
 *   the first kernel run and must be identical in every later run.
 *
 * Capacities with the same P(C) share one kernel run per operating year
 * (one battery spec per run); every battery-year simulation stays
 * independent, so grouping does not change any result.
 */
import {
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  resolveHybridBatteryPowerLimitKw,
  type BatterySpec,
  type PhysicalKernelResult,
  type PhysicalKernelYearResult,
} from "@pv-core/calculations";
import {
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  type CapacityCurve,
} from "./capacityCurve";
import {
  baselineMeterYear,
  batteryMeterYear,
  meanOver,
  type BaselineMeterYear,
  type BatteryMeterYear,
} from "./meterLedger";
import { runScenarioKernel, type PreparedScenario } from "./scenario/prepareScenario";

/** Operating years 1–15 (locked horizon). */
export const DEFAULT_OPERATING_YEARS: readonly number[] = Array.from(
  { length: 15 },
  (_, i) => i + 1,
);

export class OperatingYearSimulationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperatingYearSimulationError";
  }
}

export type SimulateOperatingYearsOptions = {
  /** Nominal usable capacities (kWh). Default 3–30 kWh in 1 kWh steps. */
  nominalCapacitiesKwh?: readonly number[];
  /** Operating years (1-based). Default 1–15. */
  operatingYears?: readonly number[];
  /** Default: usable-capacity-linear-100-80-70-v1 (mid-year sampling). */
  capacityCurve?: CapacityCurve;
  /** Requested backup reserve, fixed in kWh. Default 0. */
  backupReserveKwh?: number;
  /** Report-only hook, awaited after each kernel run. */
  onProgress?: (progress: {
    operatingYear: number;
    completedRuns: number;
    totalRuns: number;
  }) => void | Promise<void>;
};

export type OperatingYearWeatherYear = BatteryMeterYear & {
  /** Imp_0 − Imp_C (kWh). */
  avoidedImportKwh: number;
  /** Exp_0 − Exp_C (kWh). */
  lostExportKwh: number;
};

export type MeterFlowMean = {
  gridToHouseholdKwh: number;
  gridToAuxiliaryKwh: number;
  /** Purchased electricity that only restores the backup reserve. */
  gridToReserveKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
  avoidedImportKwh: number;
  lostExportKwh: number;
};

export type OperatingYearCapacityResult = {
  nominalCapacityKwh: number;
  operatingYear: number;
  stateOfHealth: number;
  effectiveCapacityKwh: number;
  /** Charge = discharge power limit, tied to the nominal capacity. */
  powerLimitKw: number;
  /**
   * True when the fixed reserve covers the whole effective capacity
   * (reserve ≥ C_eff · depthOfDischarge): no normal discharge possible.
   */
  reserveCoversCapacity: boolean;
  /** One row per weather year, in scenario order. */
  weatherYears: OperatingYearWeatherYear[];
  /** Equally weighted mean over all weather years. */
  mean: MeterFlowMean;
};

export type OperatingYearSimulationResult = {
  capacityCurveId: string;
  capacitySampling: CapacityCurve["sampling"];
  batteryModelVersion: typeof BATTERY_MODEL_VERSION;
  /** Present for EV-first PV-surplus (baseline rule of the run), else absent. */
  zeroStorageBaselineVersion?: PhysicalKernelResult["zeroStorageBaselineVersion"];
  backupReserveKwh: number;
  nominalCapacitiesKwh: number[];
  operatingYears: number[];
  weatherYears: number[];
  baseline: {
    weatherYears: BaselineMeterYear[];
    mean: { gridImportKwh: number; gridExportKwh: number };
  };
  /** Ordered by operating year, then nominal capacity (input order). */
  results: OperatingYearCapacityResult[];
};

function validatePositiveUnique(values: readonly number[], label: string): number[] {
  if (values.length === 0) {
    throw new OperatingYearSimulationError(`${label} must not be empty`);
  }
  const seen = new Set<number>();
  for (const v of values) {
    if (!Number.isFinite(v) || v <= 0) {
      throw new OperatingYearSimulationError(`${label} must be positive finite numbers`);
    }
    if (seen.has(v)) {
      throw new OperatingYearSimulationError(`${label} contains ${v} twice`);
    }
    seen.add(v);
  }
  return values.slice();
}

function validateOperatingYears(values: readonly number[]): number[] {
  const years = validatePositiveUnique(values, "operatingYears");
  if (years.some((t) => !Number.isInteger(t))) {
    throw new OperatingYearSimulationError("operatingYears must be integers ≥ 1");
  }
  return years;
}

function sameBaseline(a: BaselineMeterYear, b: BaselineMeterYear): boolean {
  return (
    a.weatherYear === b.weatherYear &&
    Object.is(a.pvKwh, b.pvKwh) &&
    Object.is(a.loadKwh, b.loadKwh) &&
    Object.is(a.evHomeKwh, b.evHomeKwh) &&
    Object.is(a.selfConsumptionKwh, b.selfConsumptionKwh)
  );
}

type PlannedCapacity = {
  nominalCapacityKwh: number;
  stateOfHealth: number;
  effectiveCapacityKwh: number;
  powerLimitKw: number;
};

export async function simulateOperatingYears(
  scenario: PreparedScenario,
  options: SimulateOperatingYearsOptions = {},
): Promise<OperatingYearSimulationResult> {
  const nominalCapacitiesKwh = validatePositiveUnique(
    options.nominalCapacitiesKwh ?? DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
    "nominalCapacitiesKwh",
  );
  const operatingYears = validateOperatingYears(options.operatingYears ?? DEFAULT_OPERATING_YEARS);
  const curve = options.capacityCurve ?? USABLE_CAPACITY_LINEAR_100_80_70_V1;
  const backupReserveKwh = options.backupReserveKwh ?? 0;
  if (!Number.isFinite(backupReserveKwh) || backupReserveKwh < 0) {
    throw new OperatingYearSimulationError("backupReserveKwh must be finite and ≥ 0");
  }
  const weatherYears = scenario.years.slice();
  if (weatherYears.length === 0) {
    throw new OperatingYearSimulationError("Scenario has no weather years");
  }
  const baseSpec: BatterySpec = DEFAULT_BATTERY_SPEC;
  const maxSoc = baseSpec.depthOfDischarge;

  // Plan: per operating year, capacities grouped by nominal power class.
  const plan = operatingYears.map((operatingYear) => {
    const stateOfHealth = curve.stateOfHealth(operatingYear);
    if (!Number.isFinite(stateOfHealth) || stateOfHealth <= 0 || stateOfHealth > 1) {
      throw new OperatingYearSimulationError(
        `Capacity curve ${curve.id} gives SoH ${stateOfHealth} for operating year ${operatingYear}`,
      );
    }
    const capacities: PlannedCapacity[] = nominalCapacitiesKwh.map((nominal) => ({
      nominalCapacityKwh: nominal,
      stateOfHealth,
      effectiveCapacityKwh: nominal * stateOfHealth,
      powerLimitKw: resolveHybridBatteryPowerLimitKw(nominal),
    }));
    const groups = new Map<number, PlannedCapacity[]>();
    for (const c of capacities) {
      const group = groups.get(c.powerLimitKw) ?? [];
      group.push(c);
      groups.set(c.powerLimitKw, group);
    }
    return { operatingYear, capacities, groups };
  });
  const totalRuns = plan.reduce((n, p) => n + p.groups.size, 0);

  let baseline: BaselineMeterYear[] | null = null;
  let zeroStorageBaselineVersion: PhysicalKernelResult["zeroStorageBaselineVersion"];
  let completedRuns = 0;
  const results: OperatingYearCapacityResult[] = [];

  for (const { operatingYear, capacities, groups } of plan) {
    const rowsByNominal = new Map<number, OperatingYearWeatherYear[]>();
    for (const [powerLimitKw, group] of groups) {
      const kernel = await runScenarioKernel(scenario, {
        batterySizes: group.map((c) => c.effectiveCapacityKwh),
        batterySpec: {
          ...baseSpec,
          maxChargePowerKw: powerLimitKw,
          maxDischargePowerKw: powerLimitKw,
        },
        backupReserveKwh,
        retainStorageFirst: false,
      });
      if (kernel.batteryModelVersion !== BATTERY_MODEL_VERSION) {
        throw new OperatingYearSimulationError(
          `Battery model version mismatch: ${kernel.batteryModelVersion}`,
        );
      }
      const yearRows = orderedYears(kernel, weatherYears);
      const runBaseline = yearRows.map(baselineMeterYear);
      if (baseline === null) {
        baseline = runBaseline;
        zeroStorageBaselineVersion = kernel.zeroStorageBaselineVersion;
      } else if (
        kernel.zeroStorageBaselineVersion !== zeroStorageBaselineVersion ||
        runBaseline.some((row, i) => !sameBaseline(row, baseline![i]))
      ) {
        throw new OperatingYearSimulationError(
          "0 kWh baseline differs between kernel runs of one scenario",
        );
      }
      const base = baseline;

      group.forEach((capacity, index) => {
        const rows = yearRows.map((yearRow, w) => {
          const battery = yearRow.batteries[index];
          if (!battery || !Object.is(battery.usableCapacityKwh, capacity.effectiveCapacityKwh)) {
            throw new OperatingYearSimulationError(
              `Kernel row mismatch for ${capacity.effectiveCapacityKwh} kWh in ${yearRow.year}`,
            );
          }
          const meter = batteryMeterYear(yearRow, battery);
          return {
            ...meter,
            avoidedImportKwh: base[w].gridImportKwh - meter.gridImportKwh,
            lostExportKwh: base[w].gridExportKwh - meter.gridExportKwh,
          };
        });
        rowsByNominal.set(capacity.nominalCapacityKwh, rows);
      });

      completedRuns += 1;
      await options.onProgress?.({ operatingYear, completedRuns, totalRuns });
    }

    for (const capacity of capacities) {
      const rows = rowsByNominal.get(capacity.nominalCapacityKwh)!;
      results.push({
        ...capacity,
        operatingYear,
        reserveCoversCapacity: backupReserveKwh / capacity.effectiveCapacityKwh >= maxSoc,
        weatherYears: rows,
        mean: {
          gridToHouseholdKwh: meanOver(rows, (r) => r.gridToHouseholdKwh),
          gridToAuxiliaryKwh: meanOver(rows, (r) => r.gridToAuxiliaryKwh),
          gridToReserveKwh: meanOver(rows, (r) => r.gridToReserveKwh),
          gridImportKwh: meanOver(rows, (r) => r.gridImportKwh),
          gridExportKwh: meanOver(rows, (r) => r.gridExportKwh),
          avoidedImportKwh: meanOver(rows, (r) => r.avoidedImportKwh),
          lostExportKwh: meanOver(rows, (r) => r.lostExportKwh),
        },
      });
    }
  }

  const baselineRows = baseline!;
  return {
    capacityCurveId: curve.id,
    capacitySampling: curve.sampling,
    batteryModelVersion: BATTERY_MODEL_VERSION,
    ...(zeroStorageBaselineVersion ? { zeroStorageBaselineVersion } : {}),
    backupReserveKwh,
    nominalCapacitiesKwh,
    operatingYears,
    weatherYears,
    baseline: {
      weatherYears: baselineRows,
      mean: {
        gridImportKwh: meanOver(baselineRows, (r) => r.gridImportKwh),
        gridExportKwh: meanOver(baselineRows, (r) => r.gridExportKwh),
      },
    },
    results,
  };
}

function orderedYears(
  kernel: PhysicalKernelResult,
  weatherYears: readonly number[],
): PhysicalKernelYearResult[] {
  if (kernel.years.length !== weatherYears.length) {
    throw new OperatingYearSimulationError(
      `Kernel returned ${kernel.years.length} weather years, expected ${weatherYears.length}`,
    );
  }
  return weatherYears.map((year, i) => {
    const row = kernel.years[i];
    if (row.year !== year) {
      throw new OperatingYearSimulationError(`Kernel weather-year order mismatch at ${year}`);
    }
    return row;
  });
}
