import { afterEach, describe, expect, it, vi } from "vitest";

import { continueDeferredRobustness } from "./continueRobustness";
import { ROBUSTNESS_BATCH_HOUSES } from "@/lib/wpuqRobustnessStats";
import { wpuqHouseholdIdsInWindow } from "@/lib/wpuqRobustness";
import { wpuqWwProfileIdsInWindow } from "@/lib/wpuqWwRobustness";
import type { RobustnessBatchParallelism } from "@/lib/robustnessBatchParallelism";

afterEach(() => {
  vi.unstubAllGlobals();
});

const HH_IDS = wpuqHouseholdIdsInWindow(0, 27);
const WW_IDS = wpuqWwProfileIdsInWindow(0, 24);

function houseRow(houseId: string) {
  return {
    houseId,
    technicalSpeichergrenzeKwh: 10,
    eigenverbrauchKwh: 1000,
    eigenverbrauchsquotePct: 40,
    autarkiePct: 30,
    netzbezugKwh: 2000,
    einspeisungKwh: 500,
  };
}

function wwRow(profileId: string, index: number) {
  return {
    profileId,
    houseId: `WWH${index}`,
    technicalSpeichergrenzeKwh: 12,
    eigenverbrauchKwh: 800,
    eigenverbrauchsquotePct: 35,
    autarkiePct: 25,
    netzbezugKwh: 1800,
    einspeisungKwh: 400,
  };
}

function buildHouseholdPayload(houses: ReturnType<typeof houseRow>[]) {
  return {
    cohortSize: houses.length,
    householdAnnualKwh: 4000,
    bdewTechnicalSizeKwh: 10,
    energyCapacityKwh: 13,
    sizeUnchangedCount: houses.length,
    sizeFrequency: [],
    ranges: {
      eigenverbrauchKwh: { min: 1, p25: 1, median: 1, p75: 1, max: 1 },
      eigenverbrauchsquotePct: { min: 1, p25: 1, median: 1, p75: 1, max: 1 },
      autarkiePct: { min: 1, p25: 1, median: 1, p75: 1, max: 1 },
      netzbezugKwh: { min: 1, p25: 1, median: 1, p75: 1, max: 1 },
      einspeisungKwh: { min: 1, p25: 1, median: 1, p75: 1, max: 1 },
      technicalSpeichergrenzeKwh: { min: 1, p25: 1, median: 1, p75: 1, max: 1 },
    },
    conclusionParagraphs: ["ok"],
    houses,
  };
}

function buildWwPayload(profiles: ReturnType<typeof wwRow>[]) {
  return {
    cohortSize: profiles.length,
    heatPumpAnnualKwh: 3000,
    productionTechnicalSizeKwh: 12,
    energyCapacityKwh: 13,
    sizeUnchangedCount: profiles.length,
    aggregates: {
      eigenverbrauchKwh: { min: 1, max: 1, median: 1, mean: 1 },
      eigenverbrauchsquotePct: { min: 1, max: 1, median: 1, mean: 1 },
      autarkiePct: { min: 1, max: 1, median: 1, mean: 1 },
      netzbezugKwh: { min: 1, max: 1, median: 1, mean: 1 },
      einspeisungKwh: { min: 1, max: 1, median: 1, mean: 1 },
      technicalSpeichergrenzeKwh: { min: 1, max: 1, median: 1, mean: 1 },
    },
    profiles,
  };
}

function pendingOffsets(
  total: number,
  batchSize: number,
  done: { has(id: string): boolean },
  ids: readonly string[],
): number[] {
  const pending: number[] = [];
  for (let offset = 0; offset < total; offset += batchSize) {
    const window = ids.slice(offset, offset + batchSize);
    if (!window.every((id) => done.has(id))) pending.push(offset);
  }
  return pending;
}

