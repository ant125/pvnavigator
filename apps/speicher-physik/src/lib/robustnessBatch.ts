import "server-only";

import type { TrustedCalculationWriter } from "@/lib/calculationProvenance";
import { STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";
import {
  prepareEvSurplusYear,
  type EvSurplusYearContext,
} from "@ev-profile/loader";
import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import type { AccessRpcClient } from "@/lib/calculationAccess";
import { PV_WEATHER_CORRUPT_MESSAGE } from "@/lib/pvWeatherFormat";
import {
  buildHouseholdLoadForPipeline,
  readHouseholdLoadPipeline,
  readWwHouseholdLoadPipelineProvenance,
  WW_HOUSEHOLD_PIPELINE_MISMATCH_MESSAGE,
  type HouseholdLoadPipeline,
} from "@/lib/householdLoadPipeline";
import {
  buildHeatPumpLoadComponent,
  type HeatPumpTechnologyProduction,
  type HeatPumpDhwService,
} from "@/load/resolveHeatPumpLoadComponent";
import {
  resolveEnabledEvConfig,
  resolveStorageFirstEvAllocation,
} from "@/load/resolveEvLoadComponent";
import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
} from "@/lib/multiYearSimulation";
import {
  finalizeRobustnessCohort,
  mergeRobustnessBatch,
  type RobustnessBatchKind,
} from "@/lib/robustnessSnapshotStore";
import {
  simulateWpuqHouseholdRobustness,
  wpuqHouseholdIdsInWindow,
} from "@/lib/wpuqRobustness";
import {
  buildWpuqRobustnessPayload,
  foldHouseholdRobustnessWindow,
  mergeRowsByKey,
  orderRowsByKeys,
  readRobustnessContinuation,
  type RobustnessContinuation,
  type WpuqHouseKpis,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import {
  simulateWpuqWasserWasserRobustness,
  wpuqWwProfileIdsInWindow,
} from "@/lib/wpuqWwRobustness";
import {
  buildWwRobustnessPayload,
  type WwRobustnessPayload,
  type WwRobustnessProfileKpis,
} from "@/lib/wpuqWwRobustnessStats";
import { WPUQ_WW_ROBUSTNESS_SIZE } from "@/lib/wpuqWwRobustnessCohort";
import { reserveTreatmentOfSizingRule } from "@/lib/speicherRecommendation";
import type { PvSurfaceInput } from "@/app/(speicher)/types/speicher";

const WW_PARTIAL_PIPELINE_KEY = "wwHouseholdLoadPipeline";

function resolveDeferredHouseholdPipeline(args: {
  snapshot: unknown;
  continuation: RobustnessContinuation;
}): HouseholdLoadPipeline {
  if (args.continuation.householdLoadPipeline) {
    return args.continuation.householdLoadPipeline;
  }
  const snapshot = isRecord(args.snapshot) ? args.snapshot : null;
  return readHouseholdLoadPipeline(snapshot?.householdLoadPipeline);
}

/**
 * Refuse to mix WW windows computed under different H25 pipelines.
 * Tagged partials win. Untagged partials on a continuation that already
 * records the Hauptlauf pipeline are trusted as that pipeline (post-fix
 * writes). Untagged partials without continuation provenance are treated as
 * undynamized — the pre-fix deferred WW path.
 */
function assertWwPartialPipelineCompatible(args: {
  snapshot: unknown;
  continuation: RobustnessContinuation;
  pipeline: HouseholdLoadPipeline;
}): void {
  const snapshot = isRecord(args.snapshot) ? args.snapshot : null;
  const partial = snapshot && isRecord(snapshot.robustnessPartial)
    ? snapshot.robustnessPartial
    : null;
  const existing = asWwList(partial?.wwProfiles);
  if (existing.length === 0) return;

  let provenance: HouseholdLoadPipeline;
  if (partial?.[WW_PARTIAL_PIPELINE_KEY] != null) {
    provenance = readWwHouseholdLoadPipelineProvenance(
      partial[WW_PARTIAL_PIPELINE_KEY]
    );
  } else if (args.continuation.householdLoadPipeline) {
    provenance = args.continuation.householdLoadPipeline;
  } else {
    provenance = readWwHouseholdLoadPipelineProvenance(undefined);
  }

  if (provenance !== args.pipeline) {
    throw new Error(WW_HOUSEHOLD_PIPELINE_MISMATCH_MESSAGE);
  }
}

export type { RobustnessBatchKind };

export type RobustnessBatchResult = {
  completed: number;
  total: number;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
};

type Snapshot = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseStoredInput(value: unknown): HouseholdCalculationInput | null {
  if (!isRecord(value)) return null;
  const annual = finite(value.annualConsumptionKWh);
  const pv = finite(value.pvSystemKwP);
  const tilt = finite(value.tiltDeg);
  const azimuth = finite(value.azimuthDeg);
  if (
    annual == null ||
    pv == null ||
    tilt == null ||
    azimuth == null ||
    typeof value.street !== "string" ||
    typeof value.houseNumber !== "string" ||
    typeof value.postalCode !== "string" ||
    typeof value.city !== "string"
  ) {
    return null;
  }
  const surfaces = Array.isArray(value.pvSurfaces)
    ? (value.pvSurfaces as PvSurfaceInput[])
    : undefined;
  return {
    annualConsumptionKWh: annual,
    pvSystemKwP: pv,
    street: value.street,
    houseNumber: value.houseNumber,
    postalCode: value.postalCode,
    city: value.city,
    tiltDeg: tilt,
    azimuthDeg: azimuth,
    pvSurfaces: surfaces,
    heatPumpEnabled: value.heatPumpEnabled === true,
    heatPumpConsumptionKWh: finite(value.heatPumpConsumptionKWh),
    heatPumpTechnology: value.heatPumpTechnology as HeatPumpTechnologyProduction | undefined,
    heatPumpDhwService: value.heatPumpDhwService as HeatPumpDhwService | undefined,
    ev: value.ev as HouseholdCalculationInput["ev"],
    backupReserveKwh: finite(value.backupReserveKwh),
  };
}

function asHouseList(value: unknown): WpuqHouseKpis[] {
  return Array.isArray(value) ? (value as WpuqHouseKpis[]) : [];
}

function asWwList(value: unknown): WwRobustnessProfileKpis[] {
  return Array.isArray(value) ? (value as WwRobustnessProfileKpis[]) : [];
}

function householdCohortOrder(count: number): string[] {
  return wpuqHouseholdIdsInWindow(0, count);
}

function wwCohortOrder(count: number): string[] {
  return wpuqWwProfileIdsInWindow(0, count);
}

export type ComputedRobustnessBatch = {
  kind: RobustnessBatchKind;
  offset: number;
  continuation: RobustnessContinuation;
  incoming: WpuqHouseKpis[] | WwRobustnessProfileKpis[];
  expectedKeys: string[];
  cohortKeyOrder: string[];
  householdAnnualKwh: number;
  heatPumpAnnualKwh: number | null;
  /** Set on Wasser/Wasser windows so partial merges keep H25 provenance. */
  householdLoadPipeline?: HouseholdLoadPipeline;
};

/**
 * Runs one robustness window in memory. Does not read or write the database
 * snapshot beyond the continuation already loaded by the caller.
 */
export async function computeRobustnessBatchWindow(args: {
  input: unknown;
  snapshot: unknown;
  kind: RobustnessBatchKind;
  offset: number;
  pvByYear: Readonly<Record<number, readonly number[]>>;
}): Promise<ComputedRobustnessBatch> {
  const continuation = isRecord(args.snapshot)
    ? readRobustnessContinuation(args.snapshot.robustnessContinuation)
    : null;
  if (!continuation) {
    throw new Error("Für diese Berechnung liegt keine offene Robustheitsanalyse vor.");
  }
  if (!Number.isInteger(args.offset) || args.offset < 0 || args.offset % continuation.batchSize !== 0) {
    throw new Error("Der Abschnitt der Robustheitsanalyse ist ungültig.");
  }

  const total =
    args.kind === "household" ? continuation.householdCount : continuation.wasserWasserCount;
  if (args.kind === "wasserwasser" && total === 0) {
    throw new Error("Diese Berechnung hat keine Wasser/Wasser-Robustheitsanalyse.");
  }
  if (args.offset >= total) {
    throw new Error("Der Abschnitt der Robustheitsanalyse liegt außerhalb der Profile.");
  }

  const input = parseStoredInput(args.input);
  if (!input) {
    throw new Error("Die gespeicherte Berechnung ist unvollständig.");
  }
  const evConfig = resolveEnabledEvConfig(input.ev);
  if (
    !evConfig ||
    evConfig.chargingStrategy !== "pv-surplus" ||
    evConfig.phaseMode == null
  ) {
    throw new Error("Die Robustheitsanalyse gehört nicht zu dieser Ladestrategie.");
  }

  const years = [...DEFAULT_MULTI_YEAR_YEARS];
  for (const year of years) {
    const series = args.pvByYear[year];
    if (!series || series.length !== STEPS_PER_NON_LEAP_YEAR_15) {
      throw new Error(PV_WEATHER_CORRUPT_MESSAGE);
    }
    for (let step = 0; step < series.length; step += 1) {
      if (!Number.isFinite(series[step])) {
        throw new Error(PV_WEATHER_CORRUPT_MESSAGE);
      }
    }
  }
  const getPvForYear = (year: number) => {
    const profile = args.pvByYear[year];
    if (!profile) throw new Error(PV_WEATHER_CORRUPT_MESSAGE);
    return profile as number[];
  };
  const surplusYearContext = new Map<number, EvSurplusYearContext>();
  const applyStorageFirstEv = (request: {
    year: number;
    usableCapacityKwh: number | null;
    residualKwh: readonly number[];
  }) => {
    let preparation = surplusYearContext.get(request.year);
    if (!preparation) {
      preparation = prepareEvSurplusYear({ ...evConfig, year: request.year });
      surplusYearContext.set(request.year, preparation);
    }
    const resolved = resolveStorageFirstEvAllocation({
      evInput: evConfig,
      year: request.year,
      residualKwh: request.residualKwh,
      preparation,
    });
    return { surplusKwh: resolved.surplusKwh, gridKwh: resolved.gridKwh };
  };

  const heatPump =
    input.heatPumpEnabled === true &&
    typeof input.heatPumpConsumptionKWh === "number" &&
    input.heatPumpConsumptionKWh > 0
      ? buildHeatPumpLoadComponent({
          annualElectricalKwh: input.heatPumpConsumptionKWh,
          year: years[0] ?? 2019,
          technology: input.heatPumpTechnology,
          dhwService: input.heatPumpDhwService,
        })
      : null;

  const shared = {
    householdAnnualKwh: input.annualConsumptionKWh,
    applyStorageFirstEv,
    getPvForYear,
    energyCapacityKwh: continuation.energyCapacityKwh,
    years,
    batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
    backupReserveKwh: input.backupReserveKwh,
    // A continuation keeps the sizing rule of the run that opened it.
    reserveTreatment: reserveTreatmentOfSizingRule(continuation.sizingRule),
    profileOffset: args.offset,
    profileLimit: continuation.batchSize,
  };

  if (args.kind === "household") {
    const incoming = await simulateWpuqHouseholdRobustness({
      ...shared,
      heatPumpComponent: heatPump?.component ?? null,
      bdewTechnicalSizeKwh: continuation.bdewTechnicalSizeKwh,
    });
    const expectedKeys = wpuqHouseholdIdsInWindow(args.offset, continuation.batchSize);
    return {
      kind: "household",
      offset: args.offset,
      continuation,
      incoming,
      expectedKeys,
      cohortKeyOrder: householdCohortOrder(continuation.householdCount),
      householdAnnualKwh: input.annualConsumptionKWh,
      heatPumpAnnualKwh:
        typeof input.heatPumpConsumptionKWh === "number"
          ? input.heatPumpConsumptionKWh
          : null,
    };
  }

  if (
    continuation.productionTechnicalSizeKwh == null ||
    typeof input.heatPumpConsumptionKWh !== "number"
  ) {
    throw new Error("Die Wasser/Wasser-Robustheitsanalyse ist unvollständig.");
  }
  const householdLoadPipeline = resolveDeferredHouseholdPipeline({
    snapshot: args.snapshot,
    continuation,
  });
  assertWwPartialPipelineCompatible({
    snapshot: args.snapshot,
    continuation,
    pipeline: householdLoadPipeline,
  });
  const householdByYear: Record<number, number[]> = {};
  for (const year of years) {
    householdByYear[year] = buildHouseholdLoadForPipeline({
      annualConsumptionKWh: input.annualConsumptionKWh,
      year,
      pipeline: householdLoadPipeline,
    });
  }
  const incoming = await simulateWpuqWasserWasserRobustness({
    ...shared,
    heatPumpAnnualKwh: input.heatPumpConsumptionKWh,
    getHouseholdForYear: (year) => {
      const household = householdByYear[year];
      if (!household) throw new Error(`Missing household profile for year ${year}`);
      return household;
    },
    productionTechnicalSizeKwh: continuation.productionTechnicalSizeKwh,
  });
  return {
    kind: "wasserwasser",
    offset: args.offset,
    continuation,
    incoming,
    expectedKeys: wpuqWwProfileIdsInWindow(args.offset, continuation.batchSize),
    cohortKeyOrder: wwCohortOrder(continuation.wasserWasserCount),
    householdAnnualKwh: input.annualConsumptionKWh,
    heatPumpAnnualKwh: input.heatPumpConsumptionKWh,
    householdLoadPipeline,
  };
}

function storedRows(snapshot: Snapshot, key: string): number {
  const partial = isRecord(snapshot.robustnessPartial) ? snapshot.robustnessPartial : {};
  const rows = partial[key];
  return Array.isArray(rows) ? rows.length : 0;
}

function finishSnapshot(snapshot: Snapshot, continuation: RobustnessContinuation): Snapshot {
  const householdDone =
    storedRows(snapshot, "houses") >= continuation.householdCount &&
    isRecord(snapshot.robustness);
  const wwDone =
    continuation.wasserWasserCount === 0 ||
    (storedRows(snapshot, "wwProfiles") >= continuation.wasserWasserCount &&
      isRecord(snapshot.wasserWasserRobustness));
  if (householdDone && wwDone) {
    delete snapshot.robustnessContinuation;
    delete snapshot.robustnessPartial;
  }
  return snapshot;
}

/**
 * In-memory merge used by unit tests that do not touch Postgres.
 * Production persistence uses {@link persistComputedRobustnessBatch}.
 */
export function applyComputedRobustnessBatchLocally(args: {
  snapshot: unknown;
  computed: ComputedRobustnessBatch;
}): { snapshot: Snapshot; result: RobustnessBatchResult } {
  const snapshot: Snapshot = isRecord(args.snapshot) ? { ...args.snapshot } : {};
  const continuation = args.computed.continuation;
  const partial = isRecord(snapshot.robustnessPartial) ? { ...snapshot.robustnessPartial } : {};

  if (args.computed.kind === "household") {
    const incoming = args.computed.incoming as WpuqHouseKpis[];
    const folded = foldHouseholdRobustnessWindow({
      existing: asHouseList(partial.houses),
      incoming,
      householdCount: continuation.householdCount,
      householdAnnualKwh: args.computed.householdAnnualKwh,
      bdewTechnicalSizeKwh: continuation.bdewTechnicalSizeKwh,
      energyCapacityKwh: continuation.energyCapacityKwh,
    });
    const houses = orderRowsByKeys(
      folded.houses,
      args.computed.cohortKeyOrder,
      (house) => house.houseId,
    );
    const robustness =
      houses.length === continuation.householdCount
        ? buildWpuqRobustnessPayload({
            houses,
            householdAnnualKwh: args.computed.householdAnnualKwh,
            bdewTechnicalSizeKwh: continuation.bdewTechnicalSizeKwh,
            energyCapacityKwh: continuation.energyCapacityKwh,
          })
        : null;
    snapshot.robustnessPartial = { ...partial, houses };
    if (robustness) snapshot.robustness = robustness;
    else delete snapshot.robustness;
    return {
      snapshot: finishSnapshot(snapshot, continuation),
      result: {
        completed: Math.min(houses.length, continuation.householdCount),
        total: continuation.householdCount,
        robustness,
        wasserWasserRobustness: isRecord(snapshot.wasserWasserRobustness)
          ? (snapshot.wasserWasserRobustness as WwRobustnessPayload)
          : null,
      },
    };
  }

  const incoming = args.computed.incoming as WwRobustnessProfileKpis[];
  const pipeline =
    args.computed.householdLoadPipeline ??
    resolveDeferredHouseholdPipeline({
      snapshot: args.snapshot,
      continuation,
    });
  assertWwPartialPipelineCompatible({
    snapshot: args.snapshot,
    continuation,
    pipeline,
  });
  const profiles = orderRowsByKeys(
    mergeRowsByKey(asWwList(partial.wwProfiles), incoming, (profile) => profile.profileId),
    args.computed.cohortKeyOrder,
    (profile) => profile.profileId,
  );
  if (profiles.length > continuation.wasserWasserCount) {
    throw new Error("Die Robustheitsanalyse enthält ein Wasser/Wasser-Profil doppelt.");
  }
  const done = profiles.length === continuation.wasserWasserCount;
  if (
    done &&
    (continuation.productionTechnicalSizeKwh == null ||
      args.computed.heatPumpAnnualKwh == null)
  ) {
    throw new Error("Die Wasser/Wasser-Robustheitsanalyse ist unvollständig.");
  }
  const wasserWasserRobustness = done
    ? buildWwRobustnessPayload({
        profiles,
        heatPumpAnnualKwh: args.computed.heatPumpAnnualKwh!,
        productionTechnicalSizeKwh: continuation.productionTechnicalSizeKwh!,
        energyCapacityKwh: continuation.energyCapacityKwh,
      })
    : null;
  snapshot.robustnessPartial = {
    ...partial,
    wwProfiles: profiles,
    [WW_PARTIAL_PIPELINE_KEY]: pipeline,
  };
  if (wasserWasserRobustness) snapshot.wasserWasserRobustness = wasserWasserRobustness;
  else delete snapshot.wasserWasserRobustness;
  return {
    snapshot: finishSnapshot(snapshot, continuation),
    result: {
      completed: Math.min(profiles.length, continuation.wasserWasserCount),
      total: continuation.wasserWasserCount,
      robustness: isRecord(snapshot.robustness)
        ? (snapshot.robustness as WpuqRobustnessPayload)
        : null,
      wasserWasserRobustness,
    },
  };
}

/**
 * One window of a deferred robustness cohort with local snapshot merge.
 * Prefer {@link runPersistedRobustnessBatch} on the API route.
 */
export async function runStoredRobustnessBatch(args: {
  input: unknown;
  snapshot: unknown;
  kind: RobustnessBatchKind;
  offset: number;
  pvByYear: Readonly<Record<number, readonly number[]>>;
}): Promise<{ snapshot: Snapshot; result: RobustnessBatchResult }> {
  const computed = await computeRobustnessBatchWindow(args);
  return applyComputedRobustnessBatchLocally({
    snapshot: args.snapshot,
    computed,
  });
}

/**
 * Simulate one window, then merge/finalize against the live database row.
 * The simulation does not hold a database lock.
 */
export async function runPersistedRobustnessBatch(args: {
  supabase: AccessRpcClient;
  calculationId: string;
  input: unknown;
  snapshot: unknown;
  kind: RobustnessBatchKind;
  offset: number;
  pvByYear: Readonly<Record<number, readonly number[]>>;
  /** Trusted writer (keeps the provenance record valid); null → owner-scoped writes. */
  trusted?: TrustedCalculationWriter | null;
}): Promise<RobustnessBatchResult> {
  const snapshotRecord = isRecord(args.snapshot) ? args.snapshot : null;
  const openContinuation = snapshotRecord
    ? readRobustnessContinuation(snapshotRecord.robustnessContinuation)
    : null;
  if (!openContinuation) {
    const robustness = isRecord(snapshotRecord?.robustness)
      ? (snapshotRecord.robustness as WpuqRobustnessPayload)
      : null;
    const wasserWasserRobustness = isRecord(snapshotRecord?.wasserWasserRobustness)
      ? (snapshotRecord.wasserWasserRobustness as WwRobustnessPayload)
      : null;
    if (args.kind === "household" && robustness) {
      return {
        completed: robustness.cohortSize,
        total: robustness.cohortSize,
        robustness,
        wasserWasserRobustness,
      };
    }
    if (args.kind === "wasserwasser" && wasserWasserRobustness) {
      return {
        completed: wasserWasserRobustness.cohortSize,
        total: wasserWasserRobustness.cohortSize,
        robustness,
        wasserWasserRobustness,
      };
    }
    throw new Error("Für diese Berechnung liegt keine offene Robustheitsanalyse vor.");
  }

  const computed = await computeRobustnessBatchWindow({
    input: args.input,
    snapshot: args.snapshot,
    kind: args.kind,
    offset: args.offset,
    pvByYear: args.pvByYear,
  });

  const merged = await mergeRobustnessBatch(args.supabase, {
    calculationId: args.calculationId,
    kind: computed.kind,
    offset: computed.offset,
    incoming: computed.incoming,
    expectedKeys: computed.expectedKeys,
    cohortKeyOrder: computed.cohortKeyOrder,
    continuation: computed.continuation,
  }, args.trusted);

  let robustness: WpuqRobustnessPayload | null = null;
  let wasserWasserRobustness: WwRobustnessPayload | null = null;

  if (merged.status === "already_complete") {
    return {
      completed: merged.completed,
      total: merged.total,
      robustness: merged.robustness,
      wasserWasserRobustness: merged.wasserWasserRobustness,
    };
  }

  if (computed.kind === "household") {
    const houses = orderRowsByKeys(
      merged.houses,
      computed.cohortKeyOrder,
      (house) => house.houseId,
    );
    if (merged.householdReady) {
      robustness = buildWpuqRobustnessPayload({
        houses,
        householdAnnualKwh: computed.householdAnnualKwh,
        bdewTechnicalSizeKwh: computed.continuation.bdewTechnicalSizeKwh,
        energyCapacityKwh: computed.continuation.energyCapacityKwh,
      });
      const finalized = await finalizeRobustnessCohort(args.supabase, {
        calculationId: args.calculationId,
        kind: "household",
        payload: robustness,
        continuation: computed.continuation,
      }, args.trusted);
      robustness = finalized.robustness ?? robustness;
      wasserWasserRobustness = finalized.wasserWasserRobustness;
    } else {
      wasserWasserRobustness = merged.hasWwRobustness
        ? buildWwRobustnessPayload({
            profiles: orderRowsByKeys(
              merged.wwProfiles,
              wwCohortOrder(computed.continuation.wasserWasserCount || WPUQ_WW_ROBUSTNESS_SIZE),
              (profile) => profile.profileId,
            ),
            heatPumpAnnualKwh: computed.heatPumpAnnualKwh ?? 0,
            productionTechnicalSizeKwh:
              computed.continuation.productionTechnicalSizeKwh ?? 0,
            energyCapacityKwh: computed.continuation.energyCapacityKwh,
          })
        : null;
    }
    return {
      completed: Math.min(houses.length, computed.continuation.householdCount),
      total: computed.continuation.householdCount,
      robustness,
      wasserWasserRobustness,
    };
  }

  const profiles = orderRowsByKeys(
    merged.wwProfiles,
    computed.cohortKeyOrder,
    (profile) => profile.profileId,
  );
  if (merged.wwReady) {
    if (
      computed.heatPumpAnnualKwh == null ||
      computed.continuation.productionTechnicalSizeKwh == null
    ) {
      throw new Error("Die Wasser/Wasser-Robustheitsanalyse ist unvollständig.");
    }
    wasserWasserRobustness = buildWwRobustnessPayload({
      profiles,
      heatPumpAnnualKwh: computed.heatPumpAnnualKwh,
      productionTechnicalSizeKwh: computed.continuation.productionTechnicalSizeKwh,
      energyCapacityKwh: computed.continuation.energyCapacityKwh,
    });
    const finalized = await finalizeRobustnessCohort(args.supabase, {
      calculationId: args.calculationId,
      kind: "wasserwasser",
      payload: wasserWasserRobustness,
      continuation: computed.continuation,
    }, args.trusted);
    robustness = finalized.robustness;
    wasserWasserRobustness =
      finalized.wasserWasserRobustness ?? wasserWasserRobustness;
  } else {
    robustness = merged.hasRobustness
      ? buildWpuqRobustnessPayload({
          houses: orderRowsByKeys(
            merged.houses,
            householdCohortOrder(computed.continuation.householdCount),
            (house) => house.houseId,
          ),
          householdAnnualKwh: computed.householdAnnualKwh,
          bdewTechnicalSizeKwh: computed.continuation.bdewTechnicalSizeKwh,
          energyCapacityKwh: computed.continuation.energyCapacityKwh,
        })
      : null;
  }

  return {
    completed: Math.min(profiles.length, computed.continuation.wasserWasserCount),
    total: computed.continuation.wasserWasserCount,
    robustness,
    wasserWasserRobustness,
  };
}
