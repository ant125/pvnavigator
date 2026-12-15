/**
 * Worker-thread block benchmark (bench branch only, never production).
 *
 * Runs the real B11 block path — `runNextJobBlock` from @speicherwert/store
 * with `processWorkerBlockComputer()`, the same worker computer, bundled
 * worker file and entry point the block route `/api/jobs/[jobId]/block` uses —
 * against an in-memory stand-in for the database RPCs of one block (load job,
 * load source PV, acquire/renew/release lease, store header and years). No
 * database credentials, no network: job and stored source PV come from the
 * bundled B7 combined-case fixture.
 *
 * `mode=inline` runs the same path with the inline computer (pre-worker
 * reference on the same deployment).
 */
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { monitorEventLoopDelay } from "node:perf_hooks";

import {
  inlineBlockComputer,
  resolveSimulationBuildId,
  runNextJobBlock,
  type SpeicherwertJobSummary,
  type SpeicherwertServerContext,
} from "@speicherwert/store";

import { processWorkerBlockComputer } from "@/server/blockWorker/workerBlockComputer";

import fixtureJson from "./combinedFixture.json";

type Fixture = { format: string; case: string; job: SpeicherwertJobSummary; pvRow: Record<string, unknown> };
const fixture = fixtureJson as unknown as Fixture;

export const BENCHMARK_WINDOWS: Record<string, number[]> = {
  "1-5": [1, 2, 3, 4, 5],
  "6-10": [6, 7, 8, 9, 10],
  "11-15": [11, 12, 13, 14, 15],
};

type Instance = { id: string; startedAt: string; invocations: number; activeBlock: string | null };
const INSTANCE_KEY = Symbol.for("pvnavigator.speicherwert.benchmarkInstance");
/** Per process (function instance): distinguishes cold from warm invocations. */
export function benchmarkInstance(): Instance {
  const store = globalThis as unknown as Record<symbol, Instance | undefined>;
  return (store[INSTANCE_KEY] ??= { id: randomUUID(), startedAt: new Date().toISOString(), invocations: 0, activeBlock: null });
}

type StoredPart = { operatingYear: number | null; contentSha256: string; payloadBase64: string; sha256: string };
type RpcLog = { renewals: number; releases: number; acquired: number[] | null };

const USER_ID = "benchmark";

function inMemoryContext(
  buildId: string,
  window: number[],
  parts: StoredPart[],
  rpcLog: RpcLog,
): SpeicherwertServerContext {
  const job: SpeicherwertJobSummary = {
    ...structuredClone(fixture.job),
    status: "pending",
    simulation_build_id: buildId,
    job_input: {
      ...structuredClone(fixture.job.job_input),
      simulation: { ...structuredClone(fixture.job.job_input.simulation), buildId },
    },
    ledger_years: [],
    block_lease_operating_years: null,
    block_lease_expires_at: null,
  };
  let token: string | null = null;
  const forbidden = { data: null, error: { message: "PVN_SPEICHERWERT_FORBIDDEN" } };
  const leaseLost = { data: null, error: { message: "PVN_SPEICHERWERT_LEASE_LOST" } };
  const client = {
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      switch (fn) {
        case "load_speicherwert_job":
          if (args.p_job_id !== job.job_id) return { data: null, error: { message: "PVN_SPEICHERWERT_NOT_FOUND" } };
          return {
            data: { ...structuredClone(job), ledger_years: parts.flatMap((p) => (p.operatingYear === null ? [] : [p.operatingYear])) },
            error: null,
          };
        case "load_calculation_pv_weather":
          if (args.p_calculation_id !== job.source_calculation_id) return { data: [], error: null };
          return { data: [fixture.pvRow], error: null };
        case "acquire_speicherwert_block":
          if (args.p_user_id !== USER_ID) return forbidden;
          if (args.p_simulation_build_id !== buildId) return { data: null, error: { message: "PVN_SPEICHERWERT_BUILD_CHANGED" } };
          token = args.p_block_token as string;
          rpcLog.acquired = window.slice();
          return { data: { status: "acquired", operating_years: window.slice(), taken_over: false }, error: null };
        case "renew_speicherwert_block":
          if (args.p_user_id !== USER_ID) return forbidden;
          if (args.p_block_token !== token) return leaseLost;
          rpcLog.renewals += 1;
          return { data: { status: "renewed" }, error: null };
        case "release_speicherwert_block":
          if (args.p_block_token === token) token = null;
          rpcLog.releases += 1;
          return { data: { status: "released" }, error: null };
        case "store_speicherwert_ledger_header":
        case "store_speicherwert_ledger_year":
          if (args.p_user_id !== USER_ID) return forbidden;
          if (args.p_block_token !== token || args.p_simulation_build_id !== buildId) return leaseLost;
          parts.push({
            operatingYear: fn === "store_speicherwert_ledger_year" ? (args.p_operating_year as number) : null,
            contentSha256: args.p_content_sha256 as string,
            payloadBase64: args.p_payload_base64 as string,
            sha256: args.p_sha256 as string,
          });
          return { data: { status: "stored" }, error: null };
        default:
          return { data: null, error: { message: `benchmark stub: unexpected RPC ${fn}` } };
      }
    },
  };
  return { reader: client, writer: { client, userId: USER_ID }, simulationBuildId: buildId } as SpeicherwertServerContext;
}

