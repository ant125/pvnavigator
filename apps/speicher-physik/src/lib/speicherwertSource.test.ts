import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SOURCE_REUSE_POLICY_V1 } from "@energy-simulation/core";

import type { TrustedCalculationWriter } from "./calculationProvenance";
import { speicherwertSourceStatus } from "./speicherwertSource";

const ROW = {
  input: { ev: { enabled: false } },
  result_snapshot: {},
  result_schema_version: SOURCE_REUSE_POLICY_V1.resultSchemaVersion,
  battery_model_version: SOURCE_REUSE_POLICY_V1.batteryModelVersion,
};

function writerOf(result: { data: unknown; error: { message: string } | null }) {
  const rpc = vi.fn(async () => result);
  return { writer: { client: { rpc }, userId: "user-1" } as TrustedCalculationWriter, rpc };
}
const status = (row: typeof ROW, writer: TrustedCalculationWriter | null) =>
  speicherwertSourceStatus({ userId: "user-1", calculationId: "calc-1", row, writer });

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => void vi.restoreAllMocks());

describe("speicherwertSourceStatus", () => {
  it("is usable only with a valid record of the verified owner", async () => {
    const { writer, rpc } = writerOf({ data: { status: "valid", mismatched: [] }, error: null });
    expect(await status(ROW, writer)).toBe("usable");
    expect(rpc).toHaveBeenCalledWith("check_calculation_provenance", { p_user_id: "user-1", p_calculation_id: "calc-1" });
  });

  it("requires a recalculation for outdated versions and for a missing or broken record", async () => {
    const { writer, rpc } = writerOf({ data: { status: "valid" }, error: null });
    expect(await status({ ...ROW, result_schema_version: "speicher-grenze-result/v2" as never }, writer)).toBe("recalculation-required");
    expect(rpc).not.toHaveBeenCalled();
    for (const record of ["missing", "mismatch"]) {
      expect(await status(ROW, writerOf({ data: { status: record }, error: null }).writer)).toBe("recalculation-required");
    }
  });

  it("never turns a failed check into a required recalculation", async () => {
    expect(await status(ROW, writerOf({ data: null, error: { message: "timeout" } }).writer)).toBe("unknown");
    expect(await status(ROW, writerOf({ data: null, error: null }).writer)).toBe("unknown");
    expect(await status(ROW, null)).toBe("unknown");
  });
});
