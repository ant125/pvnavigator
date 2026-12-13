/**
 * Source reuse policy v1 for stored SpeicherGrenze calculations (planned
 * Speicherwert input). Separate from the operating-year simulator, which
 * never reads snapshots.
 *
 * A stored row is reusable only when:
 * 1. `result_schema_version` is `speicher-grenze-result/v3`,
 * 2. `battery_model_version` is the current `BATTERY_MODEL_VERSION`,
 * 3. the zero-storage baseline gate passes (EV-first PV-surplus rows need
 *    `zero-storage-baseline/v2`; see zeroStorageBaseline.ts).
 * Otherwise a fresh SpeicherGrenze calculation is required. Malformed rows,
 * unknown baseline markers and contradictory EV metadata throw.
 *
 * Spec: docs/internal/speicherwert-model.md §6.
 */
import { BATTERY_MODEL_VERSION } from "@pv-core/calculations";
import {
  assessZeroStorageBaselineReuse,
  ZeroStorageBaselineError,
  type ZeroStorageBaselineVersion,
} from "./zeroStorageBaseline";

export const SOURCE_REUSE_POLICY_V1 = {
  id: "speicherwert-source-reuse/v1",
  /** Must equal the app's SPEICHER_GRENZE_RESULT_SCHEMA_VERSION (guarded by an app test). */
  resultSchemaVersion: "speicher-grenze-result/v3",
  batteryModelVersion: BATTERY_MODEL_VERSION,
} as const;

export type SourceReuseRecalculationReason =
  | "result-schema-version"
  | "battery-model-version"
  | "legacy-ev-first-baseline";

export type SourceReuseAssessment =
  | {
      status: "reusable";
      policyId: typeof SOURCE_REUSE_POLICY_V1.id;
      evFirst: boolean;
      zeroStorageBaselineVersion: ZeroStorageBaselineVersion | null;
    }
  | {
      status: "recalculation-required";
      policyId: typeof SOURCE_REUSE_POLICY_V1.id;
      reason: SourceReuseRecalculationReason;
    };

export function assessSourceReuseV1(row: {
  result_schema_version: unknown;
  battery_model_version: unknown;
  input: unknown;
  result_snapshot: unknown;
}): SourceReuseAssessment {
  const policyId = SOURCE_REUSE_POLICY_V1.id;
  if (typeof row.result_schema_version !== "string") {
    throw new ZeroStorageBaselineError("Stored calculation has no result_schema_version");
  }
  if (typeof row.battery_model_version !== "string") {
    throw new ZeroStorageBaselineError("Stored calculation has no battery_model_version");
  }
  if (row.result_schema_version !== SOURCE_REUSE_POLICY_V1.resultSchemaVersion) {
    return { status: "recalculation-required", policyId, reason: "result-schema-version" };
  }
  if (row.battery_model_version !== SOURCE_REUSE_POLICY_V1.batteryModelVersion) {
    return { status: "recalculation-required", policyId, reason: "battery-model-version" };
  }
  const baseline = assessZeroStorageBaselineReuse(row);
  if (baseline.status === "recalculation-required") {
    return { status: "recalculation-required", policyId, reason: baseline.reason };
  }
  return {
    status: "reusable",
    policyId,
    evFirst: baseline.evFirst,
    zeroStorageBaselineVersion: baseline.version,
  };
}
