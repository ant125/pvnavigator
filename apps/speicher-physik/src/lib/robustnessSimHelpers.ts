import {
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
  type PhysicalKernelResult,
} from "../../../../packages/pv-core";
import {
  deriveDcFullCycleTechnicalSize,
  type ReserveSizingTreatment,
} from "@/lib/speicherRecommendation";
import { requireZeroStorageBaselineLoadKwh } from "@/lib/zeroStorageBaseline";

/**
 * Shared helpers for household and Wasser/Wasser robustness runners.
 * The two analyses stay independent; only KPI extraction and concurrency
 * pooling are shared.
 */

export type RobustnessMetricKpis = {
  technicalSpeichergrenzeKwh: number;
  eigenverbrauchKwh: number;
  eigenverbrauchsquotePct: number;
  autarkiePct: number;
  netzbezugKwh: number;
  einspeisungKwh: number;
  /** Mean DC full cycles/year at the profile's technical Speichergrenze. */
  dcFullCyclesPerYear?: number;
};

export function technicalSizeFromKernel(kernel: PhysicalKernelResult): number {
  return deriveDcFullCycleTechnicalSize({
    batterySizes: kernel.batterySizes,
    averageBatteryDischargedKwh: kernel.averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh:
      kernel.averageDischargeLossBatteryToAcKwh,
  }).technicalSizeKwh;
}

function dcCyclesAtTechnicalSize(kernel: PhysicalKernelResult): {
  technicalSizeKwh: number;
  dcFullCyclesPerYear: number;
} {
  const sizing = deriveDcFullCycleTechnicalSize({
    batterySizes: kernel.batterySizes,
    averageBatteryDischargedKwh: kernel.averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh:
      kernel.averageDischargeLossBatteryToAcKwh,
  });
  const technicalSizeKwh = sizing.technicalSizeKwh;
  return {
    technicalSizeKwh,
    dcFullCyclesPerYear: sizing.cyclesBySize[technicalSizeKwh] ?? Number.NaN,
  };
}

const SIZE_MATCH_KWH = 1e-6;

export type RobustnessEnergyKpis = Omit<
  RobustnessMetricKpis,
  "technicalSpeichergrenzeKwh"
>;

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Exact sweep point. Missing sizes return null. No interpolation. */
export function energyKpisAtSize(
  kernel: PhysicalKernelResult,
  sizeKwh: number,
): RobustnessEnergyKpis | null {
  if (!Number.isFinite(sizeKwh) || sizeKwh < 0) return null;
  const storageHome =
    sizeKwh === 0
      ? kernel.storageFirstEv?.averageHomeWithoutStorageKwh
      : kernel.storageFirstEv?.averageHomeKwh[sizeKwh];
  // EV-first: the 0 kWh case has its own EV plan (baseline v3) and is only
  // valid with its own load.
  const baseLoad =
    sizeKwh === 0 &&
    kernel.zeroStorageBaselineVersion === ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY
      ? requireZeroStorageBaselineLoadKwh(kernel.averageLoadWithoutStorageKwhAnnual)
      : kernel.averageLoadKwhAnnual;
  const load =
    baseLoad +
    (typeof storageHome === "number" ? storageHome : 0);
  const pv = kernel.averagePvYieldKwhAnnual;
  if (!finite(load) || !finite(pv)) return null;

  if (sizeKwh === 0) {
    const ev = kernel.averageSelfConsumptionWithoutStorageKwh;
    if (!finite(ev)) return null;
    return {
      eigenverbrauchKwh: ev,
      eigenverbrauchsquotePct: pv > 0 ? (ev / pv) * 100 : 0,
      autarkiePct: load > 0 ? (ev / load) * 100 : 0,
      netzbezugKwh: load - ev,
      einspeisungKwh: pv - ev,
    };
  }

  const size = kernel.batterySizes.find(
    (candidate) => Math.abs(candidate - sizeKwh) <= SIZE_MATCH_KWH,
  );
  if (size === undefined) return null;
  const ev = kernel.average[size];
  const netzbezug = kernel.averageGridToHouseholdKwh[size];
  const einspeisung = kernel.averageGridExportKwh[size];
  if (!finite(ev) || !finite(netzbezug) || !finite(einspeisung)) return null;
  return {
    eigenverbrauchKwh: ev,
    eigenverbrauchsquotePct: pv > 0 ? (ev / pv) * 100 : 0,
    autarkiePct: load > 0 ? (ev / load) * 100 : 0,
    netzbezugKwh: netzbezug,
    einspeisungKwh: einspeisung,
  };
}

