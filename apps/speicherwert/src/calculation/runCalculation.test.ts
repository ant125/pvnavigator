import { describe, expect, it } from "vitest";

import { FLOW_MESSAGES } from "./messages";
import { blockWindows, nextWindow, runCalculation, type FlowEvent, type JobProgress } from "./runCalculation";

const JOB = "11111111-1111-4111-8111-111111111111";
const PRICING = "22222222-2222-4222-8222-222222222222";
const progress = (years: number[], complete = false): JobProgress => ({
  jobId: JOB,
  complete,
  storedOperatingYears: years,
  operatingYearCount: 15,
  chunkOperatingYears: 5,
  activeWindow: null,
});
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const REPORT = { kind: "speicherwert-report/v1" } as never;
const PRICES = { importCtPerKwh: 35, feedInCtPerKwh: 8 };

type Reply = { status?: number; body?: unknown; network?: true };

function stubFetch(script: Record<string, Reply[]>) {
  const calls: Array<{ path: string; body: unknown }> = [];
  const fetchImpl = (async (path: string, init: RequestInit) => {
    calls.push({ path, body: JSON.parse(String(init.body)) });
    const key = path.endsWith("/block")
      ? "block"
      : path.endsWith("/pricing")
        ? "pricing"
        : path.endsWith("/progress")
          ? "progress"
          : "start";
    const reply = script[key].shift();
    if (!reply) throw new Error(`no scripted reply for ${key}`);
    if (reply.network) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

async function run(script: Record<string, Reply[]>, jobId: string | null = null) {
  const { fetchImpl, calls } = stubFetch(script);
  const events: FlowEvent[] = [];
  const sleeps: number[] = [];
  const outcome = await runCalculation({
    calculationId: "22222222-2222-4222-8222-222222222222",
    prices: PRICES,
    jobId,
    signal: new AbortController().signal,
    onEvent: (e) => events.push(e),
    fetchImpl,
    sleep: async (s) => {
      sleeps.push(s);
    },
  });
  return { outcome, calls, events, sleeps };
}

describe("expired session", () => {
  it("asks for a new sign-in at once instead of offering a useless retry", async () => {
    const { outcome, calls, sleeps } = await run({
      start: [{ status: 401, body: { status: "error", message: FLOW_MESSAGES.unauthenticated } }],
    });
    expect(outcome).toEqual({ kind: "error", message: FLOW_MESSAGES.unauthenticated, signInRequired: true });
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });
});

describe("block windows", () => {
  it("splits 15 operating years into 1–5, 6–10, 11–15 and finds the first incomplete one", () => {
    expect(blockWindows(progress([])).map((w) => [w[0], w.at(-1)])).toEqual([[1, 5], [6, 10], [11, 15]]);
    expect(nextWindow(progress(range(1, 5)))?.[0]).toBe(6);
    expect(nextWindow(progress([1, 2, 3, 4, 5, 6, 7]))?.[0]).toBe(6);
    expect(nextWindow(progress(range(1, 15)))).toBeNull();
  });
});

describe("runCalculation", () => {
  it("starts, runs the blocks in order, waits on busy, then prices once", async () => {
    const { outcome, calls, events, sleeps } = await run({
      start: [{ body: { status: "started", reusedCompleted: false, progress: progress([]) } }],
      block: [
        { body: { status: "running", progress: progress(range(1, 5)) } },
        { body: { status: "busy", reason: "job-block-active", retryAfterSeconds: 7, message: FLOW_MESSAGES.busyJob, progress: progress(range(1, 5)) } },
        { body: { status: "running", progress: progress(range(1, 10)) } },
        { body: { status: "complete", progress: progress(range(1, 15), true) } },
      ],
      // After the wait: another request stored 6–10 meanwhile.
      progress: [{ body: { status: "progress", progress: progress(range(1, 10)) } }],
      pricing: [{ body: { status: "priced", report: REPORT, pricingId: PRICING } }],
    });
    expect(outcome).toEqual({ kind: "report", report: REPORT, jobId: JOB, pricingId: PRICING });
    expect(calls.map((c) => c.path)).toEqual([
      "/api/jobs",
      `/api/jobs/${JOB}/block`,
      `/api/jobs/${JOB}/block`,
      `/api/jobs/${JOB}/progress`,
      `/api/jobs/${JOB}/block`,
      `/api/jobs/${JOB}/block`,
      `/api/jobs/${JOB}/pricing`,
    ]);
    expect(calls.at(-1)?.body).toEqual(PRICES);
    expect(sleeps).toEqual([7]);
    expect(events.filter((e) => e.kind === "waiting")).toHaveLength(1);
    // The page shows the refreshed 10 years while the next block request is open.
    const afterWait = events.slice(events.findIndex((e) => e.kind === "waiting") + 1)[0];
    expect(afterWait).toEqual({ kind: "progress", progress: progress(range(1, 10)) });
  });

  it("goes straight to pricing for a reused completed job", async () => {
    const { outcome, calls } = await run({
      start: [{ body: { status: "started", reusedCompleted: true, progress: progress(range(1, 15), true) } }],
      block: [],
      pricing: [{ body: { status: "priced", report: REPORT, pricingId: PRICING } }],
    });
    expect(outcome.kind).toBe("report");
    expect(calls.map((c) => c.path)).toEqual(["/api/jobs", `/api/jobs/${JOB}/pricing`]);
  });

  it("fails visibly when the server does not name the stored evaluation", async () => {
    const { outcome } = await run({ start: [], block: [], pricing: [{ body: { status: "priced", report: REPORT } }] }, JOB);
    expect(outcome).toEqual({ kind: "error", message: FLOW_MESSAGES.failed });
  });

  it("reprices a known complete job without starting or simulating", async () => {
    const { calls } = await run({ start: [], block: [], pricing: [{ body: { status: "priced", report: REPORT, pricingId: PRICING } }] }, JOB);
    expect(calls.map((c) => c.path)).toEqual([`/api/jobs/${JOB}/pricing`]);
  });

  it("reports that a completed job may not be priced again", async () => {
    const { outcome, calls } = await run({
      start: [], block: [],
      pricing: [{ body: { status: "recalculation-required", reason: "legacy-ev-first-baseline", message: "Neu rechnen." } }],
    }, JOB);
    expect(outcome).toEqual({ kind: "recalculation-required", message: "Neu rechnen." });
    expect(calls).toHaveLength(1);
  });

  it("stops with restart-required and with recalculation-required", async () => {
    const restart = await run({
      start: [{ body: { status: "started", reusedCompleted: false, progress: progress(range(1, 5)) } }],
      block: [{ body: { status: "restart-required", message: "Neu starten." } }],
      pricing: [],
    });
    expect(restart.outcome).toEqual({ kind: "restart-required", message: "Neu starten." });
    const recalc = await run({
      start: [{ body: { status: "recalculation-required", reason: "source-provenance-missing", message: "Neu rechnen." } }],
      block: [],
      pricing: [],
    });
    expect(recalc.outcome).toEqual({ kind: "recalculation-required", message: "Neu rechnen." });
    expect(recalc.calls).toHaveLength(1);
  });

  it("retries network errors and 5xx with growing waits, then gives up with the server message", async () => {
    const recovered = await run({
      start: [{ network: true }, { status: 503, body: { message: FLOW_MESSAGES.unavailable } }, { body: { status: "started", reusedCompleted: true, progress: progress(range(1, 15), true) } }],
      block: [],
      pricing: [{ body: { status: "priced", report: REPORT, pricingId: PRICING } }],
    });
    expect(recovered.outcome.kind).toBe("report");
    expect(recovered.sleeps).toEqual([3, 6]);

    const failed = await run({
      start: [{ body: { status: "started", reusedCompleted: false, progress: progress([]) } }],
      block: Array.from({ length: 4 }, () => ({ status: 500, body: { message: FLOW_MESSAGES.failed } })),
      pricing: [],
    });
    expect(failed.outcome).toEqual({ kind: "error", message: FLOW_MESSAGES.failed });
    expect(failed.sleeps).toEqual([3, 6, 12]);
  });

  it("does not retry client errors", async () => {
    const { outcome, calls, sleeps } = await run({
      start: [{ status: 404, body: { message: FLOW_MESSAGES.notFound } }],
      block: [],
      pricing: [],
    });
    expect(outcome).toEqual({ kind: "error", message: FLOW_MESSAGES.notFound });
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });
});
