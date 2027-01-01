import { reportAccessKind, type ReportAccessKind } from "@pv-access/core";
import { isPvNavigatorUuid } from "@pv-auth/session";

import type { VerifiedResult } from "@/app/(speicher)/calculate/verifiedResultStore.server";
import type { PvSurfaceInput } from "@/app/(speicher)/types/speicher";
import type { SpeicherGrenzPayload } from "@/lib/calculateSpeicherResult";
import {
  publishStoredCohort,
  readRobustnessContinuation,
  type RobustnessContinuation,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import type { WwRobustnessPayload } from "@/lib/wpuqWwRobustnessStats";
import type { EvCalculationMeta } from "@/load/resolveEvLoadComponent";
import type { HeatPumpCalculationMeta } from "@/load/resolveHeatPumpLoadComponent";
import type { ReportHeatPumpCitation } from "@/lib/reportMethodologySources";
import type { FrozenSpeicherPresentation } from "@/lib/persistCompletedCalculation";
import type { TechnicalDayProfiles } from "@/lib/technicalDayProfiles";
import {
  readHouseholdLoadPipeline,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";
import {
  SPEICHER_GRENZE_PRODUCT_KEY,
  SPEICHER_GRENZE_RESULT_SCHEMA_VERSION,
  SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V1,
  SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V2,
} from "@/lib/persistCompletedCalculation";
import {
  SIZING_RULE_DC_FULL_CYCLES,
  SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
  type SizingMethodology,
} from "@/lib/speicherRecommendation";
import { ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY } from "../../../../packages/pv-core";
import {
  ZeroStorageBaselineError,
  readZeroStorageBaselineLoadKwh,
  readZeroStorageBaselineVersion,
  type ZeroStorageBaselineVersion,
} from "@/lib/zeroStorageBaseline";

export type HistoricalSpeicherReportInput = {
  surfaces: PvSurfaceInput[];
  annualConsumptionKwh: number | undefined;
  heatPumpEnabled: boolean | undefined;
  heatPumpConsumptionKwh: number | undefined;
  heatPumpTechnology: "luftwasser" | "wasserwasser" | undefined;
  heatPumpDhwService: "space_heat_only" | "space_heat_and_dhw" | undefined;
  evEnabled: boolean;
  backupReserveKwh: number | undefined;
  totalKwPConfigured: number;
};

export type HistoricalSpeicherReport = {
  id: string;
  createdAt: string;
  batteryModelVersion: string | null;
  resultSchemaVersion: string;
  inputSchemaVersion: string | null;
  displayAddress: string | null;
  verifiedResult: VerifiedResult;
  speicherGrenz: SpeicherGrenzPayload;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
  /**
   * True while a follow-up cohort is still open. The report then omits an
   * unfinished cohort instead of presenting it as complete.
   */
  robustnessPending: boolean;
  robustnessContinuation: RobustnessContinuation | null;
  ev: EvCalculationMeta | null;
  heatPump: HeatPumpCalculationMeta | null;
  heatPumpCitation: ReportHeatPumpCitation;
  input: HistoricalSpeicherReportInput;
  presentationOverride: FrozenSpeicherPresentation | null;
  sizingMethodology: SizingMethodology;
  /**
   * Present only when the stored snapshot contains the two-day slices.
   * Older snapshots omit it and stay readable.
   */
  dayProfiles?: TechnicalDayProfiles;
  /**
   * Resolved H25 variant. Missing or unknown snapshot values stay on the
   * historical undynamized series. This read does not rerun the simulation.
   */
  householdLoadPipeline: HouseholdLoadPipeline;
  /**
   * 0 kWh baseline rule (`zero_storage_baseline_version`). Present only on
   * EV-first PV-Überschussladen snapshots written after the marker existed.
   * Older snapshots omit it and stay readable; an unknown value makes the
   * row incompatible.
   */
  zeroStorageBaselineVersion?: ZeroStorageBaselineVersion;
  /**
   * free | paid as decided on the server when the row was recorded;
   * legacy for rows created before the access rules (never re-marked).
   */
  accessKind: ReportAccessKind;
};

export type HistoricalSpeicherReportOutcome =
  | { status: "ok"; report: HistoricalSpeicherReport }
  | { status: "not_found" }
  | {
      status: "incompatible";
      createdAt: string | null;
      batteryModelVersion: string | null;
      resultSchemaVersion: string | null;
      inputSchemaVersion: string | null;
    };

export type CalculationHistoryRow = {
  id: string;
  product_key: string;
  input: unknown;
  result_snapshot: unknown;
  input_schema_version: string | null;
  result_schema_version: string | null;
  battery_model_version: string | null;
  created_at: string;
  /** Optional so older fixtures / selects without the column still read as legacy. */
  access_tier?: string | null;
};

export const HISTORICAL_SPEICHER_REPORT_SELECT =
  "id, product_key, input, result_snapshot, input_schema_version, result_schema_version, battery_model_version, created_at, access_tier";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function incompatibleFromRow(
  row: CalculationHistoryRow,
): Extract<HistoricalSpeicherReportOutcome, { status: "incompatible" }> {
  return {
    status: "incompatible",
    createdAt: row.created_at ?? null,
    batteryModelVersion: row.battery_model_version,
    resultSchemaVersion: row.result_schema_version,
    inputSchemaVersion: row.input_schema_version,
  };
}

function parseSurface(value: unknown): PvSurfaceInput | null {
  if (!isRecord(value)) return null;
  const systemSizeKwP = asFiniteNumber(value.systemSizeKwP);
  const tiltDeg = asFiniteNumber(value.tiltDeg);
  const azimuthDeg = asFiniteNumber(value.azimuthDeg);
  if (
    systemSizeKwP === undefined ||
    tiltDeg === undefined ||
    azimuthDeg === undefined
  ) {
    return null;
  }
  return { systemSizeKwP, tiltDeg, azimuthDeg };
}

/**
 * Stored roofs only. A missing angle is left out; it is not replaced with a
 * default tilt or azimuth.
 */
function parseSurfaces(input: Record<string, unknown>): PvSurfaceInput[] {
  if (Array.isArray(input.pvSurfaces) && input.pvSurfaces.length > 0) {
    return input.pvSurfaces
      .map(parseSurface)
      .filter((row): row is PvSurfaceInput => row !== null);
  }
  const tiltDeg = asFiniteNumber(input.tiltDeg);
  const azimuthDeg = asFiniteNumber(input.azimuthDeg);
  const systemSizeKwP = asFiniteNumber(input.pvSystemKwP);
  if (
    tiltDeg === undefined ||
    azimuthDeg === undefined ||
    systemSizeKwP === undefined
  ) {
    return [];
  }
  return [{ systemSizeKwP, tiltDeg, azimuthDeg }];
}

function parseHeatPumpTechnology(
  value: unknown,
): "luftwasser" | "wasserwasser" | undefined {
  if (value === "luftwasser" || value === "wasserwasser") return value;
  return undefined;
}

function parseHeatPumpDhwService(
  value: unknown,
): "space_heat_only" | "space_heat_and_dhw" | undefined {
  if (value === "space_heat_only" || value === "space_heat_and_dhw") {
    return value;
  }
  return undefined;
}

const STORED_DAY_PROFILE_STEPS = 96;

const DAY_PROFILE_REASONS = new Set([
  "technical-capacity-missing",
  "technical-capacity-not-in-simulation",
  "unsupported-time-step",
  "weather-year-missing",
]);

/**
 * Keep a well-formed optional day-profile package. A missing or unreadable
 * package does not make the rest of the snapshot incompatible.
 */
function parseDayProfiles(value: unknown): TechnicalDayProfiles | null {
  if (!isRecord(value) || value.note == null) return null;
  if (value.status === "unavailable") {
    if (!DAY_PROFILE_REASONS.has(String(value.reason))) return null;
    return value as TechnicalDayProfiles;
  }
  if (value.status !== "ready" || !isRecord(value.days)) return null;
  const summer = value.days.summer;
  const winter = value.days.winter;
  if (!isRecord(summer) || !isRecord(winter)) return null;
  if (
    !Array.isArray(summer.intervals) ||
    summer.intervals.length !== STORED_DAY_PROFILE_STEPS ||
    !Array.isArray(winter.intervals) ||
    winter.intervals.length !== STORED_DAY_PROFILE_STEPS
  ) {
    return null;
  }
  if (summer.date === winter.date) return null;
  return value as TechnicalDayProfiles;
}

function parsePresentation(
  snapshot: Record<string, unknown>,
  version: string,
): FrozenSpeicherPresentation | null {
  if (!isRecord(snapshot.presentation)) return null;
  const recommendedTechnicalSize = asFiniteNumber(
    snapshot.presentation.recommendedTechnicalSize,
  );
  const recommendedPlanningSize = asFiniteNumber(
    snapshot.presentation.recommendedPlanningSize,
  );
  if (
    recommendedTechnicalSize === undefined ||
    recommendedPlanningSize === undefined
  ) {
    return null;
  }
  if (version === SPEICHER_GRENZE_RESULT_SCHEMA_VERSION) {
    const energyKpiCapacityKwh = asFiniteNumber(
      snapshot.presentation.energyKpiCapacityKwh,
    );
    const planningRemainingFraction = asFiniteNumber(
      snapshot.presentation.planningRemainingFraction,
    );
    const sizingRule = snapshot.presentation.sizingRule;
    // Both v3 rules keep their own frozen sizes; an unknown rule is not
    // read under either one.
    if (
      energyKpiCapacityKwh === undefined ||
      planningRemainingFraction === undefined ||
      (sizingRule !== SIZING_RULE_DC_FULL_CYCLES &&
        sizingRule !== SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE)
    ) {
      return null;
    }
    const capacitySweepId = asString(snapshot.presentation.capacitySweepId);
    return {
      recommendedTechnicalSize,
      recommendedPlanningSize,
      energyKpiCapacityKwh,
      planningRemainingFraction,
      sizingRule,
      ...(capacitySweepId ? { capacitySweepId } : {}),
    };
  }
  return { recommendedTechnicalSize, recommendedPlanningSize };
}

function parseVerifiedResult(value: unknown): VerifiedResult | null {
  if (!isRecord(value) || !isRecord(value.energy) || !isRecord(value.energy.year)) {
    return null;
  }
  const selfConsumptionWithoutStorage = asFiniteNumber(
    value.energy.year.selfConsumptionWithoutStorage,
  );
  const pvYieldKwhAnnual = asFiniteNumber(value.energy.year.pvYieldKwhAnnual);
  const batteryModelVersion = asString(value.batteryModelVersion);
  if (
    selfConsumptionWithoutStorage === undefined ||
    pvYieldKwhAnnual === undefined ||
    !batteryModelVersion
  ) {
    return null;
  }
  const backupReserveKwh = asFiniteNumber(value.backupReserveKwh);
  return {
    energy: {
      year: { selfConsumptionWithoutStorage, pvYieldKwhAnnual },
    },
    batteryModelVersion,
    ...(backupReserveKwh !== undefined ? { backupReserveKwh } : {}),
  };
}

export function resolveHistoricalSpeicherReport(args: {
  requestedId: string;
  row: CalculationHistoryRow | null;
}): HistoricalSpeicherReportOutcome {
  if (!isPvNavigatorUuid(args.requestedId)) {
    return { status: "not_found" };
  }
  const row = args.row;
  if (!row) return { status: "not_found" };
  if (row.product_key !== SPEICHER_GRENZE_PRODUCT_KEY) {
    return { status: "not_found" };
  }
  return parseHistoricalSpeicherReport(row);
}

export function parseHistoricalSpeicherReport(
  row: CalculationHistoryRow,
): HistoricalSpeicherReportOutcome {
  const version = row.result_schema_version?.trim() ?? "";
  if (
    version !== SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V1 &&
    version !== SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V2 &&
    version !== SPEICHER_GRENZE_RESULT_SCHEMA_VERSION
  ) {
    return incompatibleFromRow(row);
  }

  if (!isRecord(row.input) || !isRecord(row.result_snapshot)) {
    return incompatibleFromRow(row);
  }

  const verifiedResult = parseVerifiedResult(row.result_snapshot.verifiedResult);
  const speicherGrenz = row.result_snapshot.speicherGrenz;
  if (!verifiedResult || !isRecord(speicherGrenz)) {
    return incompatibleFromRow(row);
  }
  // A negative stored reserve cannot be read under any sizing rule: refuse
  // the report explicitly instead of failing while its figures are derived.
  const storedReserveKwh = asFiniteNumber(row.input.backupReserveKwh);
  if (
    (storedReserveKwh !== undefined && storedReserveKwh < 0) ||
    (verifiedResult.backupReserveKwh !== undefined &&
      verifiedResult.backupReserveKwh < 0)
  ) {
    return incompatibleFromRow(row);
  }

  const totalKwPConfigured =
    asFiniteNumber(row.input.pvSystemKwP) ??
    (Array.isArray(row.input.pvSurfaces)
      ? row.input.pvSurfaces.reduce((sum: number, surface) => {
          const parsed = parseSurface(surface);
          return parsed ? sum + parsed.systemSizeKwP : sum;
        }, 0)
      : 0);

  const displayAddress =
    asString(row.result_snapshot.displayAddress)?.trim() ||
    asString(row.input.displayAddress)?.trim() ||
    null;

  const evEnabled =
    isRecord(row.input.ev) && row.input.ev.enabled === true;

  const presentationOverride =
    version === SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V1
      ? null
      : parsePresentation(row.result_snapshot, version);
  if (
    version === SPEICHER_GRENZE_RESULT_SCHEMA_VERSION &&
    presentationOverride === null
  ) {
    return incompatibleFromRow(row);
  }
  const sizingMethodology: SizingMethodology =
    version === SPEICHER_GRENZE_RESULT_SCHEMA_VERSION
      ? "dc-full-cycles"
      : "legacy-plateau";
  const dayProfiles = parseDayProfiles(row.result_snapshot.dayProfiles);
  let zeroStorageBaselineVersion: ZeroStorageBaselineVersion | null;
  try {
    zeroStorageBaselineVersion = readZeroStorageBaselineVersion(
      row.result_snapshot,
    );
    // Baseline v3 belongs to its own load; without a valid one the stored
    // "ohne Speicher" figures could only be paired with the load of the
    // battery runs. A stored load must be valid in any case.
    if (
      zeroStorageBaselineVersion === ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY ||
      speicherGrenz.averageLoadWithoutStorageKwhAnnual !== undefined
    ) {
      readZeroStorageBaselineLoadKwh(row.result_snapshot);
    }
  } catch (error) {
    if (error instanceof ZeroStorageBaselineError) {
      return incompatibleFromRow(row);
    }
    throw error;
  }

  const heatPump = isRecord(row.result_snapshot.heatPump)
    ? (row.result_snapshot.heatPump as HeatPumpCalculationMeta)
    : null;
  const ev = isRecord(row.result_snapshot.ev)
    ? (row.result_snapshot.ev as EvCalculationMeta)
    : null;
  const robustnessContinuation = readRobustnessContinuation(
    row.result_snapshot.robustnessContinuation,
  );
  const robustness = publishStoredCohort<WpuqRobustnessPayload>(
    row.result_snapshot.robustness,
    robustnessContinuation,
    "houses",
    robustnessContinuation?.householdCount ?? null,
  );
  const wasserWasserRobustness = publishStoredCohort<WwRobustnessPayload>(
    row.result_snapshot.wasserWasserRobustness,
    robustnessContinuation,
    "profiles",
    robustnessContinuation && robustnessContinuation.wasserWasserCount > 0
      ? robustnessContinuation.wasserWasserCount
      : null,
  );

  return {
    status: "ok",
    report: {
      id: row.id,
      createdAt: row.created_at,
      batteryModelVersion: row.battery_model_version,
      resultSchemaVersion: version,
      inputSchemaVersion: row.input_schema_version,
      displayAddress,
      verifiedResult,
      speicherGrenz: speicherGrenz as unknown as SpeicherGrenzPayload,
      robustness,
      wasserWasserRobustness,
      // Continuation is removed only after every household window and, when
      // required, every Wasser/Wasser window has been stored.
      robustnessPending: robustnessContinuation != null,
      robustnessContinuation,
      ev,
      heatPump,
      heatPumpCitation: heatPump
        ? { methodologySourceId: heatPump.methodologySourceId ?? null }
        : null,
      input: {
        surfaces: parseSurfaces(row.input),
        annualConsumptionKwh: asFiniteNumber(row.input.annualConsumptionKWh),
        heatPumpEnabled: row.input.heatPumpEnabled === true,
        heatPumpConsumptionKwh: asFiniteNumber(
          row.input.heatPumpConsumptionKWh,
        ),
        heatPumpTechnology: parseHeatPumpTechnology(
          row.input.heatPumpTechnology,
        ),
        heatPumpDhwService: parseHeatPumpDhwService(
          row.input.heatPumpDhwService,
        ),
        evEnabled,
        backupReserveKwh: asFiniteNumber(row.input.backupReserveKwh),
        totalKwPConfigured,
      },
      presentationOverride,
      sizingMethodology,
      accessKind: reportAccessKind(row.access_tier ?? null),
      ...(dayProfiles ? { dayProfiles } : {}),
      householdLoadPipeline: readHouseholdLoadPipeline(
        row.result_snapshot.householdLoadPipeline
      ),
      ...(zeroStorageBaselineVersion ? { zeroStorageBaselineVersion } : {}),
    },
  };
}
