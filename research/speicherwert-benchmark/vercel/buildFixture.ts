/**
 * Builds the bundled reference fixture for the Vercel five-year-block benchmark
 * (B7 "combined" case, storage-first EV) from the local PVGIS replay archive.
 *
 *   npx vite-node research/speicherwert-benchmark/vercel/buildFixture.ts -- <pvgis-fixtures-dir>
 *
 * The fixture holds exactly what a Speicherwert chunk reads from the database:
 * the frozen job summary (job input built by @speicherwert/store's buildJobInput)
 * and the stored source PV row in the format SPEICHERGRENZE writes
 * (encodePvWeather of the 15 captured weather-year series). No personal data:
 * the location is the generic B7 reference point (Munich city centre).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { DEFAULT_MULTI_YEAR_YEARS, DEFAULT_WEATHER_DATABASE } from "../../../packages/pv-core/src/index";
import { PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT, prepareScenario } from "../../../packages/energy-simulation/src/index";
import { encodePvWeather } from "../../../packages/energy-simulation/src/pvWeather/index";
import { buildJobInput, type SpeicherwertJobSummary } from "../../../packages/speicherwert-store/src/index";
import { HOUSEHOLD_LOAD_PIPELINE, scenarioByName } from "../scenarios";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../../apps/speicherwert/src/benchmark/combinedFixture.json");
const fixturesDir = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!fixturesDir) throw new Error("usage: buildFixture.ts -- <pvgis-fixtures-dir>");

const index: Record<string, string> = JSON.parse(readFileSync(join(fixturesDir, "index.json"), "utf8"));
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const file = index[url];
  if (!file) throw new Error(`replay: no fixture for ${url}`);
  return new Response(gunzipSync(readFileSync(join(fixturesDir, file))).toString("utf8"), { status: 200 });
}) as typeof fetch;

const combined = scenarioByName("combined");
const scenario = await prepareScenario({
  ...combined.input,
  householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE,
  pvgisRoofFetchConcurrency: PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
});
for (const year of scenario.years) await scenario.getPvForYear(year);
if (scenario.years.join() !== DEFAULT_MULTI_YEAR_YEARS.join()) throw new Error("unexpected weather years");

const encoded = encodePvWeather({
  weatherDatabase: DEFAULT_WEATHER_DATABASE,
  latitude: scenario.latitude,
  longitude: scenario.longitude,
  surfaceCount: scenario.pvSurfaces.length,
  seriesByYear: scenario.capturedPvByYear,
});

// Stored SPEICHERGRENZE input shape (JSON), as the calculate route saves it.
const sourceInput = JSON.parse(
  JSON.stringify({
    annualConsumptionKWh: combined.input.annualConsumptionKWh,
    pvSystemKwP: combined.input.pvSystemKwP,
    tiltDeg: combined.input.tiltDeg,
    azimuthDeg: combined.input.azimuthDeg,
    pvSurfaces: combined.input.pvSurfaces,
    heatPumpEnabled: combined.input.heatPumpEnabled,
    heatPumpConsumptionKWh: combined.input.heatPumpConsumptionKWh,
    heatPumpTechnology: combined.input.heatPumpTechnology,
    heatPumpDhwService: combined.input.heatPumpDhwService,
    ev: combined.input.ev,
    backupReserveKwh: combined.backupReserveKwh,
  }),
);
const sourceCalculationId = "00000000-0000-4000-8000-0000000000b7";
const jobInput = buildJobInput({
  source: {
    id: sourceCalculationId,
    input: sourceInput,
    result_snapshot: { householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE },
    result_schema_version: "speicher-grenze-result/v3",
    battery_model_version: "1.2.0",
  },
  latitude: scenario.latitude,
  longitude: scenario.longitude,
  locationProvenance: "source-pv-weather",
  pv: { source: "source-calculation", sha256: encoded.sha256 },
});

const job: SpeicherwertJobSummary = {
  job_id: "00000000-0000-4000-8000-00000000b7b7",
  status: "pending",
  source_calculation_id: sourceCalculationId,
  job_input: jobInput,
  job_input_sha256: "",
  source_ev_first: false,
  source_zero_storage_baseline_version: null,
  source_input: sourceInput,
  source_household_load_pipeline: HOUSEHOLD_LOAD_PIPELINE,
  battery_model_version: jobInput.simulation.batteryModelVersion,
  zero_storage_baseline_version: jobInput.simulation.zeroStorageBaselineVersion,
  pv_source: "source-calculation",
  pv_sha256: encoded.sha256,
  header_content_sha256: null,
  ledger_years: [],
  ledger_sha256: null,
  validation: null,
};

const fixture = {
  format: "speicherwert-vercel-chunk-benchmark-fixture/v1",
  case: "B7 combined: 3 roofs 6/3/3 kWp (S/E/W, 35°), Luft/Wasser 4000 kWh, storage-first EV commuter, 5000 kWh household, reserve 1 kWh, Munich 48.1374/11.5755",
  b7SingleRunResultSha256: "72b23e892905ccc22819db6982475fa28b5ad56b2d2ea1aca37a551b3497e484",
  job,
  pvRow: {
    format_version: encoded.formatVersion,
    payload_base64: encoded.bytes.toString("base64"),
    sha256: encoded.sha256,
    uncompressed_bytes: encoded.uncompressedBytes,
    compressed_bytes: encoded.bytes.length,
  },
};
writeFileSync(OUT, JSON.stringify(fixture));
console.log(JSON.stringify({ out: OUT, pvSha256: encoded.sha256, compressedBytes: encoded.bytes.length, uncompressedBytes: encoded.uncompressedBytes, capacities: jobInput.simulation.nominalCapacitiesKwh.length }));
