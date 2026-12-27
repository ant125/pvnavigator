import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "../../../../packages/pv-core";
import type { SpeicherChartPoint } from "./speicherChartData";

/**
 * Legacy plateau: marginal Eigenverbrauch gain (kWh/year) below which the
 * previous sweep size was the technical boundary.
 * Stored reports with result schema v1 and v2 keep this rule.
 * Registry is not required: the constant is no longer the production decision.
 */
export const DEFAULT_PLATEAU_DELTA_THRESHOLD_KWH = 50;

/** Lower bound of the battery-size simulation sweep (kWh), from the sweep itself. */
export const SIMULATED_BATTERY_MIN_KWH = Math.min(
  ...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
);

/** Upper bound of the battery-size simulation sweep (kWh), from the sweep itself. */
export const SIMULATED_BATTERY_MAX_KWH = Math.max(
  ...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
);

/**
 * Production planning assumption: usable capacity still available after 10 years.
 * Registry: `htw-berlin-stromspeicher-inspektion-2026`,
 * `figgener-2024-nature-energy-home-storage`.
 * This is a planning case, not a device-specific degradation forecast.
 */
export const PLANNING_REMAINING_CAPACITY_FRACTION = 0.8;

/** Remaining fraction frozen into result schema v1/v2 recommendations. */
export const LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION = 0.75;

/**
 * Minimum mean DC full cycles per year for the technical Speichergrenze.
 * Registry: `verbraucherzentrale-rlp-speichergroesse-2024` (orientation),
 * `weniger-2013-dimensionierung-pv-speicher` (definition, equation 4.9).
 * Not a statutory limit and not a universal physical ceiling.
 */
export const DC_FULL_CYCLES_PER_YEAR_MINIMUM = 250;

/**
 * C250 on the sweep that was simulated with the selected backup reserve;
 * initial capacity = ⌈C250 / 0.8⌉. Stored v3 reports up to the C1 change.
 */
export const SIZING_RULE_DC_FULL_CYCLES = "dc-full-cycles-v1" as const;
/**
 * SPEICHERGRENZE planning methodology C1 (owner-approved 2026-12-26).
 * C250 on a sweep without backup reserve; the reserve R is an additional
 * capacity requirement: initial capacity = ⌈(C250 + R) / 0.8⌉.
 * Registry: `speichergrenze-backup-reserve-additive-v1`.
 * Without a reserve the result equals {@link SIZING_RULE_DC_FULL_CYCLES}.
 */
export const SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE =
  "dc-full-cycles-reserve-additive-v1" as const;
export const SIZING_RULE_LEGACY_PLATEAU = "marginal-eigenverbrauch-50" as const;

export type SizingRuleId =
  | typeof SIZING_RULE_DC_FULL_CYCLES
  | typeof SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE
  | typeof SIZING_RULE_LEGACY_PLATEAU;

export type SizingMethodology = "dc-full-cycles" | "legacy-plateau";

/**
 * How the backup reserve entered the sizing.
 * `reserve-additive`: C250 without reserve, reserve added before the
 * planning division (C1). `reserve-in-sweep`: the reserve was part of every
 * simulated capacity when C250 was determined (stored reports before C1).
 */
export type ReserveSizingTreatment = "reserve-additive" | "reserve-in-sweep";

export function reserveTreatmentOfSizingRule(
  sizingRule: SizingRuleId | undefined
): ReserveSizingTreatment {
  return sizingRule === SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE
    ? "reserve-additive"
    : "reserve-in-sweep";
}

export class BackupReserveInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupReserveInputError";
  }
}

/** Selected reserve in kWh. Absent means none; invalid values fail. Not rounded. */
export function requireBackupReserveKwh(value: number | undefined): number {
  const reserve = value ?? 0;
  if (!Number.isFinite(reserve) || reserve < 0) {
    throw new BackupReserveInputError(
      `Backup reserve must be a finite number ≥ 0 kWh, got ${String(value)}`
    );
  }
  return reserve;
}

export type DcCycleSizingStatus = "selected" | "none" | "incomplete";

export type DeriveRecommendedTechnicalSizeInput = {
  data: ReadonlyArray<Pick<SpeicherChartPoint, "size" | "deltaEigenverbrauch">>;
  plateauDeltaThresholdKwh?: number;
};

/**
 * Legacy v1/v2 rule: last sweep size before marginal Eigenverbrauch gain
 * drops strictly below the threshold. Exactly 50 kWh does not trigger.
 */
export function deriveRecommendedTechnicalSize(
  input: DeriveRecommendedTechnicalSizeInput
): number {
  const threshold =
    input.plateauDeltaThresholdKwh ?? DEFAULT_PLATEAU_DELTA_THRESHOLD_KWH;
  const { data } = input;

  for (let i = 1; i < data.length; i++) {
    if (data[i].deltaEigenverbrauch < threshold) {
      return data[i - 1].size;
    }
  }

  return data[data.length - 1]?.size ?? 0;
}

export type DcFullCycleMaps = {
  batterySizes: readonly number[];
  averageBatteryDischargedKwh: Readonly<Record<number, number>> | undefined;
  /**
   * Loss on the storage-to-AC stage only.
   * DC discharge = AC discharge + this loss.
   * `totalDischargedFromSocKwh` must not be passed here.
   */
  averageDischargeLossBatteryToAcKwh: Readonly<Record<number, number>> | undefined;
  minimumFullCyclesPerYear?: number;
};

export type DcFullCycleSizing = {
  status: DcCycleSizingStatus;
  technicalSizeKwh: number;
  /** Mean DC full cycles of the 15 weather years, keyed by usable kWh. */
  cyclesBySize: Record<number, number>;
};