function installFakeRobustnessApi(options?: {
  failOffset?: number;
  failKind?: "household" | "wasserwasser";
  delayMs?: number;
  includeWw?: boolean;
}) {
  const includeWw = options?.includeWw === true;
  const houses = new Map<string, ReturnType<typeof houseRow>>();
  const ww = new Map<string, ReturnType<typeof wwRow>>();
  let householdPayload: ReturnType<typeof buildHouseholdPayload> | null = null;
  let wwPayload: ReturnType<typeof buildWwPayload> | null = null;
  const batchCalls: Array<{ kind: string; offset: number; at: number }> = [];
  let inFlight = 0;
  let peakInFlight = 0;

  const status = () => {
    const houseKeys = [...houses.keys()];
    const wwKeys = [...ww.keys()];
    const wwOpen = includeWw && wwPayload == null;
    return {
      open: householdPayload == null || wwOpen,
      continuation: null,
      household: {
        kind: "household",
        total: 27,
        completed: houses.size,
        completedKeys: houseKeys,
        pendingOffsets: householdPayload
          ? []
          : pendingOffsets(27, ROBUSTNESS_BATCH_HOUSES, houses, HH_IDS),
        robustness: householdPayload,
        wasserWasserRobustness: wwPayload,
      },
      wasserWasser: {
        kind: "wasserwasser",
        total: includeWw ? 24 : 0,
        completed: ww.size,
        completedKeys: wwKeys,
        pendingOffsets:
          !includeWw || wwPayload
            ? []
            : pendingOffsets(24, ROBUSTNESS_BATCH_HOUSES, ww, WW_IDS),
        robustness: householdPayload,
        wasserWasserRobustness: wwPayload,
      },
    };
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as {
        mode?: string;
        kind?: string;
        offset?: number;
      };
      if (body.mode === "status") {
        return Response.json(status());
      }
      const kind = body.kind as "household" | "wasserwasser";
      const offset = body.offset as number;
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      batchCalls.push({ kind, offset, at: Date.now() });
      if (options?.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
      try {
        if (
          options?.failOffset === offset &&
          (options.failKind ?? "household") === kind
        ) {
          return Response.json({ message: "Zeitüberschreitung" }, { status: 503 });
        }
        if (kind === "household") {
          const ids = HH_IDS.slice(offset, offset + ROBUSTNESS_BATCH_HOUSES);
          for (const id of ids) houses.set(id, houseRow(id));
          const completed = houses.size;
          if (completed === 27) {
            const ordered = HH_IDS.map((id) => houses.get(id)!);
            householdPayload = buildHouseholdPayload(ordered);
          }
          return Response.json({
            completed,
            total: 27,
            robustness: householdPayload,
            wasserWasserRobustness: wwPayload,
          });
        }
        const ids = WW_IDS.slice(offset, offset + ROBUSTNESS_BATCH_HOUSES);
        for (let i = 0; i < ids.length; i++) {
          ww.set(ids[i], wwRow(ids[i], offset + i));
        }
        const completed = ww.size;
        if (completed === 24) {
          const ordered = WW_IDS.map((id) => ww.get(id)!);
          wwPayload = buildWwPayload(ordered);
        }
        return Response.json({
          completed,
          total: 24,
          robustness: householdPayload,
          wasserWasserRobustness: wwPayload,
        });
      } finally {
        inFlight -= 1;
      }
    }),
  );

  return {
    batchCalls,
    peakInFlight: () => peakInFlight,
    snapshot: () => ({
      robustness: householdPayload,
      wasserWasserRobustness: wwPayload,
      houses: [...houses.keys()].sort(),
      ww: [...ww.keys()].sort(),
    }),
  };
}

const continuation = {
  batchSize: ROBUSTNESS_BATCH_HOUSES,
  householdCount: 27,
  wasserWasserCount: 0,
  bdewTechnicalSizeKwh: 10,
  energyCapacityKwh: 13,
  productionTechnicalSizeKwh: null,
};

const continuationWithWw = {
  ...continuation,
  wasserWasserCount: 24,
  productionTechnicalSizeKwh: 12,
};

