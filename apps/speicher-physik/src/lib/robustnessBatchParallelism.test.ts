import { describe, expect, it } from "vitest";
import {
  resolveRobustnessBatchParallelism,
  ROBUSTNESS_BATCH_PARALLELISM_DEFAULT,
} from "./robustnessBatchParallelism";

describe("resolveRobustnessBatchParallelism", () => {
  it("defaults to sequential execution", () => {
    expect(resolveRobustnessBatchParallelism(undefined)).toBe(
      ROBUSTNESS_BATCH_PARALLELISM_DEFAULT,
    );
    expect(resolveRobustnessBatchParallelism("")).toBe(1);
    expect(resolveRobustnessBatchParallelism("  ")).toBe(1);
  });

  it("accepts only 1, 2 and 4", () => {
    expect(resolveRobustnessBatchParallelism("1")).toBe(1);
    expect(resolveRobustnessBatchParallelism("2")).toBe(2);
    expect(resolveRobustnessBatchParallelism("4")).toBe(4);
    expect(resolveRobustnessBatchParallelism("3")).toBe(1);
    expect(resolveRobustnessBatchParallelism("8")).toBe(1);
    expect(resolveRobustnessBatchParallelism("0")).toBe(1);
    expect(resolveRobustnessBatchParallelism("-1")).toBe(1);
    expect(resolveRobustnessBatchParallelism("abc")).toBe(1);
  });
});
