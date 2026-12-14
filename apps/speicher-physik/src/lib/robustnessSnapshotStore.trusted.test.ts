/**
 * The robustness continuation writes through the trusted functions when a
 * service-role writer exists (provenance renewed in the same transaction),
 * and through the owner-scoped functions otherwise. Database behaviour:
 * supabase/tests/calculation_provenance.sql.
 */
import { describe, expect, it, vi } from "vitest";

import { finalizeRobustnessCohort, mergeRobustnessBatch } from "./robustnessSnapshotStore";
import type { RobustnessContinuation } from "./wpuqRobustnessStats";

const CONTINUATION: RobustnessContinuation = {
  batchSize: 4,
  householdCount: 8,
  wasserWasserCount: 0,
  bdewTechnicalSizeKwh: 10,
  energyCapacityKwh: 8,
  productionTechnicalSizeKwh: null,
};
const MERGED = { status: "merged", kind: "household", houses: [], ww_profiles: [], provenance: "renewed" };
const FINALIZED = { status: "partial", kind: "household", robustness: null, wasserWasserRobustness: null };

function client(data: unknown) {
  return { rpc: vi.fn(async () => ({ data, error: null })) };
}

const mergeArgs = {
  calculationId: "calc-1",
  kind: "household" as const,
  offset: 0,
  incoming: [],
  expectedKeys: ["H0"],
  cohortKeyOrder: ["H0"],
  continuation: CONTINUATION,
};

describe("robustness writes and provenance", () => {
  it("uses the trusted functions with the verified owner when a writer exists", async () => {
    const owner = client(MERGED);
    const service = client(MERGED);
    await mergeRobustnessBatch(owner, mergeArgs, { client: service, userId: "user-1" });
    expect(owner.rpc).not.toHaveBeenCalled();
    expect(service.rpc).toHaveBeenCalledWith(
      "merge_calculation_robustness_batch_trusted",
      expect.objectContaining({ p_user_id: "user-1", p_calculation_id: "calc-1", p_kind: "household", p_offset: 0 }),
    );

    const finalizeService = client(FINALIZED);
    await finalizeRobustnessCohort(
      client(FINALIZED),
      { calculationId: "calc-1", kind: "household", payload: {} as never, continuation: CONTINUATION },
      { client: finalizeService, userId: "user-1" },
    );
    expect(finalizeService.rpc).toHaveBeenCalledWith(
      "finalize_calculation_robustness_cohort_trusted",
      expect.objectContaining({ p_user_id: "user-1", p_calculation_id: "calc-1" }),
    );
  });

  it("keeps the owner-scoped functions without a trusted writer", async () => {
    const owner = client(MERGED);
    await mergeRobustnessBatch(owner, mergeArgs, null);
    expect(owner.rpc).toHaveBeenCalledWith(
      "merge_calculation_robustness_batch",
      expect.not.objectContaining({ p_user_id: expect.anything() }),
    );
  });
});
