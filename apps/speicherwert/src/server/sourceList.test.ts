import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sourceRow } from "@/test/sourceRows";

import { loadSourceList, type SourceListRow } from "./sourceList";

type QueryResult = { data: unknown; error: { message: string } | null };

/** Session client that records the one calculations query. */
function sessionOf(result: QueryResult) {
  const calls: Array<[string, ...unknown[]]> = [];
  const query: Record<string, unknown> = {
    then: (resolve: (value: QueryResult) => unknown) => Promise.resolve(result).then(resolve),
  };
  for (const method of ["select", "eq", "order", "limit"]) {
    query[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return query;
    };
  }
  const from = vi.fn(() => query);
  return { session: { from } as never, from, calls };
}

function serviceOf(answer: (ids: string[]) => QueryResult) {
  const rpc = vi.fn(async (_fn: string, args?: Record<string, unknown>) => answer((args?.p_calculation_ids ?? []) as string[]));
  return { service: { rpc }, rpc };
}

const valid = (ids: string[]): QueryResult => ({
  data: ids.map((id) => ({ calculation_id: id, status: "valid", mismatched: [], pv_weather_stored: true })),
  error: null,
});

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => logged.mockRestore());

describe("loadSourceList", () => {
  it("needs two database requests for 50 calculations and says when there are more", async () => {
    const rows = Array.from({ length: 51 }, (_, i) => sourceRow(`c${i}`));
    const { session, from, calls } = sessionOf({ data: rows, error: null });
    const { service, rpc } = serviceOf(valid);
    const list = await loadSourceList(session, service, "user-1");
    expect(from).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_user_id: "user-1" });
    expect(list?.usable.flatMap((g) => g.entries)).toHaveLength(50);
    expect(list?.hasMore).toBe(true);
    expect(calls).toContainEqual(["eq", "user_id", "user-1"]);
    // The full snapshot is never transferred for the list.
    expect(String(calls[0][1])).not.toMatch(/(^|[ ,])result_snapshot([ ,]|$)/);
  });

  it("groups usable calculations by property and shows what tells them apart", async () => {
    const withLoads: Partial<SourceListRow> = {
      created_at: "2026-12-16T12:00:00Z",
      input: {
        ...(sourceRow("x").input as object),
        pvSurfaces: [{}, {}],
        heatPumpEnabled: true,
        heatPumpTechnology: "luftwasser",
        heatPumpConsumptionKWh: 4000,
        ev: { enabled: true, annualKm: 15000, chargingStrategy: "pv-surplus", phaseMode: "auto" },
        backupReserveKwh: 2.5,
      },
      snapshot_ev: { enabled: true, phaseMode: "auto" },
    };
    const { session } = sessionOf({
      data: [
        sourceRow("new", withLoads),
        sourceRow("other", { address_key: "addr-2", summary_address: "Hof 2, 10115 Berlin" }),
        sourceRow("old"),
        sourceRow("none-1", { address_key: null, summary_address: null }),
        sourceRow("none-2", { address_key: null, summary_address: null }),
      ],
      error: null,
    });
    const list = await loadSourceList(session, serviceOf(valid).service, "user-1");
    expect(list?.usable.map((g) => g.entries.map((e) => e.id))).toEqual([["new", "old"], ["other"], ["none-1"], ["none-2"]]);
    const facts = Object.fromEntries(list!.usable[0].entries[0].facts.map((f) => [f.label, f.value.replace(/\s/g, " ")]));
    expect(facts).toEqual({
      "PV-Anlage": "9,8 kWp · 2 Dachflächen",
      Haushalt: "4 500 kWh pro Jahr",
      Wärmepumpe: "Luft/Wasser, 4 000 kWh",
      Elektroauto: "15 000 km, PV-Überschussladen, Heimspeicher zuerst",
      Notstromreserve: "2,5 kWh",
      Planungsgröße: "8 kWh",
    });
  });

  it("keeps 'recalculation required' apart from a failed check", async () => {
    const rows = [sourceRow("current"), sourceRow("old", { result_schema_version: "speicher-grenze-result/v2" })];
    const failing = serviceOf(() => ({ data: null, error: { message: "canceling statement due to statement timeout" } }));
    const list = await loadSourceList(sessionOf({ data: rows, error: null }).session, failing.service, "user-1");
    expect(list?.unchecked.map((e) => e.id)).toEqual(["current"]);
    expect(list?.recalculation.map((e) => e.id)).toEqual(["old"]);
    expect(list?.usable).toEqual([]);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("source check failed"));

    const missing = serviceOf((ids) => ({
      data: ids.map((id) => ({ calculation_id: id, status: "missing", mismatched: [], pv_weather_stored: true })),
      error: null,
    }));
    const definitive = await loadSourceList(sessionOf({ data: rows, error: null }).session, missing.service, "user-1");
    expect(definitive?.recalculation.map((e) => e.id)).toEqual(["current", "old"]);
    expect(definitive?.unchecked).toEqual([]);
  });

  it("lists contradictory data as not usable instead of hiding it", async () => {
    const { session } = sessionOf({
      data: [
        sourceRow("marker", { snapshot_baseline: "zero-storage-baseline/v9" }),
        sourceRow("input", { input: { ev: { enabled: false } } }),
        sourceRow("ok"),
      ],
      error: null,
    });
    const list = await loadSourceList(session, serviceOf(valid).service, "user-1");
    expect(list?.invalid.map((e) => e.id)).toEqual(["marker", "input"]);
    expect(list?.usable.flatMap((g) => g.entries.map((e) => e.id))).toEqual(["ok"]);
  });

  it("selects and checks the load without storage of EV-first v3 sources", async () => {
    const evFirst = (id: string, load: unknown) =>
      sourceRow(id, {
        input: {
          ...(sourceRow("x").input as object),
          ev: { enabled: true, annualKm: 15000, chargingStrategy: "pv-surplus" },
        },
        snapshot_ev: { enabled: true },
        snapshot_baseline: "zero-storage-baseline/v3",
        snapshot_baseline_load: load,
      });
    const { session, calls } = sessionOf({
      data: [evFirst("good", 7200), evFirst("missing", null), evFirst("zero", 0), evFirst("negative", -1)],
      error: null,
    });
    const list = await loadSourceList(session, serviceOf(valid).service, "user-1");
    expect(String(calls[0][1])).toContain(
      "snapshot_baseline_load:result_snapshot->speicherGrenz->averageLoadWithoutStorageKwhAnnual",
    );
    expect(list?.usable.flatMap((g) => g.entries.map((e) => e.id))).toEqual(["good"]);
    expect(list?.invalid.map((e) => e.id)).toEqual(["missing", "zero", "negative"]);
  });

  it("reports an unreadable table as a failure, not as an empty account", async () => {
    const { service, rpc } = serviceOf(valid);
    expect(await loadSourceList(sessionOf({ data: null, error: { message: "timeout" } }).session, service, "u")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    const empty = await loadSourceList(sessionOf({ data: [], error: null }).session, service, "u");
    expect(empty).toEqual({ usable: [], unchecked: [], recalculation: [], invalid: [], hasMore: false });
    expect(rpc).not.toHaveBeenCalled();
  });
});
