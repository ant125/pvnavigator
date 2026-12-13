/**
 * B7 chunk runner: one operating-year window per process (one "request").
 *
 *   npx vite-node research/speicherwert-benchmark/chunk.ts -- <scenario> <first> <last> <outDir>
 *   npx vite-node research/speicherwert-benchmark/chunk.ts -- merge <outDir> <expectedSha256>
 *
 * Uses the fixed PVGIS responses (replay). The merge step recombines all
 * chunk files with mergeOperatingYearResults and compares the SHA-256 of the
 * merged result with the single-request run.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  mergeOperatingYearResults,
  prepareScenario,
  simulateOperatingYears,
  type OperatingYearSimulationResult,
} from "../../packages/energy-simulation/src/index";
import { HOUSEHOLD_LOAD_PIPELINE, scenarioByName } from "./scenarios";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "pvgis-fixtures");
const fixtureIndex: Record<string, string> = JSON.parse(readFileSync(join(FIXTURES, "index.json"), "utf8"));
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const file = fixtureIndex[url];
  if (!file) throw new Error(`replay: no fixture for ${url}`);
  return new Response(gunzipSync(readFileSync(join(FIXTURES, file))).toString("utf8"), { status: 200 });
}) as typeof fetch;

const args = process.argv.slice(2).filter((a) => a !== "--");

async function runChunk(name: string, first: number, last: number, outDir: string) {
  const scenario = scenarioByName(name);
  const t0 = performance.now();
  const prepared = await prepareScenario({
    ...scenario.input,
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE,
    pvgisRoofFetchConcurrency: PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  });
  const t1 = performance.now();
  const operatingYears = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const result = await simulateOperatingYears(prepared, {
    backupReserveKwh: scenario.backupReserveKwh,
    operatingYears,
  });
  const t2 = performance.now();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `chunk-${String(first).padStart(2, "0")}.json`), JSON.stringify(result));
  console.log(
    JSON.stringify({
      scenario: name,
      window: `${first}-${last}`,
      prepareMs: Math.round(t1 - t0),
      simulateAndLedgerMs: Math.round(t2 - t1),
      totalMs: Math.round(t2 - t0),
      maxRssMiB: Math.round((process.resourceUsage().maxRSS * 1024) / 2 ** 20),
    }),
  );
}

function merge(outDir: string, expected: string) {
  const files = readdirSync(outDir).filter((f) => f.startsWith("chunk-")).sort();
  const parts = files.map(
    (f) => JSON.parse(readFileSync(join(outDir, f), "utf8")) as OperatingYearSimulationResult,
  );
  const merged = mergeOperatingYearResults(parts);
  const hash = createHash("sha256").update(JSON.stringify(merged)).digest("hex");
  console.log(JSON.stringify({ chunks: files.length, mergedSha256: hash, expectedSha256: expected, identical: hash === expected }));
  if (hash !== expected) process.exit(2);
}

if (args[0] === "merge") {
  merge(args[1], args[2]);
} else {
  runChunk(args[0], Number(args[1]), Number(args[2]), args[3]).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