/**
 * Largest investigated usable capacity whose 15-year mean of
 * (AC discharge + storage-to-AC loss) / usable capacity is at least the
 * minimum. Equality qualifies. A missing loss term does not fall back to
 * SoC withdrawal or to the marginal-Eigenverbrauch rule.
 */
export function deriveDcFullCycleTechnicalSize(
  input: DcFullCycleMaps
): DcFullCycleSizing {
  const minimum =
    input.minimumFullCyclesPerYear ?? DC_FULL_CYCLES_PER_YEAR_MINIMUM;
  const sizes = [
    ...new Set(
      input.batterySizes.filter((size) => Number.isFinite(size) && size > 0)
    ),
  ].sort((a, b) => a - b);

  if (sizes.length === 0) {
    return { status: "none", technicalSizeKwh: 0, cyclesBySize: {} };
  }

  const cyclesBySize: Record<number, number> = {};
  for (const size of sizes) {
    const discharged = input.averageBatteryDischargedKwh?.[size];
    const inverterLoss = input.averageDischargeLossBatteryToAcKwh?.[size];
    if (
      typeof discharged !== "number" ||
      !Number.isFinite(discharged) ||
      typeof inverterLoss !== "number" ||
      !Number.isFinite(inverterLoss)
    ) {
      return { status: "incomplete", technicalSizeKwh: 0, cyclesBySize };
    }
    cyclesBySize[size] = (discharged + inverterLoss) / size;
  }

  let technicalSizeKwh = 0;
  for (const size of sizes) {
    if (cyclesBySize[size] >= minimum) {
      technicalSizeKwh = size;
    }
  }

  return {
    status: technicalSizeKwh > 0 ? "selected" : "none",
    technicalSizeKwh,
    cyclesBySize,
  };
}

/**
 * Initial usable capacity so that the planning remainder is still at least
 * the technical boundary. Rounding is up to the next whole kWh.
 * Both arguments are usable kWh, not nominal nameplate capacity.
 */
export function deriveRecommendedPlanningSize(
  recommendedTechnicalSize: number,
  remainingFraction: number = PLANNING_REMAINING_CAPACITY_FRACTION
): number {
  if (recommendedTechnicalSize <= 0) {
    return 0;
  }
  if (!Number.isFinite(remainingFraction) || remainingFraction <= 0) {
    return 0;
  }
  return Math.ceil(recommendedTechnicalSize / remainingFraction);
}

/**
 * C1: usable capacity that must remain after the planning horizon,
 * C_target = C_tech + R. Zero when there is no technical capacity.
 * The reserve is used as entered (not rounded).
 */
export function deriveRequiredRemainingCapacityKwh(
  technicalSizeKwh: number,
  backupReserveKwh: number
): number {
  if (!(technicalSizeKwh > 0)) return 0;
  return technicalSizeKwh + requireBackupReserveKwh(backupReserveKwh);
}

/**
 * C1: recommended initial usable capacity ⌈(C_tech + R) / f⌉ with the
 * planning remainder f (0.8). Only this final value is rounded, up to the
 * next whole kWh. With R = 0 the result is identical to
 * {@link deriveRecommendedPlanningSize}. No technical capacity → 0: no
 * capacity is invented for the reserve alone.
 */
export function deriveRecommendedInitialCapacityKwh(args: {
  technicalSizeKwh: number;
  backupReserveKwh: number;
  remainingFraction?: number;
}): number {
  const required = deriveRequiredRemainingCapacityKwh(
    args.technicalSizeKwh,
    args.backupReserveKwh
  );
  return deriveRecommendedPlanningSize(
    required,
    args.remainingFraction ?? PLANNING_REMAINING_CAPACITY_FRACTION
  );
}

export type ReportedEnergyCapacity = {
  /** Capacity the headline energies are allowed to be read from. */
  capacityKwh: number;
  availableInSweep: boolean;
  role: "none" | "initial-usable" | "technical-boundary";
};

/**
 * v3 reads the stored initial usable capacity.
 * v1/v2 keep the technical boundary.
 * A current run uses the recommended initial capacity and does not substitute
 * the technical boundary when that capacity was not simulated.
 */
export function resolveReportedEnergyCapacity(args: {
  sizingMethodology: SizingMethodology;
  recommendedTechnicalSize: number;
  recommendedPlanningSize: number;
  batterySizes: readonly number[];
  storedEnergyKpiCapacityKwh?: number | null;
}): ReportedEnergyCapacity {
  if (
    typeof args.storedEnergyKpiCapacityKwh === "number" &&
    Number.isFinite(args.storedEnergyKpiCapacityKwh)
  ) {
    const capacityKwh = args.storedEnergyKpiCapacityKwh;
    return {
      capacityKwh,
      availableInSweep:
        capacityKwh === 0 || args.batterySizes.includes(capacityKwh),
      role: capacityKwh > 0 ? "initial-usable" : "none",
    };
  }

  if (args.sizingMethodology === "legacy-plateau") {
    const capacityKwh = args.recommendedTechnicalSize;
    return {
      capacityKwh,
      availableInSweep:
        capacityKwh === 0 || args.batterySizes.includes(capacityKwh),
      role: capacityKwh > 0 ? "technical-boundary" : "none",
    };
  }

  if (!(args.recommendedTechnicalSize > 0)) {
    return { capacityKwh: 0, availableInSweep: true, role: "none" };
  }

  const capacityKwh = args.recommendedPlanningSize;
  return {
    capacityKwh,
    availableInSweep: args.batterySizes.includes(capacityKwh),
    role: "initial-usable",
  };
}

/**
 * Legacy KPI key. Production headline energies use
 * {@link resolveReportedEnergyCapacity}.
 */
export function getPhysicalKpiLookupSize(recommendedTechnicalSize: number): number {
  return recommendedTechnicalSize;
}
