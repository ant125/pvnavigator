/**
 * Worker-thread block computer: protocol, failure handling and the real
 * bundle (scripts/build-block-worker.mjs) against the inline computation.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { Worker } from "node:worker_threads";

import { buildJobInput, computeLedgerBlock, type BlockComputeRequest } from "@speicherwert/store";
import { BATTERY_MODEL_VERSION } from "@pv-core/calculations";
import { beforeAll, describe, expect, it } from "vitest";

import { createWorkerBlockComputer } from "./workerBlockComputer";

const APP_DIR = join(__dirname, "..", "..", "..");
const BUNDLE = join(APP_DIR, "worker-dist", "block-worker.mjs");

/** Small CommonJS worker scripts (eval) standing in for the bundle. */
function evalWorker(body: string): () => Worker {
  return () =>
    new Worker(`const { parentPort } = require("node:worker_threads");\n${body}`, { eval: true });
}

const OUTPUT = { result: { marker: 1 }, validation: { ok: true } };
const REQUEST = { operatingYears: [1, 2, 3, 4, 5] } as unknown as BlockComputeRequest;

type Logged = Array<{ event: string; details: Record<string, unknown> }>;
function harness(spawn: () => Worker, extra: { timeoutMs?: number } = {}) {
  const logged: Logged = [];
  const compute = createWorkerBlockComputer({
    spawn,
    timeoutMs: extra.timeoutMs,
    log: (event, details) => logged.push({ event, details }),
  });
  return { compute, logged };
}

const noProgress = { onProgress: async () => {}, signal: new AbortController().signal };

describe("worker block computer", () => {
  it("delivers progress in order, then the result, and logs start/done", async () => {
    const { compute, logged } = harness(
      evalWorker(`parentPort.once("message", (req) => {
        parentPort.postMessage({ type: "progress", progress: { operatingYear: req.operatingYears[0], completedRuns: 1, totalRuns: 2 } });
        parentPort.postMessage({ type: "progress", progress: { operatingYear: req.operatingYears[0], completedRuns: 2, totalRuns: 2 } });
        parentPort.postMessage({ type: "done", output: ${JSON.stringify(OUTPUT)} });
      });`),
    );
    const seen: number[] = [];
    const output = await compute(REQUEST, {
      signal: new AbortController().signal,
      onProgress: async (p) => {
        await new Promise((r) => setTimeout(r, 20)); // slow hook: result must wait for it
        seen.push(p.completedRuns);
      },
    });
    expect(output).toEqual(OUTPUT);
    expect(seen).toEqual([1, 2]);
    expect(logged.map((l) => l.event)).toEqual(["start", "done"]);
    expect(logged[0].details.years).toBe("1-5");
  });

  it("maps a worker crash, an exit without result and a coded error", async () => {
    const crash = harness(evalWorker(`parentPort.once("message", () => { throw new Error("boom"); });`));
    await expect(crash.compute(REQUEST, noProgress)).rejects.toMatchObject({
      code: "PVN_SPEICHERWERT_WORKER_FAILED",
      message: expect.stringContaining("boom"),
    });
    expect(crash.logged.map((l) => l.event)).toEqual(["start", "failed"]);

    const exit = harness(evalWorker(`parentPort.once("message", () => process.exit(3));`));
    await expect(exit.compute(REQUEST, noProgress)).rejects.toMatchObject({
      code: "PVN_SPEICHERWERT_WORKER_FAILED",
      message: expect.stringContaining("without a result"),
    });

    const coded = harness(
      evalWorker(`parentPort.once("message", () => parentPort.postMessage({ type: "error", code: "PV_MISSING", message: "no year" }));`),
    );
    await expect(coded.compute(REQUEST, noProgress)).rejects.toMatchObject({ code: "PV_MISSING" });
  });

  it("terminates a worker that exceeds the timeout", async () => {
    let worker: Worker | undefined;
    const { compute } = harness(
      () => (worker = evalWorker(`parentPort.on("message", () => setInterval(() => {}, 1000));`)()),
      { timeoutMs: 300 },
    );
    await expect(compute(REQUEST, noProgress)).rejects.toMatchObject({ code: "PVN_SPEICHERWERT_WORKER_TIMEOUT" });
    await new Promise((r) => setTimeout(r, 200));
    expect(worker?.threadId).toBe(-1); // terminated
  });

  it("ends the block on abort (lost lease) and when a progress hook fails", async () => {
    const endless = `parentPort.once("message", () => {
      setInterval(() => parentPort.postMessage({ type: "progress", progress: { operatingYear: 1, completedRuns: 1, totalRuns: 9 } }), 20);
    });`;
    const aborted = harness(evalWorker(endless));
    const controller = new AbortController();
    const lost = Object.assign(new Error("lease lost"), { code: "PVN_SPEICHERWERT_LEASE_LOST" });
    setTimeout(() => controller.abort(lost), 100);
    await expect(aborted.compute(REQUEST, { onProgress: async () => {}, signal: controller.signal })).rejects.toBe(lost);

    const hook = harness(evalWorker(endless));
    const renewalFailed = new Error("renewal failed");
    await expect(
      hook.compute(REQUEST, { signal: new AbortController().signal, onProgress: async () => { throw renewalFailed; } }),
    ).rejects.toBe(renewalFailed);
  });

  it("refuses a second worker in the same process while one runs", async () => {
    const slow = harness(
      evalWorker(`parentPort.once("message", () => setTimeout(() => parentPort.postMessage({ type: "done", output: 1 }), 200));`),
    );
    const first = slow.compute(REQUEST, noProgress);
    await expect(slow.compute(REQUEST, noProgress)).rejects.toMatchObject({ code: "PVN_SPEICHERWERT_WORKER_BUSY" });
    await expect(first).resolves.toBe(1);
    await expect(slow.compute(REQUEST, noProgress)).resolves.toBe(1); // freed after the first ended
  });
});

