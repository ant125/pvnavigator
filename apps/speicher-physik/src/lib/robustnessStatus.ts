import "server-only";

import {
  readRobustnessContinuation,
  type RobustnessContinuation,
  type WpuqHouseKpis,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import { wpuqHouseholdIdsInWindow } from "@/lib/wpuqRobustness";
import { wpuqWwProfileIdsInWindow } from "@/lib/wpuqWwRobustness";
import type {
  WwRobustnessPayload,
  WwRobustnessProfileKpis,
} from "@/lib/wpuqWwRobustnessStats";

export type RobustnessCohortStatus = {
  kind: "household" | "wasserwasser";
  total: number;
  completed: number;
  completedKeys: string[];
  pendingOffsets: number[];
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
};

export type RobustnessCalculationStatus = {
  open: boolean;
  continuation: RobustnessContinuation | null;
  household: RobustnessCohortStatus;
  wasserWasser: RobustnessCohortStatus;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function houseKeys(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const keys: string[] = [];
  for (const row of rows) {
    if (isRecord(row) && typeof row.houseId === "string" && row.houseId) {
      keys.push(row.houseId);
    }
  }
  return keys;
}

function wwKeys(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const keys: string[] = [];
  for (const row of rows) {
    if (isRecord(row) && typeof row.profileId === "string" && row.profileId) {
      keys.push(row.profileId);
    }
  }
  return keys;
}

function pendingOffsetsForKeys(params: {
  total: number;
  batchSize: number;
  cohortKeys: readonly string[];
  completed: ReadonlySet<string>;
}): number[] {
  const pending: number[] = [];
  if (params.total <= 0 || params.batchSize <= 0) return pending;
  for (let offset = 0; offset < params.total; offset += params.batchSize) {
    const windowKeys = params.cohortKeys.slice(offset, offset + params.batchSize);
    if (windowKeys.length === 0) continue;
    if (!windowKeys.every((key) => params.completed.has(key))) {
      pending.push(offset);
    }
  }
  return pending;
}

/**
 * Derives which robustness windows are still missing from the stored snapshot.
 * Completion is based on stored profile keys, never on a max offset alone.
 */
export function readRobustnessCalculationStatus(
  snapshot: unknown,
): RobustnessCalculationStatus {
  const record = isRecord(snapshot) ? snapshot : null;
  const continuation = record
    ? readRobustnessContinuation(record.robustnessContinuation)
    : null;
  const partial = record && isRecord(record.robustnessPartial)
    ? record.robustnessPartial
    : null;
  const robustness = record && isRecord(record.robustness)
    ? (record.robustness as WpuqRobustnessPayload)
    : null;
  const wasserWasserRobustness =
    record && isRecord(record.wasserWasserRobustness)
      ? (record.wasserWasserRobustness as WwRobustnessPayload)
      : null;

  const householdTotal = continuation?.householdCount
    ?? robustness?.cohortSize
    ?? 0;
  const wwTotal = continuation?.wasserWasserCount
    ?? wasserWasserRobustness?.cohortSize
    ?? 0;
  const batchSize = continuation?.batchSize ?? 4;

  const houseKeyList = houseKeys(
    partial?.houses ?? (robustness?.houses as WpuqHouseKpis[] | undefined),
  );
  const wwKeyList = wwKeys(
    partial?.wwProfiles
      ?? (wasserWasserRobustness?.profiles as WwRobustnessProfileKpis[] | undefined),
  );
  const houseSet = new Set(houseKeyList);
  const wwSet = new Set(wwKeyList);

  const householdIds =
    householdTotal > 0 ? wpuqHouseholdIdsInWindow(0, householdTotal) : [];
  const wwIds = wwTotal > 0 ? wpuqWwProfileIdsInWindow(0, wwTotal) : [];

  const householdPending =
    robustness && houseSet.size >= householdTotal && householdTotal > 0
      ? []
      : pendingOffsetsForKeys({
          total: householdTotal,
          batchSize,
          cohortKeys: householdIds,
          completed: houseSet,
        });

  const wwPending =
    wwTotal === 0 ||
    (wasserWasserRobustness && wwSet.size >= wwTotal)
      ? []
      : pendingOffsetsForKeys({
          total: wwTotal,
          batchSize,
          cohortKeys: wwIds,
          completed: wwSet,
        });

  return {
    open: continuation != null,
    continuation,
    household: {
      kind: "household",
      total: householdTotal,
      completed: Math.min(houseSet.size, householdTotal),
      completedKeys: houseKeyList,
      pendingOffsets: householdPending,
      robustness,
      wasserWasserRobustness,
    },
    wasserWasser: {
      kind: "wasserwasser",
      total: wwTotal,
      completed: Math.min(wwSet.size, wwTotal),
      completedKeys: wwKeyList,
      pendingOffsets: wwPending,
      robustness,
      wasserWasserRobustness,
    },
  };
}
