/**
 * Compatibility of stored calculations before a job exists: one batched
 * request for up to 50 rows, and a failed check is never reported as
 * "recalculation required".
 */
import { describe, expect, it } from "vitest";
import { SOURCE_REUSE_POLICY_V1 } from "@energy-simulation/core";

import {
  assessSourceCalculations,
  MAX_SOURCE_BATCH,
  RECALCULATION_REQUIRED_MESSAGE,
  recalculationRequiredMessage,
  type AssessableSource,
  type TrustedWriter,
} from "../src/index";

const V3 = SOURCE_REUSE_POLICY_V1.resultSchemaVersion;
const MODEL = SOURCE_REUSE_POLICY_V1.batteryModelVersion;

function source(id: string, over: Partial<AssessableSource> = {}): AssessableSource {
  return {
    id,
    input: { ev: { enabled: false } },
    result_snapshot: {},
    result_schema_version: V3,
    battery_model_version: MODEL,
    ...over,
  };
}

type Check = { calculation_id: string; status: string; mismatched: string[]; pv_weather_stored: boolean };
const check = (id: string, status = "valid", pv = true): Check => ({
  calculation_id: id,
  status,
  mismatched: [],
  pv_weather_stored: pv,
});

function writerOf(answer: (ids: string[]) => { data: unknown; error: { message: string } | null }) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const writer: TrustedWriter = {
    userId: "user-1",
    client: {
      rpc: async (fn, args = {}) => {
        calls.push({ fn, args });
        return answer(args.p_calculation_ids as string[]);
      },
    },
  };
  return { writer, calls };
}

describe("assessSourceCalculations", () => {
  it("judges 50 calculations with a single request for the verified user", async () => {
    const { writer, calls } = writerOf((ids) => ({ data: ids.map((id) => check(id)), error: null }));
    const rows = Array.from({ length: MAX_SOURCE_BATCH }, (_, i) => source(`c${i}`));
    const result = await assessSourceCalculations(writer, rows);
    expect([...result.values()].every((a) => a.status === "usable")).toBe(true);
    expect(result.size).toBe(MAX_SOURCE_BATCH);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ fn: "check_speicherwert_sources", args: { p_user_id: "user-1" } });
    await expect(assessSourceCalculations(writer, [...rows, source("c50")])).rejects.toThrow();
  });

  it("reports a v3 source without a valid load without storage as invalid, not as outdated", async () => {
    const { writer } = writerOf((ids) => ({ data: ids.map((id) => check(id)), error: null }));
    const v3 = (id: string, load: unknown) =>
      source(id, {
        input: { ev: { enabled: true, chargingStrategy: "pv-surplus" } },
        result_snapshot: {
          ev: { enabled: true },
          zero_storage_baseline_version: "zero-storage-baseline/v3",
          speicherGrenz: { averageLoadWithoutStorageKwhAnnual: load },
        },
      });
    const result = await assessSourceCalculations(writer, [
      v3("good", 7200), v3("null", null), v3("text", "7200"), v3("zero", 0), v3("negative", -1),
    ]);
    expect(Object.fromEntries([...result].map(([id, a]) => [id, a.status]))).toEqual({
      good: "usable", null: "invalid", text: "invalid", zero: "invalid", negative: "invalid",
    });
  });

  it("names the reason when a new calculation is genuinely required", async () => {
    const { writer, calls } = writerOf(() => ({
      data: [check("missing", "missing"), check("edited", "mismatch"), check("no-pv", "valid", false)],
      error: null,
    }));
    const evFirst = { ev: { enabled: true, chargingStrategy: "pv-surplus" } };
    const result = await assessSourceCalculations(writer, [
      source("old-schema", { result_schema_version: "speicher-grenze-result/v2" }),
      source("old-model", { battery_model_version: "1.1.0" }),
      source("v2-baseline", {
        input: evFirst,
        result_snapshot: { ev: { enabled: true }, zero_storage_baseline_version: "zero-storage-baseline/v2" },
      }),
      source("old-baseline", { input: evFirst, result_snapshot: { ev: { enabled: true } } }),
      source("missing"),
      source("edited"),
      source("no-pv"),
    ]);
    expect(Object.fromEntries([...result].map(([id, a]) => [id, "reason" in a ? a.reason : a.status]))).toEqual({
      "old-schema": "result-schema-version",
      "old-model": "battery-model-version",
      "v2-baseline": "legacy-ev-first-baseline",
      "old-baseline": "legacy-ev-first-baseline",
      missing: "source-provenance-missing",
      edited: "source-provenance-mismatch",
      "no-pv": "source-pv-missing",
    });
    // Outdated versions are known from the row; they cost no database work.
    expect(calls[0].args.p_calculation_ids).toEqual(["missing", "edited", "no-pv"]);
  });

  it("reports a failed check as such and keeps definitive answers", async () => {
    const { writer } = writerOf(() => ({ data: null, error: { message: "canceling statement due to statement timeout" } }));
    const result = await assessSourceCalculations(writer, [
      source("current"),
      source("old", { result_schema_version: "speicher-grenze-result/v1" }),
    ]);
    expect(result.get("current")).toEqual({ status: "check-failed", code: "PVN_SPEICHERWERT_RPC" });
    expect(result.get("old")).toMatchObject({ status: "recalculation-required" });
  });

  it("does not guess when the answer is incomplete or malformed", async () => {
    const partial = writerOf(() => ({ data: [check("a"), { calculation_id: "b", status: "valid" }], error: null }));
    const result = await assessSourceCalculations(partial.writer, [source("a"), source("b"), source("c")]);
    expect([...result].map(([id, a]) => [id, a.status]).sort()).toEqual([
      ["a", "usable"],
      ["b", "check-failed"],
      ["c", "check-failed"],
    ]);
    const malformed = writerOf(() => ({ data: { status: "valid" }, error: null }));
    expect((await assessSourceCalculations(malformed.writer, [source("a")])).get("a")?.status).toBe("check-failed");
  });

  it("separates contradictory data from outdated calculations", async () => {
    const { writer } = writerOf(() => ({ data: [check("a"), check("b", "missing")], error: null }));
    const bad = { result_snapshot: { zero_storage_baseline_version: "zero-storage-baseline/v9" } };
    const result = await assessSourceCalculations(writer, [source("a", bad), source("b", bad)]);
    expect(result.get("a")?.status).toBe("invalid");
    expect(result.get("b")).toEqual({ status: "recalculation-required", reason: "source-provenance-missing" });
  });

  it("asks the database nothing when no row can qualify", async () => {
    const { writer, calls } = writerOf(() => ({ data: [], error: null }));
    await assessSourceCalculations(writer, [source("old", { battery_model_version: "1.0.0" })]);
    expect(calls).toHaveLength(0);
  });
});

describe("recalculation messages (battery model 1.3.1)", () => {
  it("names the older battery model, the route and that the old report stays", () => {
    const text = recalculationRequiredMessage("battery-model-version");
    expect(text).toContain("älteren Batteriemodell");
    expect(text).toContain("„Eingaben bearbeiten“");
    expect(text).toContain("als neue Berechnung gespeichert");
    expect(text).toContain("bleibt unverändert");
    expect(recalculationRequiredMessage("source-pv-missing")).toBe(RECALCULATION_REQUIRED_MESSAGE);
  });
});
