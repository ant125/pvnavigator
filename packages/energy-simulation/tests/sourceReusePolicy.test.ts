import { describe, expect, it } from "vitest";
import {
  BATTERY_MODEL_VERSION,
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "@pv-core/calculations";
import {
  SOURCE_REUSE_POLICY_V1,
  ZeroStorageBaselineError,
  assessSourceReuseV1,
} from "../src/index";

const evFirstInput = { ev: { enabled: true, chargingStrategy: "pv-surplus" } };
const evFirstSnapshotEv = { enabled: true, chargingStrategy: "pv-surplus" };

function row(overrides: Record<string, unknown> = {}) {
  return {
    result_schema_version: "speicher-grenze-result/v3",
    battery_model_version: BATTERY_MODEL_VERSION,
    input: {},
    result_snapshot: {},
    ...overrides,
  };
}

describe("source reuse policy v1", () => {
  it("pins schema v3 and the current battery model", () => {
    expect(SOURCE_REUSE_POLICY_V1).toEqual({
      id: "speicherwert-source-reuse/v1",
      resultSchemaVersion: "speicher-grenze-result/v3",
      batteryModelVersion: BATTERY_MODEL_VERSION,
    });
  });

  it("accepts a current non-EV-first row", () => {
    expect(assessSourceReuseV1(row())).toEqual({
      status: "reusable",
      policyId: "speicherwert-source-reuse/v1",
      evFirst: false,
      zeroStorageBaselineVersion: null,
    });
  });

  it("accepts a current EV-first row only with zero-storage-baseline/v3", () => {
    expect(
      assessSourceReuseV1(
        row({
          input: evFirstInput,
          result_snapshot: {
            ev: evFirstSnapshotEv,
            zero_storage_baseline_version: ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
            speicherGrenz: { averageLoadWithoutStorageKwhAnnual: 7200 },
          },
        }),
      ),
    ).toMatchObject({ status: "reusable", evFirst: true });
    // v2 (EV planned with the battery's standby reservation) needs a new run.
    expect(
      assessSourceReuseV1(
        row({
          input: evFirstInput,
          result_snapshot: {
            ev: evFirstSnapshotEv,
            zero_storage_baseline_version: ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
          },
        }),
      ),
    ).toEqual({
      status: "recalculation-required",
      policyId: "speicherwert-source-reuse/v1",
      reason: "legacy-ev-first-baseline",
    });
    expect(
      assessSourceReuseV1(row({ input: evFirstInput, result_snapshot: { ev: evFirstSnapshotEv } })),
    ).toEqual({
      status: "recalculation-required",
      policyId: "speicherwert-source-reuse/v1",
      reason: "legacy-ev-first-baseline",
    });
  });

  it("rejects a v3 source whose load without storage is missing or not a finite number above zero", () => {
    const withGrenz = (speicherGrenz: unknown) =>
      row({
        input: evFirstInput,
        result_snapshot: {
          ev: evFirstSnapshotEv,
          zero_storage_baseline_version: ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
          ...(speicherGrenz === undefined ? {} : { speicherGrenz }),
        },
      });
    const load = (value: unknown) => ({ averageLoadWithoutStorageKwhAnnual: value });
    for (const bad of [
      undefined, null, [], {}, load(undefined), load(null), load("7200"), load(true),
      load(Number.NaN), load(Number.POSITIVE_INFINITY), load(0), load(-0), load(-7200),
    ]) {
      expect(() => assessSourceReuseV1(withGrenz(bad)), JSON.stringify(bad)).toThrow(ZeroStorageBaselineError);
    }
    expect(assessSourceReuseV1(withGrenz(load(0.001))).status).toBe("reusable");
    // v2 never had this load: still a version question, not invalid data.
    expect(
      assessSourceReuseV1(
        row({
          input: evFirstInput,
          result_snapshot: { ev: evFirstSnapshotEv, zero_storage_baseline_version: ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY },
        }),
      ),
    ).toMatchObject({ reason: "legacy-ev-first-baseline" });
  });

  it("requires a recalculation for an older schema or battery model", () => {
    expect(assessSourceReuseV1(row({ result_schema_version: "speicher-grenze-result/v2" }))).toMatchObject({
      status: "recalculation-required",
      reason: "result-schema-version",
    });
    expect(assessSourceReuseV1(row({ battery_model_version: "1.1.0" }))).toMatchObject({
      status: "recalculation-required",
      reason: "battery-model-version",
    });
  });

  it("throws on missing versions and unknown baseline markers", () => {
    expect(() => assessSourceReuseV1(row({ result_schema_version: null }))).toThrow(ZeroStorageBaselineError);
    expect(() => assessSourceReuseV1(row({ battery_model_version: undefined }))).toThrow(ZeroStorageBaselineError);
    expect(() =>
      assessSourceReuseV1(
        row({
          input: evFirstInput,
          result_snapshot: { ev: evFirstSnapshotEv, zero_storage_baseline_version: "zero-storage-baseline/v9" },
        }),
      ),
    ).toThrow(ZeroStorageBaselineError);
  });
});