describe("continueDeferredRobustness", () => {
  it("requests every household window sequentially by default and stops when complete", async () => {
    const api = installFakeRobustnessApi();
    const progress: number[] = [];
    const result = await continueDeferredRobustness({
      calculationId: "calc-1",
      continuation,
      parallelism: 1,
      onProgress: (event) => {
        if (event.stage === "smartmeter") progress.push(event.completed);
      },
    });
    expect(api.batchCalls.map((call) => call.offset)).toEqual([
      0, 4, 8, 12, 16, 20, 24,
    ]);
    expect(api.batchCalls.every((call) => call.kind === "household")).toBe(true);
    expect(progress.at(-1)).toBe(27);
    expect(result.robustness.cohortSize).toBe(27);
    expect(result.wasserWasserRobustness).toBeNull();
  });

  it("keeps an unfinished cohort from being returned when one window fails", async () => {
    installFakeRobustnessApi({ failOffset: 8 });
    await expect(
      continueDeferredRobustness({
        calculationId: "calc-1",
        continuation,
        parallelism: 1,
        onProgress: () => undefined,
      }),
    ).rejects.toThrow("Zeitüberschreitung");
  });

  it.each([1, 2, 4] as RobustnessBatchParallelism[])(
    "produces Object.is-identical payloads for parallelism %s vs sequential",
    async (parallelism) => {
      const sequentialApi = installFakeRobustnessApi({
        delayMs: 1,
        includeWw: true,
      });
      const sequential = await continueDeferredRobustness({
        calculationId: "calc-seq",
        continuation: continuationWithWw,
        parallelism: 1,
        onProgress: () => undefined,
      });
      const sequentialSnap = sequentialApi.snapshot();

      const parallelApi = installFakeRobustnessApi({
        delayMs: 1,
        includeWw: true,
      });
      const parallel = await continueDeferredRobustness({
        calculationId: "calc-par",
        continuation: continuationWithWw,
        parallelism,
        onProgress: () => undefined,
      });
      const parallelSnap = parallelApi.snapshot();

      expect(parallelSnap.houses).toEqual(sequentialSnap.houses);
      expect(parallelSnap.ww).toEqual(sequentialSnap.ww);
      expect(parallel.robustness).toEqual(sequential.robustness);
      expect(parallel.wasserWasserRobustness).toEqual(
        sequential.wasserWasserRobustness,
      );
      expect(
        Object.is(
          parallel.robustness.ranges.autarkiePct.median,
          sequential.robustness.ranges.autarkiePct.median,
        ),
      ).toBe(true);
      if (parallelism > 1) {
        expect(parallelApi.peakInFlight()).toBeGreaterThan(1);
        expect(parallelApi.peakInFlight()).toBeLessThanOrEqual(parallelism);
      }
    },
  );

  it("retries only missing packages after a failed window", async () => {
    const api = installFakeRobustnessApi({ failOffset: 8, delayMs: 1 });
    await expect(
      continueDeferredRobustness({
        calculationId: "calc-1",
        continuation,
        parallelism: 2,
        onProgress: () => undefined,
      }),
    ).rejects.toThrow("Zeitüberschreitung");
    const firstPass = api.batchCalls.length;
    expect(firstPass).toBeGreaterThan(0);

    // Clear the failure and resume: only missing offsets should be requested.
    const resumeApi = installFakeRobustnessApi();
    // Seed already-finished windows 0 and 4 into the resume fake by running them.
    // Simulate partial server state via status by pre-filling through a custom stub.
    const done = new Set(HH_IDS.slice(0, 8));
    const houses = new Map(
      [...done].map((id) => [id, houseRow(id)] as const),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as {
          mode?: string;
          kind?: string;
          offset?: number;
        };
        if (body.mode === "status") {
          return Response.json({
            open: true,
            continuation: null,
            household: {
              kind: "household",
              total: 27,
              completed: houses.size,
              completedKeys: [...houses.keys()],
              pendingOffsets: pendingOffsets(
                27,
                ROBUSTNESS_BATCH_HOUSES,
                houses,
                HH_IDS,
              ),
              robustness: null,
              wasserWasserRobustness: null,
            },
            wasserWasser: {
              kind: "wasserwasser",
              total: 0,
              completed: 0,
              completedKeys: [],
              pendingOffsets: [],
              robustness: null,
              wasserWasserRobustness: null,
            },
          });
        }
        const offset = body.offset as number;
        resumeApi.batchCalls.push({
          kind: body.kind as string,
          offset,
          at: Date.now(),
        });
        const ids = HH_IDS.slice(offset, offset + ROBUSTNESS_BATCH_HOUSES);
        for (const id of ids) houses.set(id, houseRow(id));
        const completed = houses.size;
        const robustness =
          completed === 27
            ? buildHouseholdPayload(HH_IDS.map((id) => houses.get(id)!))
            : null;
        return Response.json({
          completed,
          total: 27,
          robustness,
          wasserWasserRobustness: null,
        });
      }),
    );

    const resumed = await continueDeferredRobustness({
      calculationId: "calc-1",
      continuation,
      parallelism: 4,
      onProgress: () => undefined,
    });
    expect(resumeApi.batchCalls.map((c) => c.offset).sort((a, b) => a - b)).toEqual([
      8, 12, 16, 20, 24,
    ]);
    expect(resumed.robustness.cohortSize).toBe(27);
  });

  it("accepts reverse-order completion under parallelism 4", async () => {
    const api = installFakeRobustnessApi({ delayMs: 5 });
    const result = await continueDeferredRobustness({
      calculationId: "calc-1",
      continuation,
      parallelism: 4,
      onProgress: () => undefined,
    });
    expect(result.robustness.houses.map((h) => h.houseId)).toEqual(HH_IDS);
    expect(api.peakInFlight()).toBeGreaterThan(1);
  });

  it("isolates two calculations under concurrent client runs", async () => {
    const housesA = new Map<string, ReturnType<typeof houseRow>>();
    const housesB = new Map<string, ReturnType<typeof houseRow>>();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as {
          calculationId: string;
          mode?: string;
          kind?: string;
          offset?: number;
        };
        const store = body.calculationId === "A" ? housesA : housesB;
        if (body.mode === "status") {
          return Response.json({
            open: store.size < 27,
            continuation: null,
            household: {
              kind: "household",
              total: 27,
              completed: store.size,
              completedKeys: [...store.keys()],
              pendingOffsets: pendingOffsets(
                27,
                ROBUSTNESS_BATCH_HOUSES,
                store,
                HH_IDS,
              ),
              robustness:
                store.size === 27
                  ? buildHouseholdPayload(HH_IDS.map((id) => store.get(id)!))
                  : null,
              wasserWasserRobustness: null,
            },
            wasserWasser: {
              kind: "wasserwasser",
              total: 0,
              completed: 0,
              completedKeys: [],
              pendingOffsets: [],
              robustness: null,
              wasserWasserRobustness: null,
            },
          });
        }
        const offset = body.offset as number;
        const ids = HH_IDS.slice(offset, offset + ROBUSTNESS_BATCH_HOUSES);
        for (const id of ids) store.set(id, houseRow(id));
        const robustness =
          store.size === 27
            ? buildHouseholdPayload(HH_IDS.map((id) => store.get(id)!))
            : null;
        return Response.json({
          completed: store.size,
          total: 27,
          robustness,
          wasserWasserRobustness: null,
        });
      }),
    );

    const [ra, rb] = await Promise.all([
      continueDeferredRobustness({
        calculationId: "A",
        continuation,
        parallelism: 2,
        onProgress: () => undefined,
      }),
      continueDeferredRobustness({
        calculationId: "B",
        continuation,
        parallelism: 2,
        onProgress: () => undefined,
      }),
    ]);
    expect(ra.robustness.cohortSize).toBe(27);
    expect(rb.robustness.cohortSize).toBe(27);
    expect(housesA.size).toBe(27);
    expect(housesB.size).toBe(27);
  });
});