function readFirst(paths: string[]): string | null {
  for (const path of paths) {
    try {
      return readFileSync(path, "utf8").trim();
    } catch {
      // not available on this platform
    }
  }
  return null;
}

const cgroupMemoryMax = () => readFirst(["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]);
const cgroupMemoryPeak = () => readFirst(["/sys/fs/cgroup/memory.peak", "/sys/fs/cgroup/memory/memory.max_usage_in_bytes"]);

/** Worker files Next.js copied next to the server chunks (informational; the run itself proves the spawn). */
function bundledWorkerAssets(): { dir: string; files: string[] } {
  const parts = [process.cwd(), ".next", "server", "assets"];
  const dir = parts.join("/");
  try {
    return { dir, files: readdirSync(dir).filter((f) => f.startsWith("block-worker")) };
  } catch (caught) {
    return { dir, files: [`unreadable: ${(caught as Error).message}`] };
  }
}

const MiB = 2 ** 20;
const WORKER_LOG_PREFIX = "[speicherwert] block worker ";

export function pingPayload() {
  const instance = benchmarkInstance();
  return {
    ping: true,
    instance: { id: instance.id, startedAt: instance.startedAt, activeBlock: instance.activeBlock },
    at: new Date().toISOString(),
    uptimeS: Math.round(process.uptime()),
  };
}

export async function runWorkerBlockBenchmark(
  window: string,
  options: { includePayloads?: boolean; mode?: "worker" | "inline" } = {},
) {
  const years = BENCHMARK_WINDOWS[window];
  if (!years) throw new Error(`Unknown window ${window}`);
  const mode = options.mode ?? "worker";
  const instance = benchmarkInstance();
  instance.invocations += 1;
  const invocation = instance.invocations;
  const buildId = resolveSimulationBuildId();
  const parts: StoredPart[] = [];
  const rpcLog: RpcLog = { renewals: 0, releases: 0, acquired: null };
  const ctx = inMemoryContext(buildId, years, parts, rpcLog);

  // Worker log lines of the real computer (also printed as usual).
  const workerEvents: Array<Record<string, unknown>> = [];
  const capture = (original: (...args: unknown[]) => void) =>
    (...args: unknown[]) => {
      const first = args[0];
      if (typeof first === "string" && first.startsWith(WORKER_LOG_PREFIX)) {
        try {
          workerEvents.push(JSON.parse(first.slice(WORKER_LOG_PREFIX.length)));
        } catch {
          workerEvents.push({ raw: first });
        }
      }
      original(...args);
    };
  const originalInfo = console.info;
  const originalError = console.error;
  console.info = capture(originalInfo.bind(console));
  console.error = capture(originalError.bind(console));

  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  const cgroupPeakBefore = cgroupMemoryPeak();
  let rssPeak = process.memoryUsage().rss;
  const sampler = setInterval(() => {
    rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
  }, 25);
  const rssStart = process.memoryUsage().rss;
  let progressEvents = 0;
  instance.activeBlock = `${window}:${mode}`;
  loopDelay.enable();
  const started = performance.now();
  let outcome;
  try {
    outcome = await runNextJobBlock(ctx, fixture.job.job_id, {
      compute: mode === "worker" ? processWorkerBlockComputer() : inlineBlockComputer,
      onProgress: () => {
        progressEvents += 1;
      },
    });
  } finally {
    loopDelay.disable();
    clearInterval(sampler);
    instance.activeBlock = null;
    console.info = originalInfo;
    console.error = originalError;
  }
  const wallMs = performance.now() - started;
  rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
  if (outcome.status !== "block-stored") {
    throw new Error(`Unexpected block outcome ${outcome.status}`);
  }

  const header = parts.find((p) => p.operatingYear === null);
  const yearHashes = outcome.years.map((y) => ({ operatingYear: y.operatingYear, contentSha256: y.contentSha256 }));
  const blockSha256 = createHash("sha256")
    .update(JSON.stringify({ header: header?.contentSha256, years: yearHashes }))
    .digest("hex");
  const validation = outcome.validation as unknown as Record<string, unknown>;
  const cpuList = cpus();

  return {
    window,
    mode,
    operatingYears: years,
    wallMs: Math.round(wallMs),
    simulationBuildId: buildId,
    vercelDeploymentId: process.env.VERCEL_DEPLOYMENT_ID ?? null,
    vercelEnv: process.env.VERCEL_ENV ?? null,
    gitCommitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    memory: {
      note: "RSS is process-wide (main thread + worker thread)",
      rssStartMiB: Math.round(rssStart / MiB),
      rssPeakSampledMiB: Math.round(rssPeak / MiB),
      maxRssProcessMiB: Math.round((process.resourceUsage().maxRSS * 1024) / MiB),
      heapUsedEndMiB: Math.round(process.memoryUsage().heapUsed / MiB),
      cgroupPeakBefore,
      cgroupPeakAfter: cgroupMemoryPeak(),
    },
    mainThreadEventLoopDelayMs: {
      // samples = 0: the loop never turned during the block (inline mode).
      samples: loopDelay.count,
      max: Math.round(loopDelay.max / 1e6),
      p99: Math.round(loopDelay.percentile(99) / 1e6),
      mean: Math.round(loopDelay.mean / 1e6),
    },
    lease: { acquired: rpcLog.acquired, renewals: rpcLog.renewals, releases: rpcLog.releases, progressEvents },
    workerEvents,
    workerAssets: bundledWorkerAssets(),
    hashes: { blockSha256, headerContentSha256: header?.contentSha256 ?? null, years: yearHashes },
    validation: { status: validation.status, rowsChecked: validation.rowsChecked },
    fixture: { format: fixture.format, pvSha256: fixture.job.pv_sha256 },
    runtime: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: cpuList[0]?.model ?? null,
      cpuCount: cpuList.length,
      totalMemMiB: Math.round(totalmem() / MiB),
      cgroupMemoryMax: cgroupMemoryMax(),
      region: process.env.VERCEL_REGION ?? null,
    },
    instance: { id: instance.id, startedAt: instance.startedAt, invocation, uptimeS: Math.round(process.uptime()) },
    payloads: options.includePayloads
      ? parts.map(({ operatingYear, payloadBase64, sha256 }) => ({ operatingYear, sha256, payloadBase64 }))
      : undefined,
  };
}
