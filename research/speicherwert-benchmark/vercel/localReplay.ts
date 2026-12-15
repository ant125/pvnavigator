/**
 * Local replay of the Vercel five-year-block benchmark with the same bundled
 * fixture and the same function the Preview endpoint runs.
 *
 *   npx vite-node research/speicherwert-benchmark/vercel/localReplay.ts -- <window> <runs> [out.jsonl]
 *   npx vite-node research/speicherwert-benchmark/vercel/localReplay.ts -- b7
 *
 * `<window>` is 1-5, 6-10 or 11-15; runs execute in one process (first = cold
 * process, then warm repeats), like invocations on one function instance.
 * `b7` runs all 15 operating years once from the fixture PV and checks the
 * SHA-256 of JSON.stringify(result) against the B7 single-run reference
 * (PVGIS replay path), i.e. that the stored-PV fixture reproduces B7 exactly.
 */
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { prepareScenario, simulateOperatingYears } from "@energy-simulation/core";
import { loadJobPvDocument, scenarioInputFromJob, type SpeicherwertJobSummary } from "@speicherwert/store";
import { runChunkBenchmark } from "../../../apps/speicherwert/src/benchmark/runChunkBenchmark";
import fixture from "../../../apps/speicherwert/src/benchmark/combinedFixture.json";

const args = process.argv.slice(2).filter((a) => a !== "--");

if (args[0] === "b7") {
  const job = fixture.job as unknown as SpeicherwertJobSummary;
  const reader = { rpc: async () => ({ data: [fixture.pvRow], error: null }) };
  const doc = await loadJobPvDocument(reader, job);
  const started = performance.now();
  const scenario = await prepareScenario(scenarioInputFromJob(job.job_input, (y) => doc.seriesByYear[y]));
  const result = await simulateOperatingYears(scenario, {
    nominalCapacitiesKwh: job.job_input.simulation.nominalCapacitiesKwh,
    backupReserveKwh: job.job_input.simulation.backupReserveKwh,
  });
  const sha = createHash("sha256").update(JSON.stringify(result)).digest("hex");
  console.log(JSON.stringify({
    node: process.version,
    fullRunMs: Math.round(performance.now() - started),
    resultSha256: sha,
    b7Reference: fixture.b7SingleRunResultSha256,
    identicalToB7: sha === fixture.b7SingleRunResultSha256,
  }));
  process.exit(sha === fixture.b7SingleRunResultSha256 ? 0 : 2);
}

const [window, runsArg, out] = args;
const runs = Number(runsArg ?? "4");
for (let i = 0; i < runs; i++) {
  const r = await runChunkBenchmark(window);
  const line = {
    source: "local",
    window: r.window,
    run: i + 1,
    wallMs: r.wallMs,
    rssPeakSampledMiB: r.memory.rssPeakSampledMiB,
    maxRssProcessMiB: r.memory.maxRssProcessMiB,
    blockSha256: r.hashes.blockSha256,
    validation: r.validation.status,
    node: r.runtime.node,
    cpu: r.runtime.cpuModel,
    instance: r.instance.invocation,
  };
  console.log(JSON.stringify(line));
  if (out) appendFileSync(out, JSON.stringify({ ...line, hashes: r.hashes }) + "\n");
}
