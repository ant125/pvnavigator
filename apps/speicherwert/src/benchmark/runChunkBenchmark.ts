/**
 * Five-year-block benchmark (bench branch only, never production).
 *
 * Runs the unchanged @speicherwert/store `runJobChunk` — PV decode with
 * checksum, scenario preparation, operating-year simulation, ledger
 * validation and gzip encoding of every ledger year — against an in-memory
 * stand-in for the four database RPCs a chunk uses. No database credentials,
 * no network: the job and the stored source PV come from the bundled fixture.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { runJobChunk, type SpeicherwertJobSummary, type SpeicherwertServerContext } from "@speicherwert/store";
import fixtureJson from "./combinedFixture.json";

type Fixture = {
  format: string;
  case: string;
  b7SingleRunResultSha256: string;
  job: SpeicherwertJobSummary;
  pvRow: Record<string, unknown>;
};
const fixture = fixtureJson as unknown as Fixture;

export const BENCHMARK_WINDOWS: Record<string, number[]> = {
  "1-5": [1, 2, 3, 4, 5],
  "6-10": [6, 7, 8, 9, 10],
  "11-15": [11, 12, 13, 14, 15],
};

/** Per process (function instance): distinguishes cold from warm invocations. */
const INSTANCE = { id: randomUUID(), startedAt: new Date().toISOString(), invocations: 0 };

type StoredPart = { operatingYear: number | null; contentSha256: string; payloadBase64: string; sha256: string };

function inMemoryContext(job: SpeicherwertJobSummary, pvRow: Record<string, unknown>, parts: StoredPart[]): SpeicherwertServerContext {
  const client = {
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      switch (fn) {
        case "load_speicherwert_job":
          if (args.p_job_id !== job.job_id) return { data: null, error: { message: "PVN_SPEICHERWERT_NOT_FOUND" } };
          return { data: structuredClone(job), error: null };
        case "load_calculation_pv_weather":
          if (args.p_calculation_id !== job.source_calculation_id) return { data: [], error: null };
          return { data: [pvRow], error: null };
        case "store_speicherwert_ledger_header":
        case "store_speicherwert_ledger_year":
          if (args.p_user_id !== "benchmark") return { data: null, error: { message: "PVN_SPEICHERWERT_FORBIDDEN" } };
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
  return { reader: client, writer: { client, userId: "benchmark" } };
}

function cgroupMemoryLimit(): string | null {
  for (const path of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      return readFileSync(path, "utf8").trim();
    } catch {
      // not available on this platform
    }
  }
  return null;
}

const MiB = 2 ** 20;

export type ChunkBenchmarkResult = Awaited<ReturnType<typeof runChunkBenchmark>>;

export async function runChunkBenchmark(window: string, options: { includePayloads?: boolean } = {}) {
  const years = BENCHMARK_WINDOWS[window];
  if (!years) throw new Error(`Unknown window ${window}`);
  INSTANCE.invocations += 1;
  const invocation = INSTANCE.invocations;
  const parts: StoredPart[] = [];
  const ctx = inMemoryContext(fixture.job, fixture.pvRow, parts);

  let rssPeak = process.memoryUsage().rss;
  const sampler = setInterval(() => {
    rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
  }, 25);
  const rssStart = process.memoryUsage().rss;
  const started = performance.now();
  let outcome;
  try {
    outcome = await runJobChunk(ctx, fixture.job.job_id, years, {
      onProgress: () => new Promise<void>((resolve) => setImmediate(resolve)),
    });
  } finally {
    clearInterval(sampler);
  }
  const wallMs = performance.now() - started;
  rssPeak = Math.max(rssPeak, process.memoryUsage().rss);

  const header = parts.find((p) => p.operatingYear === null);
  const yearHashes = outcome.years.map((y) => ({ operatingYear: y.operatingYear, contentSha256: y.contentSha256 }));
  const blockSha256 = createHash("sha256")
    .update(JSON.stringify({ header: header?.contentSha256, years: yearHashes }))
    .digest("hex");
  const validation = outcome.validation as unknown as Record<string, unknown>;
  const cpuList = cpus();

  return {
    window,
    operatingYears: years,
    wallMs: Math.round(wallMs),
    memory: {
      rssStartMiB: Math.round(rssStart / MiB),
      rssPeakSampledMiB: Math.round(rssPeak / MiB),
      maxRssProcessMiB: Math.round((process.resourceUsage().maxRSS * 1024) / MiB),
      heapUsedEndMiB: Math.round(process.memoryUsage().heapUsed / MiB),
    },
    hashes: {
      blockSha256,
      headerContentSha256: header?.contentSha256 ?? null,
      years: yearHashes,
    },
    validation: { status: validation.status, rowsChecked: validation.rowsChecked },
    fixture: { format: fixture.format, pvSha256: fixture.job.pv_sha256 },
    runtime: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: cpuList[0]?.model ?? null,
      cpuCount: cpuList.length,
      totalMemMiB: Math.round(totalmem() / MiB),
      cgroupMemoryMax: cgroupMemoryLimit(),
      region: process.env.VERCEL_REGION ?? null,
    },
    instance: {
      id: INSTANCE.id,
      startedAt: INSTANCE.startedAt,
      invocation,
      uptimeS: Math.round(process.uptime()),
    },
    payloads: options.includePayloads ? parts.map(({ operatingYear, payloadBase64, sha256 }) => ({ operatingYear, sha256, payloadBase64 })) : undefined,
  };
}
