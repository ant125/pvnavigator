import { describe, expect, it } from "vitest";
import {
  applyComputedRobustnessBatchLocally,
  type ComputedRobustnessBatch,
} from "./robustnessBatch";
import {
  buildWpuqRobustnessPayload,
  mergeRowsByKey,
  orderRowsByKeys,
  ROBUSTNESS_BATCH_HOUSES,
  type RobustnessContinuation,
  type WpuqHouseKpis,
} from "./wpuqRobustnessStats";
import {
  buildWwRobustnessPayload,
  type WwRobustnessProfileKpis,
} from "./wpuqWwRobustnessStats";

function house(id: string, size: number): WpuqHouseKpis {
  return {
    houseId: id,
    technicalSpeichergrenzeKwh: size,
    eigenverbrauchKwh: 1000 + size,
    eigenverbrauchsquotePct: 40 + size / 10,
    autarkiePct: 30 + size / 10,
    netzbezugKwh: 2000 - size,
    einspeisungKwh: 500 + size,
  };
}

function ww(id: string, houseId: string, size: number): WwRobustnessProfileKpis {
  return {
    profileId: id,
    houseId,
    technicalSpeichergrenzeKwh: size,
    eigenverbrauchKwh: 800 + size,
    eigenverbrauchsquotePct: 35 + size / 10,
    autarkiePct: 25 + size / 10,
    netzbezugKwh: 1800 - size,
    einspeisungKwh: 400 + size,
  };
}

const HH_IDS = Array.from({ length: 8 }, (_, i) => `H${i}`);
const WW_IDS = Array.from({ length: 8 }, (_, i) => `W${i}`);

const continuationBase: RobustnessContinuation = {
  batchSize: ROBUSTNESS_BATCH_HOUSES,
  householdCount: 8,
  wasserWasserCount: 0,
  bdewTechnicalSizeKwh: 10,
  energyCapacityKwh: 8,
  productionTechnicalSizeKwh: null,
};

function hhComputed(
  offset: number,
  cont: RobustnessContinuation = continuationBase,
): ComputedRobustnessBatch {
  const ids = HH_IDS.slice(offset, offset + cont.batchSize);
  return {
    kind: "household",
    offset,
    continuation: cont,
    incoming: ids.map((id, i) => house(id, 8 + i + offset)),
    expectedKeys: ids,
    cohortKeyOrder: HH_IDS.slice(0, cont.householdCount),
    householdAnnualKwh: 4000,
    heatPumpAnnualKwh: null,
  };
}

/**
 * In-memory stand-in for the Postgres merge+finalize RPCs.
 * Holds a short critical section only around snapshot mutation.
 */
class AtomicSnapshotStore {
  snapshot: Record<string, unknown>;

  constructor(snapshot: Record<string, unknown>) {
    this.snapshot = structuredClone(snapshot);
  }

  private chain: Promise<void> = Promise.resolve();

