import { afterEach, describe, expect, it, vi } from "vitest";

import { continueDeferredRobustness } from "./continueRobustness";
import { ROBUSTNESS_BATCH_HOUSES } from "@/lib/wpuqRobustnessStats";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("continueDeferredRobustness", () => {
  it("requests every household window and stops when the cohort is complete", async () => {
    const calls: Array<{ kind: string; offset: number }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as { kind: string; offset: number };
        calls.push({ kind: body.kind, offset: body.offset });
        const completed = Math.min(27, body.offset + ROBUSTNESS_BATCH_HOUSES);
        return Response.json({
          completed,
          total: 27,
          robustness:
            completed === 27
              ? {
                  cohortSize: 27,
                  householdAnnualKwh: 4000,
                  bdewTechnicalSizeKwh: 10,
                  energyCapacityKwh: 13,
                  sizeUnchangedCount: 27,
                  sizeFrequency: [],
                  ranges: {},
                  conclusionParagraphs: [],
                  houses: [],
                }
              : null,
          wasserWasserRobustness: null,
        });
      }),
    );
    const progress: number[] = [];
    const result = await continueDeferredRobustness({
      calculationId: "calc-1",
      continuation: {
        batchSize: ROBUSTNESS_BATCH_HOUSES,
        householdCount: 27,
        wasserWasserCount: 0,
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 13,
        productionTechnicalSizeKwh: null,
      },
      onProgress: (event) => {
        if (event.stage === "smartmeter") progress.push(event.completed);
      },
    });
    expect(calls.map((call) => call.offset)).toEqual([0, 4, 8, 12, 16, 20, 24]);
    expect(calls.every((call) => call.kind === "household")).toBe(true);
    expect(progress).toEqual([4, 8, 12, 16, 20, 24, 27]);
    expect(result.robustness.cohortSize).toBe(27);
    expect(result.wasserWasserRobustness).toBeNull();
  });

  it("keeps an unfinished cohort from being returned when one window fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as { offset: number };
        if (body.offset === 8) {
          return Response.json({ message: "Zeitüberschreitung" }, { status: 503 });
        }
        return Response.json({
          completed: body.offset + ROBUSTNESS_BATCH_HOUSES,
          total: 27,
          robustness: null,
          wasserWasserRobustness: null,
        });
      }),
    );
    await expect(
      continueDeferredRobustness({
        calculationId: "calc-1",
        continuation: {
          batchSize: ROBUSTNESS_BATCH_HOUSES,
          householdCount: 27,
          wasserWasserCount: 0,
          bdewTechnicalSizeKwh: 10,
          energyCapacityKwh: 13,
          productionTechnicalSizeKwh: null,
        },
        onProgress: () => undefined,
      }),
    ).rejects.toThrow("Zeitüberschreitung");
  });
});
