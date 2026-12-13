import { describe, expect, it } from "vitest";
import {
  BATTERY_MODEL_VERSION,
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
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

  it("accepts a current EV-first row only with zero-storage-baseline/v2", () => {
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
    ).toMatchObject({ status: "reusable", evFirst: true });
    expect(
      assessSourceReuseV1(row({ input: evFirstInput, result_snapshot: { ev: evFirstSnapshotEv } })),
    ).toEqual({
      status: "recalculation-required",
      policyId: "speicherwert-source-reuse/v1",
      reason: "legacy-ev-first-baseline",
    });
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