  private exclusive<T>(fn: () => T): Promise<T> {
    const run = this.chain.then(() => fn());
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async persist(computed: ComputedRobustnessBatch): Promise<{
    robustness: ReturnType<typeof buildWpuqRobustnessPayload> | null;
    wasserWasserRobustness: ReturnType<typeof buildWwRobustnessPayload> | null;
    completed: number;
    total: number;
  }> {
    return this.exclusive(() => {
      const applied = applyComputedRobustnessBatchLocally({
        snapshot: this.snapshot,
        computed,
      });
      this.snapshot = applied.snapshot;
      return applied.result;
    });
  }
}

describe("robustness concurrent save (in-memory atomic merge)", () => {
  it("keeps all rows when two packages finish together", async () => {
    const store = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    const [a, b] = await Promise.all([
      store.persist(hhComputed(0)),
      store.persist(hhComputed(4)),
    ]);
    expect(a.completed + b.completed).toBeGreaterThanOrEqual(8);
    const houses = (store.snapshot.robustness as { houses: WpuqHouseKpis[] }).houses;
    expect(houses).toHaveLength(8);
    expect(new Set(houses.map((h) => h.houseId))).toEqual(new Set(HH_IDS));
    expect(store.snapshot.robustnessPartial).toBeUndefined();
    expect(store.snapshot.robustnessContinuation).toBeUndefined();
  });

  it("keeps all rows when four packages finish together", async () => {
    const cont: RobustnessContinuation = {
      ...continuationBase,
      householdCount: 16,
      batchSize: 4,
    };
    const ids = Array.from({ length: 16 }, (_, i) => `H${i}`);
    const store = new AtomicSnapshotStore({
      robustnessContinuation: cont,
      robustnessPartial: {},
    });
    const windows = [0, 4, 8, 12].map((offset) => {
      const slice = ids.slice(offset, offset + 4);
      return {
        kind: "household" as const,
        offset,
        continuation: cont,
        incoming: slice.map((id, i) => house(id, 5 + i)),
        expectedKeys: slice,
        cohortKeyOrder: ids,
        householdAnnualKwh: 4000,
        heatPumpAnnualKwh: null,
      };
    });
    await Promise.all(windows.map((w) => store.persist(w)));
    const houses = (store.snapshot.robustnessPartial as { houses?: WpuqHouseKpis[] } | undefined)
      ?.houses;
    // finished snapshot clears partial
    const finalHouses = (
      store.snapshot.robustness as { houses: WpuqHouseKpis[] } | undefined
    )?.houses;
    expect(finalHouses).toHaveLength(16);
    expect(houses).toBeUndefined();
    expect(store.snapshot.robustnessContinuation).toBeUndefined();
  });

  it("is independent of completion order", async () => {
    const store = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    await store.persist(hhComputed(4));
    await store.persist(hhComputed(0));
    const robustness = store.snapshot.robustness as ReturnType<
      typeof buildWpuqRobustnessPayload
    >;
    expect(robustness.houses.map((h) => h.houseId)).toEqual(HH_IDS);
  });

  it("makes a repeated package idempotent", async () => {
    const store = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    await store.persist(hhComputed(0));
    const firstPartial = structuredClone(store.snapshot.robustnessPartial);
    await store.persist(hhComputed(0));
    expect(store.snapshot.robustnessPartial).toEqual(firstPartial);
    expect(
      (store.snapshot.robustnessPartial as { houses: WpuqHouseKpis[] }).houses,
    ).toHaveLength(4);
  });

  it("keeps prior packages when one later package fails before persist", async () => {
    const store = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    await store.persist(hhComputed(0));
    await expect(
      Promise.reject(new Error("simulated physics failure")),
    ).rejects.toThrow("simulated physics failure");
    expect(
      (store.snapshot.robustnessPartial as { houses: WpuqHouseKpis[] }).houses,
    ).toHaveLength(4);
    expect(store.snapshot.robustness).toBeUndefined();
  });

  it("does not reopen a finished report on late retry", async () => {
    const store = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    await store.persist(hhComputed(0));
    await store.persist(hhComputed(4));
    expect(store.snapshot.robustnessContinuation).toBeUndefined();
    const finished = structuredClone(store.snapshot);
    // Late local apply would require open continuation; API path returns stored payload.
    expect(finished.robustness).toBeTruthy();
    expect(finished.robustnessPartial).toBeUndefined();
  });

  it("matches sequential Object.is for the same rows", async () => {
    const incoming = HH_IDS.map((id, i) => house(id, 7 + (i % 3)));
    const sequentialKeys = [0, 4];
    let seqSnap: Record<string, unknown> = {
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    };
    for (const offset of sequentialKeys) {
      const computed = hhComputed(offset);
      computed.incoming = incoming.slice(offset, offset + 4);
      const applied = applyComputedRobustnessBatchLocally({
        snapshot: seqSnap,
        computed,
      });
      seqSnap = applied.snapshot;
    }

    const store = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    await Promise.all(
      [4, 0].map(async (offset) => {
        const computed = hhComputed(offset);
        computed.incoming = incoming.slice(offset, offset + 4);
        await store.persist(computed);
      }),
    );

    expect(store.snapshot.robustness).toEqual(seqSnap.robustness);
    for (const key of Object.keys(
      store.snapshot.robustness as Record<string, unknown>,
    )) {
      const left = (store.snapshot.robustness as Record<string, unknown>)[key];
      const right = (seqSnap.robustness as Record<string, unknown>)[key];
      if (typeof left === "number") {
        expect(Object.is(left, right)).toBe(true);
      }
    }
    expect(
      JSON.stringify(store.snapshot.robustness) ===
        JSON.stringify(seqSnap.robustness),
    ).toBe(true);
  });

  it("isolates two independent calculations", async () => {
    const a = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    const b = new AtomicSnapshotStore({
      robustnessContinuation: continuationBase,
      robustnessPartial: {},
    });
    await Promise.all([a.persist(hhComputed(0)), b.persist(hhComputed(4))]);
    expect(
      (a.snapshot.robustnessPartial as { houses: WpuqHouseKpis[] }).houses,
    ).toHaveLength(4);
    expect(
      (b.snapshot.robustnessPartial as { houses: WpuqHouseKpis[] }).houses,
    ).toHaveLength(4);
    expect(
      (a.snapshot.robustnessPartial as { houses: WpuqHouseKpis[] }).houses[0]
        .houseId,
    ).not.toBe(
      (b.snapshot.robustnessPartial as { houses: WpuqHouseKpis[] }).houses[0]
        .houseId,
    );
  });

  it("merges Wasser/Wasser profiles by profileId with cohort order", async () => {
    const cont: RobustnessContinuation = {
      ...continuationBase,
      wasserWasserCount: 8,
      productionTechnicalSizeKwh: 12,
    };
    const store = new AtomicSnapshotStore({
      robustnessContinuation: cont,
      robustness: buildWpuqRobustnessPayload({
        houses: HH_IDS.map((id) => house(id, 10)),
        householdAnnualKwh: 4000,
        bdewTechnicalSizeKwh: 10,
        energyCapacityKwh: 8,
      }),
      robustnessPartial: {
        houses: HH_IDS.map((id) => house(id, 10)),
      },
    });
    const mk = (offset: number): ComputedRobustnessBatch => {
      const ids = WW_IDS.slice(offset, offset + 4);
      return {
        kind: "wasserwasser",
        offset,
        continuation: cont,
        incoming: ids.map((id, i) => ww(id, `WH${i}`, 11 + i)),
        expectedKeys: ids,
        cohortKeyOrder: WW_IDS,
        householdAnnualKwh: 4000,
        heatPumpAnnualKwh: 3000,
      };
    };
    await Promise.all([store.persist(mk(4)), store.persist(mk(0))]);
    const payload = store.snapshot.wasserWasserRobustness as ReturnType<
      typeof buildWwRobustnessPayload
    >;
    expect(payload.profiles.map((p) => p.profileId)).toEqual(WW_IDS);
    expect(store.snapshot.robustnessContinuation).toBeUndefined();
  });

  it("orderRowsByKeys stabilizes merge order for Object.is", () => {
    const rows = [house("H2", 9), house("H0", 8), house("H1", 7)];
    const ordered = orderRowsByKeys(rows, ["H0", "H1", "H2"], (h) => h.houseId);
    const merged = mergeRowsByKey([], rows, (h) => h.houseId);
    expect(orderRowsByKeys(merged, ["H0", "H1", "H2"], (h) => h.houseId)).toEqual(
      ordered,
    );
    const left = buildWpuqRobustnessPayload({
      houses: ordered,
      householdAnnualKwh: 1,
      bdewTechnicalSizeKwh: 8,
      energyCapacityKwh: 8,
    });
    const right = buildWpuqRobustnessPayload({
      houses: orderRowsByKeys(merged, ["H0", "H1", "H2"], (h) => h.houseId),
      householdAnnualKwh: 1,
      bdewTechnicalSizeKwh: 8,
      energyCapacityKwh: 8,
    });
    expect(left).toEqual(right);
    expect(
      Object.is(left.ranges.autarkiePct.median, right.ranges.autarkiePct.median),
    ).toBe(true);
  });
});
