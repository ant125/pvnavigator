import { afterEach, describe, expect, it, vi } from "vitest";

import {
  provenanceExpectation,
  recordCalculationProvenance,
  type TrustedCalculationWriter,
} from "./calculationProvenance";

const ROW = {
  product_key: "speicher_grenze",
  name: "Test",
  input: { annualConsumptionKWh: 4500 },
  result_snapshot: { householdLoadPipeline: "h25-dynamized-v1" },
  input_schema_version: "speicher-grenze-input/v1",
  result_schema_version: "speicher-grenze-result/v3",
  battery_model_version: "1.2.0",
};
const PV = { formatVersion: "speicher-grenze-pv-weather/v1", sha256: "a".repeat(64) };

function writer(result: { data: unknown; error: { message: string } | null }) {
  const rpc = vi.fn(async () => result);
  return { writer: { client: { rpc }, userId: "user-1" } as TrustedCalculationWriter, rpc };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("calculation provenance (server write path)", () => {
  it("binds exactly the written fields and the stored PV", () => {
    expect(provenanceExpectation(ROW, PV)).toEqual({
      input: ROW.input,
      result_snapshot: ROW.result_snapshot,
      input_schema_version: "speicher-grenze-input/v1",
      result_schema_version: "speicher-grenze-result/v3",
      battery_model_version: "1.2.0",
      pv_weather_format: PV.formatVersion,
      pv_weather_sha256: PV.sha256,
    });
    expect(provenanceExpectation(ROW, null)).toMatchObject({ pv_weather_format: null, pv_weather_sha256: null });
  });

  it("calls the service-role function with the verified owner", async () => {
    const { writer: w, rpc } = writer({ data: { status: "recorded" }, error: null });
    await expect(
      recordCalculationProvenance({ userId: "user-1", calculationId: "calc-1", row: ROW, pv: PV, writer: w }),
    ).resolves.toEqual({ status: "recorded" });
    expect(rpc).toHaveBeenCalledWith("record_calculation_provenance", {
      p_user_id: "user-1",
      p_calculation_id: "calc-1",
      p_expected: provenanceExpectation(ROW, PV),
    });
  });

  it("reports a refused record (e.g. the row changed meanwhile) without throwing", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { writer: w } = writer({ data: null, error: { message: "PVN_PROVENANCE_SOURCE_CHANGED" } });
    await expect(
      recordCalculationProvenance({ userId: "user-1", calculationId: "calc-1", row: ROW, pv: PV, writer: w }),
    ).resolves.toEqual({ status: "failed", code: "PVN_PROVENANCE_SOURCE_CHANGED" });
    expect(errors).toHaveBeenCalledWith("Calculation provenance not recorded", "calc-1", "PVN_PROVENANCE_SOURCE_CHANGED");
  });

  it("is explicit when the service-role key is not configured", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      recordCalculationProvenance({ userId: "user-1", calculationId: "calc-1", row: ROW, pv: PV, writer: null }),
    ).resolves.toEqual({ status: "unavailable" });
    expect(errors).toHaveBeenCalledWith(
      "Calculation provenance not recorded: service-role key not configured",
      "calc-1",
    );
  });
});