export function kpisAtTechnicalSize(
  kernel: PhysicalKernelResult
): RobustnessMetricKpis {
  const { technicalSizeKwh: size, dcFullCyclesPerYear } =
    dcCyclesAtTechnicalSize(kernel);
  const energy = energyKpisAtSize(kernel, size);
  if (!energy) {
    throw new Error(
      `Technical size ${size} kWh is not a simulated robustness point`,
    );
  }
  return {
    technicalSpeichergrenzeKwh: size,
    ...energy,
    dcFullCyclesPerYear,
  };
}

/**
 * Technical limit stays the C250 result. Energy KPIs come from
 * `energyCapacityKwh` when that exact sweep point exists.
 */
export function robustnessMetricsAtEnergyCapacity(
  kernel: PhysicalKernelResult,
  energyCapacityKwh: number,
): RobustnessMetricKpis {
  const technical = kpisAtTechnicalSize(kernel);
  const energy = energyKpisAtSize(kernel, energyCapacityKwh);
  if (!energy) {
    throw new Error(
      `Robustness sweep has no simulated point at ${energyCapacityKwh} kWh`,
    );
  }
  return {
    technicalSpeichergrenzeKwh: technical.technicalSpeichergrenzeKwh,
    dcFullCyclesPerYear: technical.dcFullCyclesPerYear,
    ...energy,
  };
}

export type RobustnessKernelRun = (options: {
  batterySizes: readonly number[] | undefined;
  backupReserveKwh: number;
}) => Promise<PhysicalKernelResult>;

/**
 * One robustness profile.
 *
 * `reserve-in-sweep` (and every run without reserve): one sweep with the
 * reserve, unchanged from the reports before C1.
 *
 * `reserve-additive` (C1) with a reserve: the technical limit and its DC full
 * cycles come from the sweep without reserve. Energy KPIs come from a
 * separate run of the battery with the reserve, at `energyCapacityKwh`, or at
 * the profile's technical limit when that capacity is not simulated (null).
 * Reserve-free energies are never reported for the battery with reserve.
 */
export async function simulateRobustnessProfile(args: {
  run: RobustnessKernelRun;
  batterySizes: readonly number[] | undefined;
  backupReserveKwh: number | undefined;
  reserveTreatment: ReserveSizingTreatment;
  energyCapacityKwh: number | null | undefined;
}): Promise<RobustnessMetricKpis> {
  const reserve = args.backupReserveKwh ?? 0;
  if (!(reserve > 0) || args.reserveTreatment === "reserve-in-sweep") {
    const kernel = await args.run({
      batterySizes: args.batterySizes,
      backupReserveKwh: reserve,
    });
    return args.energyCapacityKwh != null
      ? robustnessMetricsAtEnergyCapacity(kernel, args.energyCapacityKwh)
      : kpisAtTechnicalSize(kernel);
  }

  const sizingKernel = await args.run({
    batterySizes: args.batterySizes,
    backupReserveKwh: 0,
  });
  const technical = dcCyclesAtTechnicalSize(sizingKernel);
  const energySizeKwh = args.energyCapacityKwh ?? technical.technicalSizeKwh;
  const energyKernel =
    energySizeKwh > 0
      ? await args.run({
          batterySizes: [energySizeKwh],
          backupReserveKwh: reserve,
        })
      : sizingKernel;
  const energy = energyKpisAtSize(energyKernel, energySizeKwh);
  if (!energy) {
    throw new Error(
      `Robustness run has no simulated point at ${energySizeKwh} kWh`,
    );
  }
  return {
    technicalSpeichergrenzeKwh: technical.technicalSizeKwh,
    dcFullCyclesPerYear: technical.dcFullCyclesPerYear,
    ...energy,
  };
}

export function robustnessEnergyMatchesCapacity(
  energyCapacityKwh: number | null | undefined,
  planningKwh: number,
): boolean {
  return (
    typeof energyCapacityKwh === "number" &&
    Number.isFinite(energyCapacityKwh) &&
    Number.isFinite(planningKwh) &&
    Math.abs(energyCapacityKwh - planningKwh) <= SIZE_MATCH_KWH
  );
}

export async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]);
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}
