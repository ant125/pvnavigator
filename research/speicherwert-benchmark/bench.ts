/**
 * B7 benchmark runner: one scenario per process (cold JIT, clean peak RSS).
 *
 *   npx vite-node research/speicherwert-benchmark/bench.ts -- <scenario> <replay|live|record> [label]
 *
 * replay: fixed PVGIS responses from pvgis-fixtures/ (unknown URL → error).
 * live:   real PVGIS; fetch time reported separately.
 * record: live + store every response for later replay.
 *
 * Prints one JSON line and appends it to results.jsonl.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  prepareScenario,
  simulateOperatingYears,
} from "../../packages/energy-simulation/src/index";
import { HOUSEHOLD_LOAD_PIPELINE, scenarioByName } from "./scenarios";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "pvgis-fixtures");
const INDEX = join(FIXTURES, "index.json");

const args = process.argv.slice(2).filter((a) => a !== "--");
const [scenarioName, mode, label = ""] = args;
if (!scenarioName || !["replay", "live", "record"].includes(mode)) {
  throw new Error("usage: bench.ts <scenario> <replay|live|record> [label]");
}

type FixtureIndex = Record<string, string>;
const fixtureIndex: FixtureIndex = existsSync(INDEX)
  ? JSON.parse(readFileSync(INDEX, "utf8"))
  : {};

const fetchLog: Array<{ ms: number; bytes: number }> = [];
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (mode === "replay") {
    const file = fixtureIndex[url];
    if (!file) throw new Error(`replay: no fixture for ${url}`);
    const body = gunzipSync(readFileSync(join(FIXTURES, file))).toString("utf8");
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  }
  const t0 = performance.now();
  const response = await realFetch(input, init);
  const body = await response.text(); // include download in fetch time
  const ms = performance.now() - t0;
  fetchLog.push({ ms, bytes: Buffer.byteLength(body) });
  if (mode === "record" && response.ok) {
    mkdirSync(FIXTURES, { recursive: true });
    const file = `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.json.gz`;
    writeFileSync(join(FIXTURES, file), gzipSync(body));
    fixtureIndex[url] = file;
    writeFileSync(INDEX, JSON.stringify(fixtureIndex, null, 2));
  }
  return new Response(body, { status: response.status, headers: response.headers });
}) as typeof fetch;

let peakRssBytes = 0;
let peakHeapBytes = 0;
function sampleMemory() {
  const m = process.memoryUsage();
  peakRssBytes = Math.max(peakRssBytes, m.rss);
  peakHeapBytes = Math.max(peakHeapBytes, m.heapUsed);
}

async function main() {
  const scenario = scenarioByName(scenarioName);
  const tStart = performance.now();
  sampleMemory();

  const scenarioPrepared = await prepareScenario({
    ...scenario.input,
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE,
    pvgisRoofFetchConcurrency: PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  });
  const tPrepared = performance.now();
  sampleMemory();

  const runMs: number[] = [];
  let tLast = performance.now();
  const result = await simulateOperatingYears(scenarioPrepared, {
    backupReserveKwh: scenario.backupReserveKwh,
    onProgress: () => {
      const now = performance.now();
      runMs.push(now - tLast);
      tLast = now;
      sampleMemory();
    },
  });
  const tSimulated = performance.now();
  sampleMemory();

  const hash = createHash("sha256").update(JSON.stringify(result)).digest("hex");
  const prepMs = tPrepared - tStart;
  const fetchMs = fetchLog.reduce((s, f) => s + f.ms, 0);
  const line = {
    scenario: scenarioName,
    mode,
    label,
    at: new Date().toISOString(),
    machine: { cpu: cpus()[0]?.model, cores: cpus().length, memGiB: totalmem() / 2 ** 30, node: process.version },
    workload: {
      capacities: result.nominalCapacitiesKwh.length,
      operatingYears: result.operatingYears.length,
      weatherYears: result.weatherYears.length,
      batteryYearSimulations:
        result.nominalCapacitiesKwh.length * result.operatingYears.length * result.weatherYears.length,
      kernelRuns: runMs.length,
      zeroStorageBaselineVersion: result.zeroStorageBaselineVersion ?? null,
      reserveCoveredRows: result.results.filter((r) => r.reserveCoversCapacity).length,
    },
    timingsMs: {
      prepareScenario: round(prepMs),
      pvgisFetch: mode === "replay" ? null : round(fetchMs),
      prepareWithoutFetch: mode === "replay" ? round(prepMs) : round(prepMs - fetchMs),
      simulateAndLedger: round(tSimulated - tPrepared),
      total: round(tSimulated - tStart),
      kernelRunMin: round(Math.min(...runMs)),
      kernelRunMax: round(Math.max(...runMs)),
      perOperatingYear: round((tSimulated - tPrepared) / result.operatingYears.length),
    },
    pvgisRequests: fetchLog.length,
    pvgisBytes: fetchLog.reduce((s, f) => s + f.bytes, 0),
    memory: {
      peakRssMiB: round(peakRssBytes / 2 ** 20),
      maxRssMiB: round((process.resourceUsage().maxRSS * 1024) / 2 ** 20),
      peakHeapUsedMiB: round(peakHeapBytes / 2 ** 20),
    },
    resultSha256: hash,
    sample: {
      baselineMeanImportKwh: round(result.baseline.mean.gridImportKwh),
      c10t1AvoidedImportKwh: round(result.results.find((r) => r.nominalCapacityKwh === 10 && r.operatingYear === 1)!.mean.avoidedImportKwh),
      c10t15AvoidedImportKwh: round(result.results.find((r) => r.nominalCapacityKwh === 10 && r.operatingYear === 15)!.mean.avoidedImportKwh),
    },
  };
  const json = JSON.stringify(line);
  console.log(json);
  appendFileSync(join(HERE, "results.jsonl"), json + "\n");
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
