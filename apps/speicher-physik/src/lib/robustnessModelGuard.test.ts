import { describe, expect, it } from "vitest";
import { BATTERY_MODEL_VERSION } from "../../../../packages/pv-core";
import {
  ROBUSTNESS_MODEL_REFUSED_MESSAGE,
  robustnessContinuationModelGuard,
} from "./robustnessModelGuard";

describe("robustness continuation model guard", () => {
  it("allows a continuation under the report's own battery model", () => {
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
    for (const input of [{}, { backupReserveKwh: 0 }, { backupReserveKwh: 2 }]) {
      expect(robustnessContinuationModelGuard({ battery_model_version: "1.3.1", input }).status).toBe("allowed");
    }
  });

  it("refuses every other model, also without reserve (1.3.1 changes reserve-free results)", () => {
    for (const row of [
      { battery_model_version: "1.3.0", input: { backupReserveKwh: 2 } },
      { battery_model_version: "1.3.0", input: {} },
      { battery_model_version: "1.2.0", input: {} },
      { battery_model_version: "1.2.0", input: { backupReserveKwh: 0 } },
      { battery_model_version: "1.2.0", input: { backupReserveKwh: 1.5 } },
      { battery_model_version: "1.1.0", input: { backupReserveKwh: 0 } },
      { battery_model_version: undefined, input: {} },
    ]) {
      expect(robustnessContinuationModelGuard(row)).toEqual({ status: "refused", message: ROBUSTNESS_MODEL_REFUSED_MESSAGE });
    }
    expect(ROBUSTNESS_MODEL_REFUSED_MESSAGE).toContain("bleibt unverändert");
  });
});