/** Deep equality with Object.is on numbers (−0, NaN, last bit). */
function firstDifference(a: unknown, b: unknown, path = "$"): string | null {
  if (typeof a === "number" || typeof b === "number") return Object.is(a, b) ? null : `${path}: ${a} vs ${b}`;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return a === b ? null : `${path}: ${String(a)} vs ${String(b)}`;
  }
  const keysA = Object.keys(a as object);
  const keysB = Object.keys(b as object);
  if (keysA.length !== keysB.length || keysA.some((k, i) => k !== keysB[i])) return `${path}: keys differ`;
  for (const key of keysA) {
    const diff = firstDifference((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}.${key}`);
    if (diff) return diff;
  }
  return null;
}

describe("real block worker bundle", () => {
  let request: BlockComputeRequest;

  beforeAll(() => {
    execFileSync(process.execPath, [join(APP_DIR, "scripts", "build-block-worker.mjs")], { stdio: "pipe" });
    const jobInput = buildJobInput({
      source: {
        id: "00000000-0000-0000-0000-000000000001",
        input: {
          annualConsumptionKWh: 4500, pvSystemKwP: 9, tiltDeg: 30, azimuthDeg: 180,
          heatPumpEnabled: false, backupReserveKwh: 2.5,
        },
        result_snapshot: { householdLoadPipeline: "h25-dynamized-v1" },
        result_schema_version: "speicher-grenze-result/v3",
        battery_model_version: BATTERY_MODEL_VERSION,
      },
      latitude: 48.14,
      longitude: 11.58,
      locationProvenance: "source-pv-weather",
      pv: { source: "source-calculation", sha256: "a".repeat(64) },
      simulationBuildId: "local:worker-test:node-test",
      nominalCapacitiesKwh: [3, 6],
    });
    const pvSeriesByYear: Record<number, number[]> = {};
    for (const year of jobInput.simulation.weatherYears) {
      pvSeriesByYear[year] = Array.from({ length: 35_040 }, (_, step) => {
        const hour = (step % 96) / 4;
        const day = Math.floor(step / 96);
        const season = 0.6 + 0.4 * Math.sin(((day - 80) / 365) * 2 * Math.PI) + (year % 7) * 0.01;
        return Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI)) * 2.2 * season * 0.25;
      });
    }
    request = { jobInput, sourceEvFirst: false, operatingYears: [15], pvSeriesByYear };
  });

  it("computes exactly what the inline path computes (bit-identical, validated)", async () => {
    const progress: number[] = [];
    const viaWorker = await createWorkerBlockComputer({
      spawn: () => new Worker(BUNDLE),
      log: () => {},
    })(request, { signal: new AbortController().signal, onProgress: async (p) => void progress.push(p.completedRuns) });
    const inline = await computeLedgerBlock(request);
    expect(firstDifference(viaWorker, inline)).toBeNull();
    expect(viaWorker.result.results.map((r) => [r.nominalCapacityKwh, r.reserveCoversCapacity])).toEqual([
      [3, true], // 3 kWh × 0.71 = 2.13 kWh ≤ 2.5 kWh reserve
      [6, false],
    ]);
    expect(progress.length).toBeGreaterThan(0);
  }, 120_000);
});
