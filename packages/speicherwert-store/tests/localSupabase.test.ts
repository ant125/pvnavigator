/**
 * Speicherwert persistence through the local Supabase API (B9 + B11 server groundwork).
 *
 * Requires `supabase start` (127.0.0.1:54321, migrations 20261213120000,
 * 20261214120000 and 20261215120000 applied) and the local `supabase_db_pvnavigator-local` container; refuses
 * any other URL. The local service-role key is read from
 * `supabase status -o env` (never printed). Two throwaway users
 * (@example.com) are created and removed; calculations of other users are
 * guarded by a checksum.
 *
 * Covers: trust boundary (browser JWT / anon cannot execute the write RPCs;
 * the service-role writer is bound to the session-verified user), source
 * provenance (valid source, owner edits before job creation, missing record;
 * robustness renewal is covered in supabase/tests/calculation_provenance.sql), TS/DB
 * source-compatibility parity, required source PV (recalculation-required
 * when missing), concurrent ledger writes and conflict refusal under a block
 * lease, sequential blocks, duplicate requests (busy: job block active /
 * instance busy), simulation build change (restart-required without writes,
 * restart creates or resumes the job of the current build), recovery after
 * interrupted requests (in-process failure, killed request, partial store),
 * lease renewal, lease fence (an expired holder cannot write; it re-validates
 * only without takeover), completed-job reuse across builds (and no reuse
 * for changed inputs, model parameters or unfinished jobs), server readiness,
 * incomplete jobs, finalization, exact round trip against a
 * single in-process run, repricing of completed jobs by another build,
 * EV-first baseline marker, owner isolation and cascade on source deletion.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assessSourceReuseV1,
  prepareScenario,
  simulateOperatingYears,
  type OperatingYearSimulationResult,
} from "@energy-simulation/core";
import { encodePvWeather } from "@energy-simulation/core/pvWeather";
import { calculateStorageBenefitScenarios } from "@energy-economics/core";
import { BATTERY_MODEL_VERSION, DEFAULT_MULTI_YEAR_YEARS, DEFAULT_WEATHER_DATABASE } from "@pv-core/calculations";

import {
  assessSourceCalculations,
  buildJobInput,
  callRpc,
  callWrite,
  canonicalJson,
  checkSourceProvenance,
  checkSpeicherwertReadiness,
  compareAcrossBuilds,
  computeLedgerBlock,
  createHeavySimulationSlot,
  createSpeicherwertJob,
  createSpeicherwertServerContext,
  encodeJsonPayload,
  finalizeJob,
  jobChunkWindows,
  ledgerManifestSha256,
  loadCompletedLedger,
  loadPricings,
  loadStoredPricedJob,
  PAYLOAD_CAPS,
  priceCompletedJob,
  repricingRecalculationReason,
  rpcCreateJob,
  rpcLoadJob,
  rpcLoadLedger,
  rpcLoadPricings,
  RESTART_REQUIRED_MESSAGE,
  runNextJobBlock,
  scenarioInputFromJob,
  sha256Hex,
  SpeicherwertStoreError,
  type CreateJobResult,
  type HeavySimulationSlot,
  type NextBlockResult,
  type RunBlockOptions,
  type SessionClient,
  type SourceCalculationRow,
  type SpeicherwertJobSummary,
  type SpeicherwertRpcClient,
  type SpeicherwertServerContext,
} from "../src/index";
import { EV_FIRST_INPUT, seasonalPv, storedInput, yieldToEventLoop } from "./fixtures";

const exec = promisify(execFile);
const ENV_FILE = fileURLToPath(new URL("../../../apps/speicher-physik/.env.development.local", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const LOCAL_API_URL = "http://127.0.0.1:54321";
const LAT = 48.14;
const LON = 11.58;
const CAPS = [3, 6, 10];
const PIPELINE = "h25-dynamized-v1";
/** Two simulation builds (e.g. two deployments). */
const BUILD_1 = "local:swst-build-1:node-test";
const BUILD_2 = "local:swst-build-2:node-test";
const BUILD_3 = "local:swst-build-3:node-test";

function localSupabase(): { url: string; anonKey: string } {
  const values = new Map<string, string>();
  for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    values.set(key, rest.join("=").trim().replace(/^"|"$/g, ""));
  }
  const url = values.get("NEXT_PUBLIC_SUPABASE_URL") ?? "";
  const anonKey = values.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") ?? "";
  if (!url.startsWith(LOCAL_API_URL) || anonKey.length < 20) {
    throw new Error("Speicherwert persistence test requires the local Supabase URL");
  }
  return { url, anonKey };
}

/** Local service-role key from the running local stack. Never logged. */
async function localServiceRoleKey(): Promise<string> {
  const { stdout } = await exec("supabase", ["status", "-o", "env"], { cwd: REPO_ROOT, timeout: 30_000 });
  const values = new Map<string, string>();
  for (const line of stdout.split("\n")) {
    const match = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim());
    if (match) values.set(match[1], match[2]);
  }
  const key = values.get("SERVICE_ROLE_KEY") ?? "";
  if (values.get("API_URL") !== LOCAL_API_URL || key.length < 20) {
    throw new Error("Speicherwert persistence test requires the local service-role key");
  }
  return key;
}

async function query(statement: string): Promise<string> {
  const { stdout } = await exec(
    "docker",
    ["exec", "-i", "supabase_db_pvnavigator-local", "psql", "-U", "postgres", "-d", "postgres",
      "-v", "ON_ERROR_STOP=1", "-tA", "-c", statement],
    { timeout: 30_000 },
  );
  return stdout.trim();
}

const CHECKSUM_SQL =
  "select count(*)::text || ' ' || md5(coalesce(string_agg(c.id::text || '|' || c.updated_at::text || '|' || md5(c.result_snapshot::text), ',' order by c.id), '')) from public.calculations c left join auth.users u on u.id = c.user_id where u.email is null or u.email not like '%@example.com';";

function rpcClient(client: SupabaseClient, log?: string[]): SpeicherwertRpcClient {
  return {
    rpc: (fn, args) => {
      log?.push(fn);
      return client.rpc(fn, args);
    },
  };
}

function sessionClient(client: SupabaseClient): SessionClient {
  return { ...rpcClient(client), auth: { getUser: () => client.auth.getUser() } };
}

/** Raw PostgREST error message of a direct RPC call ("OK" on success). */
async function rawRpcError(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<string> {
  const { error } = await client.rpc(fn, args);
  return error ? error.message : "OK";
}

function createdJob(result: CreateJobResult): SpeicherwertJobSummary {
  if (result.status === "recalculation-required") throw new Error(`unexpected recalculation-required: ${result.reason}`);
  return result.job;
}

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (caught) {
    if (caught instanceof SpeicherwertStoreError) return caught.code;
    return `THROW:${(caught as Error).name}`;
  }
  return "OK";
}

async function referenceRun(job: SpeicherwertJobSummary, pv: (year: number) => number[]): Promise<OperatingYearSimulationResult> {
  const scenario = await prepareScenario(scenarioInputFromJob(job.job_input, pv));
  return simulateOperatingYears(scenario, {
    nominalCapacitiesKwh: job.job_input.simulation.nominalCapacitiesKwh,
    backupReserveKwh: job.job_input.simulation.backupReserveKwh,
    onProgress: yieldToEventLoop,
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One block request as a separate server instance (own slot) unless a slot is given. */
function block(
  ctx: SpeicherwertServerContext,
  jobId: string,
  options: RunBlockOptions = {},
): Promise<NextBlockResult> {
  return runNextJobBlock(ctx, jobId, {
    slot: createHeavySimulationSlot(),
    ...options,
    onProgress: options.onProgress ?? yieldToEventLoop,
  });
}

/** Runs blocks until the job is complete; returns the statuses. */
async function runToCompletion(ctx: SpeicherwertServerContext, jobId: string): Promise<string[]> {
  const statuses: string[] = [];
  for (let i = 0; i < 4; i++) {
    const r = await block(ctx, jobId);
    statuses.push(r.status);
    if (r.status === "complete") return statuses;
    if (r.status !== "block-stored") throw new Error(`unexpected block result ${r.status}`);
  }
  throw new Error("job did not complete after 4 blocks");
}

/** Loads a v3 source must not carry; both gates answer "invalid". */
const INVALID_V3_LOADS: Record<string, unknown> = {
  evFirstNullLoad: null,
  evFirstTextLoad: "7200",
  evFirstZeroLoad: 0,
  evFirstNegativeLoad: -7200,
};

describe("Speicherwert persistence through the local Supabase API", () => {
  const stamp = crypto.randomUUID().slice(0, 8);
  const emailA = `swst-a-${stamp}@example.com`;
  const emailB = `swst-b-${stamp}@example.com`;
  let checksumBefore = "";
  let clientA: SupabaseClient;
  let clientB: SupabaseClient;
  let anon: SupabaseClient;
  let service: SupabaseClient;
  let a: SpeicherwertRpcClient;
  let b: SpeicherwertRpcClient;
  let ctxA: SpeicherwertServerContext;
  /** Same user and session as ctxA, running another simulation build. */
  let ctxA2: SpeicherwertServerContext;
  let ctxB: SpeicherwertServerContext;
  const sources: Record<string, SourceCalculationRow> = {};
  const sourcePvSha: Record<string, string> = {};
  let pvJob: SpeicherwertJobSummary;
  let pvJob2: SpeicherwertJobSummary;
  let fenceJob: SpeicherwertJobSummary;
  let conflictJob: SpeicherwertJobSummary;

  /** Row version, lease and ledger-row count of a job (to prove that nothing was written). */
  const jobState = (id: string) =>
    query(
      `select j.xmin::text || '|' || coalesce(j.block_lease_token::text, '-') || '|' || coalesce(j.header_content_sha256, '-')
              || '|' || (select count(*) from private.speicherwert_ledger_years where job_id = j.id)
         from private.speicherwert_jobs j where j.id = '${id}';`,
    );
  const leaseOf = (id: string) =>
    query(`select coalesce(array_to_string(block_lease_operating_years, ','), '-') from private.speicherwert_jobs where id = '${id}';`);

  function newClient(key?: string): SupabaseClient {
    const { url, anonKey } = localSupabase();
    return createClient(url, key ?? anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async function signUp(email: string): Promise<SupabaseClient> {
    const client = newClient();
    const created = await client.auth.signUp({ email, password: `Swst-${crypto.randomUUID()}` });
    if (created.error || !created.data.session) {
      throw new Error(created.error?.message ?? "local signup returned no session");
    }
    return client;
  }

  async function record(
    tag: string,
    fields: { input: Record<string, unknown>; snapshot: Record<string, unknown>; schema?: string; model?: string },
    storePv: boolean,
    provenance = true,
  ): Promise<void> {
    const recorded = (await callRpc(a, "record_completed_calculation", {
      p_address_key: `swst-${stamp}`,
      p_address_label: "Teststraße 1, 80331 München",
      p_calculation: {
        product_key: "speicher_grenze",
        name: `Speicherwert-Test ${tag}`,
        input: fields.input,
        result_snapshot: fields.snapshot,
        input_schema_version: "speicher-grenze-input/v1",
        result_schema_version: fields.schema ?? "speicher-grenze-result/v3",
        battery_model_version: fields.model ?? BATTERY_MODEL_VERSION,
      },
    })) as { calculation_id: string };
    const id = recorded.calculation_id;
    if (storePv) {
      // Same owner-scoped RPC SpeicherGrenze uses when it completes a calculation.
      const encoded = encodePvWeather({
        weatherDatabase: DEFAULT_WEATHER_DATABASE,
        latitude: LAT,
        longitude: LON,
        surfaceCount: 1,
        seriesByYear: Object.fromEntries(DEFAULT_MULTI_YEAR_YEARS.map((y) => [y, seasonalPv(y)])),
      });
      await callRpc(a, "store_calculation_pv_weather", {
        p_calculation_id: id,
        p_format_version: encoded.formatVersion,
        p_payload_base64: encoded.bytes.toString("base64"),
        p_sha256: encoded.sha256,
        p_uncompressed_bytes: encoded.uncompressedBytes,
      });
      sourcePvSha[tag] = encoded.sha256;
    }
    if (provenance) {
      // As the SPEICHERGRENZE server does after storing the calculation and PV:
      // service-role writer, session-verified owner, values it wrote itself.
      await callWrite(ctxA.writer, "record_calculation_provenance", {
        p_calculation_id: id,
        p_expected: {
          input: fields.input,
          result_snapshot: fields.snapshot,
          input_schema_version: "speicher-grenze-input/v1",
          result_schema_version: fields.schema ?? "speicher-grenze-result/v3",
          battery_model_version: fields.model ?? BATTERY_MODEL_VERSION,
          pv_weather_format: storePv ? "speicher-grenze-pv-weather/v1" : null,
          pv_weather_sha256: storePv ? sourcePvSha[tag] : null,
        },
      });
    }
    const { data, error } = await clientA
      .from("calculations")
      .select("id, product_key, input, result_snapshot, result_schema_version, battery_model_version")
      .eq("id", id)
      .single();
    if (error || !data) throw new Error(error?.message ?? "source row not readable");
    sources[tag] = data as SourceCalculationRow;
  }

  function jobInputFor(tag: string, capacities: number[] = [3]) {
    return buildJobInput({
      source: sources[tag],
      latitude: LAT,
      longitude: LON,
      locationProvenance: "source-pv-weather",
      pv: { source: "source-calculation", sha256: sourcePvSha[tag] ?? sha256Hex(`no-pv-${tag}`) },
      simulationBuildId: BUILD_1,
      nominalCapacitiesKwh: capacities,
    });
  }

  beforeAll(async () => {
    checksumBefore = await query(CHECKSUM_SQL);
    const applied = await query(
      "select count(*) from supabase_migrations.schema_migrations where version in ('20261213120000', '20261214120000', '20261215120000');",
    );
    if (applied !== "3") throw new Error("Speicherwert migrations are not applied locally");
    clientA = await signUp(emailA);
    clientB = await signUp(emailB);
    anon = newClient();
    service = newClient(await localServiceRoleKey());
    a = rpcClient(clientA);
    b = rpcClient(clientB);
    ctxA = await createSpeicherwertServerContext(sessionClient(clientA), rpcClient(service), { simulationBuildId: BUILD_1 });
    ctxA2 = { ...ctxA, simulationBuildId: BUILD_2 };
    ctxB = await createSpeicherwertServerContext(sessionClient(clientB), rpcClient(service), { simulationBuildId: BUILD_1 });

    const plainSnap = { householdLoadPipeline: PIPELINE, ev: { enabled: false } };
    const evInput = storedInput({ ev: EV_FIRST_INPUT });
    const evSnap = { householdLoadPipeline: PIPELINE, ev: { enabled: true, chargingStrategy: "pv-surplus" } };
    await record("plain", { input: storedInput(), snapshot: plainSnap }, false);
    await record("pv", { input: storedInput(), snapshot: plainSnap }, true);
    const v3Snap = (load: unknown) => ({
      ...evSnap,
      zero_storage_baseline_version: "zero-storage-baseline/v3",
      speicherGrenz: { averageLoadWithoutStorageKwhAnnual: load },
    });
    await record("evFirst", { input: evInput, snapshot: v3Snap(7200) }, true);
    await record("evFirstNoLoad", { input: evInput, snapshot: { ...evSnap, zero_storage_baseline_version: "zero-storage-baseline/v3" } }, true);
    for (const [tag, load] of Object.entries(INVALID_V3_LOADS)) {
      await record(tag, { input: evInput, snapshot: v3Snap(load) }, true);
    }
    await record("evFirstV2", { input: evInput, snapshot: { ...evSnap, zero_storage_baseline_version: "zero-storage-baseline/v2" } }, true);
    await record("storageFirst", {
      input: storedInput({ ev: { ...EV_FIRST_INPUT, phaseMode: "automatic", maxHomeChargePowerKw: 11 } }),
      snapshot: { householdLoadPipeline: PIPELINE, ev: { enabled: true, phaseMode: "automatic" } },
    }, false);
    await record("schemaV2", { input: storedInput(), snapshot: plainSnap, schema: "speicher-grenze-result/v2" }, true);
    await record("model110", { input: storedInput(), snapshot: plainSnap, model: "1.1.0" }, true);
    await record("legacy", { input: evInput, snapshot: evSnap }, true);
    await record("unknown", { input: evInput, snapshot: { ...evSnap, zero_storage_baseline_version: "zero-storage-baseline/v9" } }, true);
    await record("markerPlain", { input: storedInput(), snapshot: { ...plainSnap, zero_storage_baseline_version: "zero-storage-baseline/v2" } }, true);
    await record("evContra", { input: evInput, snapshot: { householdLoadPipeline: PIPELINE, ev: { enabled: false }, zero_storage_baseline_version: "zero-storage-baseline/v2" } }, true);
    await record("editInput", { input: storedInput(), snapshot: plainSnap }, true);
    await record("editSnapshot", { input: storedInput(), snapshot: plainSnap }, true);
    await record("pvReplaced", { input: storedInput(), snapshot: plainSnap }, true);
    await record("noProvenance", { input: storedInput(), snapshot: plainSnap }, true, false);
  }, 120_000);

  afterAll(async () => {
    for (const email of [emailA, emailB]) {
      if (!/^swst-[ab]-[0-9a-f]{8}@example\.com$/.test(email)) continue;
      await query(`delete from auth.users where email = '${email}';`);
    }
    const leftovers = await query(
      "select (select count(*) from private.speicherwert_jobs j left join auth.users u on u.id = j.user_id where u.id is null)" +
        " + (select count(*) from private.calculation_provenance p left join auth.users u on u.id = p.user_id where u.id is null);",
    );
    const checksumAfter = await query(CHECKSUM_SQL);
    if (leftovers !== "0") throw new Error("Speicherwert rows survived user deletion");
    if (checksumBefore && checksumAfter !== checksumBefore) {
      throw new Error("existing local calculations changed");
    }
  });

  it("applies the same source-compatibility rule in TS and in the database", async () => {
    const expectedTs: Record<string, string> = {
      plain: "reusable",
      pv: "reusable",
      evFirst: "reusable",
      evFirstNoLoad: "throws",
      ...Object.fromEntries(Object.keys(INVALID_V3_LOADS).map((tag) => [tag, "throws"])),
      evFirstV2: "legacy-ev-first-baseline",
      storageFirst: "reusable",
      schemaV2: "result-schema-version",
      model110: "battery-model-version",
      legacy: "legacy-ev-first-baseline",
      unknown: "throws",
      markerPlain: "throws",
      evContra: "throws",
    };
    const dbCode: Record<string, string> = {
      reusable: "OK",
      "result-schema-version": "PVN_SPEICHERWERT_SOURCE_SCHEMA",
      "battery-model-version": "PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL",
      "legacy-ev-first-baseline": "PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE",
      throws: "PVN_SPEICHERWERT_SOURCE_INVALID",
    };
    for (const [tag, expected] of Object.entries(expectedTs)) {
      let ts: string;
      try {
        const r = assessSourceReuseV1(sources[tag]);
        ts = r.status === "reusable" ? "reusable" : r.reason;
      } catch {
        ts = "throws";
      }
      expect(ts, tag).toBe(expected);
      // Gate first, then the v1 source-PV requirement.
      const db = ts === "reusable" && !sourcePvSha[tag] ? "PVN_SPEICHERWERT_SOURCE_PV_MISSING" : dbCode[ts];
      expect(await errorCode(rpcCreateJob(ctxA.writer, sources[tag].id, jobInputFor(tag))), tag).toBe(db);
      if (ts === "throws") {
        expect(await errorCode(createSpeicherwertJob(ctxA, sources[tag])), tag).toBe("THROW:ZeroStorageBaselineError");
      } else if (ts !== "reusable") {
        // The TS gate answers before any database write.
        const result = await createSpeicherwertJob(ctxA, sources[tag]);
        expect(result, tag).toMatchObject({ status: "recalculation-required", reason: ts });
      }
    }
  }, 60_000);

  it("refuses a new EV-first job when the server knows the baseline v3 migration is missing; other modes start", async () => {
    const limited = { ...ctxA, evFirstBaselineReady: false };
    const jobs = () =>
      query(`select count(*) from private.speicherwert_jobs where source_calculation_id = '${sources.evFirst.id}';`);
    const before = await jobs();
    expect(await errorCode(createSpeicherwertJob(limited, sources.evFirst))).toBe("EV_FIRST_UNAVAILABLE");
    expect(await jobs()).toBe(before);
    // An older EV-first source is still answered with its own reason.
    expect(await createSpeicherwertJob(limited, sources.evFirstV2)).toMatchObject({ reason: "legacy-ev-first-baseline" });
    expect(await createSpeicherwertJob(limited, sources.pv, { nominalCapacitiesKwh: [4] })).toMatchObject({ status: "created" });
  });

  it("returns recalculation-required when the source has no stored PV profile, without writing", async () => {
    const jobsOf = (id: string) => query(`select count(*) from private.speicherwert_jobs where source_calculation_id = '${id}';`);
    for (const tag of ["plain", "storageFirst"]) {
      const result = await createSpeicherwertJob(ctxA, sources[tag], { nominalCapacitiesKwh: CAPS });
      expect(result, tag).toEqual({
        status: "recalculation-required",
        reason: "source-pv-missing",
        message: expect.stringContaining("SPEICHERGRENZE"),
      });
      expect(await jobsOf(sources[tag].id), tag).toBe("0");
    }
    // Race: the reader still saw a profile, the database no longer has one → same result.
    const staleReader: SpeicherwertRpcClient = {
      rpc: (fn, args) =>
        fn === "load_calculation_pv_weather"
          ? clientA.rpc(fn, { p_calculation_id: sources.pv.id })
          : clientA.rpc(fn, args),
    };
    const raced = await createSpeicherwertJob({ ...ctxA, reader: staleReader }, sources.plain, { nominalCapacitiesKwh: CAPS });
    expect(raced).toMatchObject({ status: "recalculation-required", reason: "source-pv-missing" });
    expect(await jobsOf(sources.plain.id)).toBe("0");
  });

  it("pins the stored source PV; coordinates come from the PV document, never from the caller", async () => {
    const result = await createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: CAPS });
    expect(result.status).toBe("created");
    pvJob = createdJob(result);
    expect(pvJob.pv_source).toBe("source-calculation");
    expect(pvJob.pv_sha256).toBe(sourcePvSha.pv);
    expect(pvJob.job_input.scenario.locationProvenance).toBe("source-pv-weather");
    expect([pvJob.job_input.scenario.latitude, pvJob.job_input.scenario.longitude]).toEqual([LAT, LON]);
    expect(pvJob.status).toBe("pending");
    expect(pvJob.simulation_build_id).toBe(BUILD_1);
    expect(pvJob.job_input.simulation.buildId).toBe(BUILD_1);
    // Any other PV choice is refused by the database.
    const wrongSha = { ...jobInputFor("pv", CAPS), pv: { source: "source-calculation", sha256: sha256Hex("other") } };
    expect(await errorCode(rpcCreateJob(ctxA.writer, sources.pv.id, wrongSha as never))).toBe("PVN_SPEICHERWERT_PV_SOURCE");
    const jobFetch = { ...jobInputFor("pv", CAPS), pv: { source: "job-fetch" } };
    expect(await errorCode(rpcCreateJob(ctxA.writer, sources.pv.id, jobFetch as never))).toBe("PVN_SPEICHERWERT_PV_SOURCE");
  });

  describe("source provenance", () => {
    const jobsOf = (id: string) =>
      query(`select count(*) from private.speicherwert_jobs where source_calculation_id = '${id}';`);

    async function reload(tag: string): Promise<void> {
      const { data, error } = await clientA
        .from("calculations")
        .select("id, product_key, input, result_snapshot, result_schema_version, battery_model_version")
        .eq("id", sources[tag].id)
        .single();
      if (error || !data) throw new Error(error?.message ?? "source row not readable");
      sources[tag] = data as SourceCalculationRow;
    }

    it("accepts a source with a valid server-written record", async () => {
      expect(await checkSourceProvenance(ctxA.writer, sources.pv.id)).toEqual({ status: "valid", mismatched: [] });
      const result = await createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: CAPS });
      expect(["created", "existing"]).toContain(result.status);
    });

    it("requires a recalculation when the owner edits the source before job creation", async () => {
      // Browser session of the owner: allowed by RLS, but not by the record.
      const editedInput = await clientA
        .from("calculations")
        .update({ input: { ...(sources.editInput.input as Record<string, unknown>), annualConsumptionKWh: 4321 } })
        .eq("id", sources.editInput.id);
      expect(editedInput.error).toBeNull();
      const editedSnapshot = await clientA
        .from("calculations")
        .update({ result_snapshot: { ...(sources.editSnapshot.result_snapshot as Record<string, unknown>), edited: true } })
        .eq("id", sources.editSnapshot.id);
      expect(editedSnapshot.error).toBeNull();
      const otherPv = encodePvWeather({
        weatherDatabase: DEFAULT_WEATHER_DATABASE,
        latitude: LAT,
        longitude: LON,
        surfaceCount: 1,
        seriesByYear: Object.fromEntries(DEFAULT_MULTI_YEAR_YEARS.map((y) => [y, seasonalPv(y).map((v) => v * 1.1)])),
      });
      await callRpc(a, "store_calculation_pv_weather", {
        p_calculation_id: sources.pvReplaced.id,
        p_format_version: otherPv.formatVersion,
        p_payload_base64: otherPv.bytes.toString("base64"),
        p_sha256: otherPv.sha256,
        p_uncompressed_bytes: otherPv.uncompressedBytes,
      });
      sourcePvSha.pvReplaced = otherPv.sha256;

      const expectedFields: Record<string, string[]> = {
        editInput: ["input_sha256"],
        editSnapshot: ["result_snapshot_sha256"],
        pvReplaced: ["pv_weather_sha256"],
      };
      for (const [tag, fields] of Object.entries(expectedFields)) {
        await reload(tag);
        expect(await checkSourceProvenance(ctxA.writer, sources[tag].id), tag).toEqual({
          status: "mismatch",
          mismatched: fields,
        });
        const result = await createSpeicherwertJob(ctxA, sources[tag], { nominalCapacitiesKwh: CAPS });
        expect(result, tag).toEqual({
          status: "recalculation-required",
          reason: "source-provenance-mismatch",
          message: expect.stringContaining("SPEICHERGRENZE"),
        });
        // The database refuses on its own, without the TS pre-check.
        expect(await errorCode(rpcCreateJob(ctxA.writer, sources[tag].id, jobInputFor(tag, CAPS))), tag).toBe(
          "PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISMATCH",
        );
        expect(await jobsOf(sources[tag].id), tag).toBe("0");
      }
    });

    it("requires a recalculation when the source has no provenance record", async () => {
      expect(await checkSourceProvenance(ctxA.writer, sources.noProvenance.id)).toEqual({ status: "missing", mismatched: [] });
      const result = await createSpeicherwertJob(ctxA, sources.noProvenance, { nominalCapacitiesKwh: CAPS });
      expect(result).toEqual({
        status: "recalculation-required",
        reason: "source-provenance-missing",
        message: expect.stringContaining("SPEICHERGRENZE"),
      });
      expect(await errorCode(rpcCreateJob(ctxA.writer, sources.noProvenance.id, jobInputFor("noProvenance", CAPS)))).toBe(
        "PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISSING",
      );
      expect(await jobsOf(sources.noProvenance.id)).toBe("0");
    });

    it("only the server writer can issue or read a record, and only for the verified owner", async () => {
      const expected = { input: sources.noProvenance.input, result_snapshot: sources.noProvenance.result_snapshot };
      for (const client of [clientA, anon]) {
        expect(await rawRpcError(client, "record_calculation_provenance", {
          p_user_id: ctxA.writer.userId, p_calculation_id: sources.noProvenance.id, p_expected: expected,
        })).toMatch(/permission denied/);
        expect(await rawRpcError(client, "check_calculation_provenance", {
          p_user_id: ctxA.writer.userId, p_calculation_id: sources.noProvenance.id,
        })).toMatch(/permission denied/);
      }
      // B's server context cannot issue or read A's record.
      expect(await errorCode(callWrite(ctxB.writer, "record_calculation_provenance", {
        p_calculation_id: sources.noProvenance.id, p_expected: expected,
      }))).toBe("PVN_PROVENANCE_NOT_FOUND");
      expect(await errorCode(checkSourceProvenance(ctxB.writer, sources.pv.id))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
      expect((await checkSourceProvenance(ctxA.writer, sources.noProvenance.id)).status).toBe("missing");
    });
  });

  it("creates identical jobs idempotently under concurrent requests", async () => {
    const created = await Promise.all(
      [0, 1, 2].map(() => createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: CAPS })),
    );
    expect(created.map((r) => r.status)).toEqual(["existing", "existing", "existing"]);
    expect(new Set(created.map((r) => createdJob(r).job_id))).toEqual(new Set([pvJob.job_id]));
  });

  it("browser credentials (user JWT, anon) cannot execute any write; owner reads still work", async () => {
    const userA = ctxA.writer.userId;
    const header = encodeJsonPayload({ formatVersion: "speicherwert-ledger-header/v1" }, PAYLOAD_CAPS.header);
    const token = crypto.randomUUID();
    const writes: Array<[string, Record<string, unknown>]> = [
      ["create_speicherwert_job", { p_user_id: userA, p_source_calculation_id: sources.pv.id, p_job_input: jobInputFor("pv", CAPS) }],
      ["acquire_speicherwert_block", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_1, p_block_token: token, p_lease_seconds: 60,
      }],
      ["renew_speicherwert_block", { p_user_id: userA, p_job_id: pvJob.job_id, p_block_token: token, p_lease_seconds: 60 }],
      ["release_speicherwert_block", { p_user_id: userA, p_job_id: pvJob.job_id, p_block_token: token }],
      ["store_speicherwert_ledger_header", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_1, p_block_token: token,
        p_format_version: "speicherwert-ledger-header/v1",
        p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
        p_uncompressed_bytes: header.uncompressedBytes,
      }],
      ["store_speicherwert_ledger_year", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_1, p_block_token: token,
        p_operating_year: 1, p_format_version: "speicherwert-ledger-year/v1",
        p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
        p_uncompressed_bytes: header.uncompressedBytes, p_header_content_sha256: header.contentSha256,
        p_pv_sha256: pvJob.pv_sha256,
      }],
      ["finalize_speicherwert_job", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_1, p_ledger_sha256: sha256Hex("x"),
        p_validation: { validator: "speicherwert-ledger-validation/v1", status: "passed" },
      }],
      ["store_speicherwert_pricing", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_economics_version: "speicherwert-economics/v1",
        p_assumptions: {}, p_ledger_sha256: sha256Hex("x"), p_format_version: "speicherwert-pricing-result/v1",
        p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
        p_uncompressed_bytes: header.uncompressedBytes,
      }],
    ];
    for (const [label, client] of [["user JWT", clientA], ["anon", anon]] as const) {
      for (const [fn, args] of writes) {
        expect(await rawRpcError(client, fn, args), `${label} ${fn}`).toMatch(/permission denied/i);
      }
    }
    // Nothing was written; the owner still reads the job.
    const after = await rpcLoadJob(a, pvJob.job_id);
    expect(after.header_content_sha256).toBeNull();
    expect(after.ledger_years).toEqual([]);
    expect(after.block_lease_operating_years).toBeNull();
    expect(await rpcLoadLedger(a, pvJob.job_id)).toEqual([]);
    // Reads are not a service-role path either.
    expect(await rawRpcError(service, "load_speicherwert_job", { p_job_id: pvJob.job_id })).toMatch(/permission denied/i);
  });

  it("binds the server writer to the session-verified user", async () => {
    const signedOut = newClient();
    expect(await errorCode(createSpeicherwertServerContext(sessionClient(signedOut), rpcClient(service))))
      .toBe("PVN_SPEICHERWERT_UNAUTHENTICATED");
    expect(ctxA.writer.userId).not.toBe(ctxB.writer.userId);
    // A caller-supplied p_user_id cannot override the verified one.
    const spoof = await errorCode(callWrite(ctxB.writer, "create_speicherwert_job", {
      p_user_id: ctxA.writer.userId, p_source_calculation_id: sources.pv.id, p_job_input: jobInputFor("pv", CAPS),
    }));
    expect(spoof).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    // Service-role writer acting for B on A's source / job.
    expect(await errorCode(rpcCreateJob(ctxB.writer, sources.pv.id, jobInputFor("pv", CAPS)))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    const header = encodeJsonPayload({ formatVersion: "speicherwert-ledger-header/v1" }, PAYLOAD_CAPS.header);
    expect(await errorCode(callWrite(ctxB.writer, "acquire_speicherwert_block", {
      p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_1, p_block_token: crypto.randomUUID(), p_lease_seconds: 60,
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await errorCode(callWrite(ctxB.writer, "store_speicherwert_ledger_header", {
      p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_1, p_block_token: crypto.randomUUID(),
      p_format_version: "speicherwert-ledger-header/v1",
      p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
      p_uncompressed_bytes: header.uncompressedBytes,
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    // A raw service-role call without a user id is refused.
    expect(await rawRpcError(service, "create_speicherwert_job", {
      p_user_id: null, p_source_calculation_id: sources.pv.id, p_job_input: jobInputFor("pv", CAPS),
    })).toMatch(/PVN_SPEICHERWERT_UNAUTHENTICATED/);
    expect((await rpcLoadJob(a, pvJob.job_id)).ledger_years).toEqual([]);
  });

  it("ledger writes need the pinned build and the block lease; identical writes store once, conflicts are refused", async () => {
    conflictJob = createdJob(await createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: [3, 6] }));
    expect(conflictJob.job_id).not.toBe(pvJob.job_id);
    const token = crypto.randomUUID();
    const lease = await callWrite(ctxA.writer, "acquire_speicherwert_block", {
      p_job_id: conflictJob.job_id, p_simulation_build_id: BUILD_1, p_block_token: token, p_lease_seconds: 60,
    });
    expect(lease).toEqual({ status: "acquired", operating_years: [1, 2, 3, 4, 5], taken_over: false });
    const header = encodeJsonPayload({ formatVersion: "speicherwert-ledger-header/v1", marker: 1 }, PAYLOAD_CAPS.header);
    const headerArgs = (build: string, blockToken: string) => ({
      p_job_id: conflictJob.job_id, p_simulation_build_id: build, p_block_token: blockToken,
      p_format_version: "speicherwert-ledger-header/v1", p_payload_base64: header.base64, p_sha256: header.sha256,
      p_content_sha256: header.contentSha256, p_uncompressed_bytes: header.uncompressedBytes,
    });
    expect(await errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_header", headerArgs(BUILD_2, token))))
      .toBe("PVN_SPEICHERWERT_BUILD_CHANGED");
    expect(await errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_header", headerArgs(BUILD_1, crypto.randomUUID()))))
      .toBe("PVN_SPEICHERWERT_LEASE_LOST");
    expect(await callWrite(ctxA.writer, "store_speicherwert_ledger_header", headerArgs(BUILD_1, token)))
      .toMatchObject({ status: "stored" });

    const doc = { formatVersion: "speicherwert-ledger-year/v1", operatingYear: 2, results: [{ marker: 2 }] };
    const encoded = encodeJsonPayload(doc, PAYLOAD_CAPS.year);
    const args = (e: typeof encoded, year: number, build = BUILD_1, blockToken = token) => ({
      p_job_id: conflictJob.job_id,
      p_simulation_build_id: build,
      p_block_token: blockToken,
      p_operating_year: year,
      p_format_version: "speicherwert-ledger-year/v1",
      p_payload_base64: e.base64,
      p_sha256: e.sha256,
      p_content_sha256: e.contentSha256,
      p_uncompressed_bytes: e.uncompressedBytes,
      p_header_content_sha256: header.contentSha256,
      p_pv_sha256: conflictJob.pv_sha256,
    });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => callWrite(ctxA.writer, "store_speicherwert_ledger_year", args(encoded, 2))),
    );
    const statuses = results.map((r) => (r as { status: string }).status).sort();
    expect(statuses.filter((s) => s === "stored")).toHaveLength(1);
    expect(statuses.filter((s) => s === "unchanged")).toHaveLength(7);

    const other = encodeJsonPayload({ ...doc, operatingYear: 3, results: [{ marker: "x" }] }, PAYLOAD_CAPS.year);
    const third = encodeJsonPayload({ ...doc, operatingYear: 3, results: [{ marker: "y" }] }, PAYLOAD_CAPS.year);
    const raced = await Promise.all([
      errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_year", args(other, 3))),
      errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_year", args(third, 3))),
    ]);
    expect(raced.sort()).toEqual(["OK", "PVN_SPEICHERWERT_CONFLICT"]);
    // Outside the leased window, with another token or another build: refused.
    expect(await errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_year", args(other, 7))))
      .toBe("PVN_SPEICHERWERT_LEASE_YEAR");
    expect(await errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_year", args(other, 4, BUILD_1, crypto.randomUUID()))))
      .toBe("PVN_SPEICHERWERT_LEASE_LOST");
    expect(await errorCode(callWrite(ctxA.writer, "store_speicherwert_ledger_year", args(other, 4, BUILD_2))))
      .toBe("PVN_SPEICHERWERT_BUILD_CHANGED");
    expect((await rpcLoadJob(a, conflictJob.job_id)).ledger_years).toEqual([2, 3]);
    expect(await callWrite(ctxA.writer, "release_speicherwert_block", { p_job_id: conflictJob.job_id, p_block_token: token }))
      .toEqual({ released: true });

    // The real block meets a header from other content: the request fails,
    // releases its lease and the instance slot, and finalization stays impossible.
    const slot = createHeavySimulationSlot();
    expect(await errorCode(block(ctxA, conflictJob.job_id, { slot }))).toBe("PVN_SPEICHERWERT_CONFLICT");
    expect(slot.active).toBeNull();
    expect(await leaseOf(conflictJob.job_id)).toBe("-");
    expect(await errorCode(finalizeJob(ctxA, conflictJob.job_id))).toBe("PVN_SPEICHERWERT_INCOMPLETE");
    expect((await rpcLoadJob(a, conflictJob.job_id)).status).toBe("pending");
  }, 180_000);

  it("duplicate requests: one computes the next block, the other gets a retryable busy answer", async () => {
    expect(jobChunkWindows(pvJob)).toEqual([[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15]]);
    // Two tabs / two instances on the same job.
    const duplicate = await Promise.all([block(ctxA, pvJob.job_id), block(ctxA, pvJob.job_id)]);
    expect(duplicate.map((d) => d.status).sort()).toEqual(["block-stored", "busy"]);
    const stored = duplicate.find((d) => d.status === "block-stored") as Extract<NextBlockResult, { status: "block-stored" }>;
    const busy = duplicate.find((d) => d.status === "busy") as Extract<NextBlockResult, { status: "busy" }>;
    expect(stored.operatingYears).toEqual([1, 2, 3, 4, 5]);
    expect(stored.header).toBe("stored");
    expect(stored.years.map((y) => y.status)).toEqual(["stored", "stored", "stored", "stored", "stored"]);
    expect(stored.validation.status).toBe("passed");
    expect(stored.tookOverExpiredLease).toBe(false);
    expect(busy.reason).toBe("job-block-active");
    expect(busy.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(busy.retryAfterSeconds).toBeLessThanOrEqual(10);
    expect(await leaseOf(pvJob.job_id)).toBe("-");

    // Same instance already computing (any job): refused before any database call.
    const slot: HeavySimulationSlot = createHeavySimulationSlot();
    const hold = slot.tryEnter("other-job")!;
    const before = await jobState(pvJob.job_id);
    expect(await block(ctxA, pvJob.job_id, { slot })).toEqual({
      status: "busy", jobId: pvJob.job_id, reason: "instance-busy", retryAfterSeconds: 10,
    });
    expect(await jobState(pvJob.job_id)).toBe(before);
    hold();
    // Same instance already computing this job (e.g. a reload): the job is active.
    const holdSame = slot.tryEnter(pvJob.job_id)!;
    expect(await block(ctxA, pvJob.job_id, { slot })).toEqual({
      status: "busy", jobId: pvJob.job_id, reason: "job-block-active", retryAfterSeconds: 10,
    });
    expect(await jobState(pvJob.job_id)).toBe(before);
    holdSame();
  }, 180_000);

  it("keeps an incomplete job pending: no finalize, no ledger load, no pricing", async () => {
    expect(await errorCode(finalizeJob(ctxA, pvJob.job_id))).toBe("PVN_SPEICHERWERT_INCOMPLETE");
    const rows = await rpcLoadLedger(a, pvJob.job_id);
    const header = rows.find((r) => r.part === "header")!;
    const manifest = ledgerManifestSha256(
      header.content_sha256,
      rows.filter((r) => r.part === "year").map((r) => ({ operatingYear: r.operating_year!, contentSha256: r.content_sha256 })),
    );
    expect(await errorCode(callWrite(ctxA.writer, "finalize_speicherwert_job", {
      p_job_id: pvJob.job_id,
      p_simulation_build_id: BUILD_1,
      p_ledger_sha256: manifest,
      p_validation: { validator: "speicherwert-ledger-validation/v1", status: "passed" },
    }))).toBe("PVN_SPEICHERWERT_INCOMPLETE");
    expect(await errorCode(loadCompletedLedger(a, pvJob.job_id))).toBe("PVN_SPEICHERWERT_NOT_COMPLETE");
    expect(await errorCode(priceCompletedJob(ctxA, pvJob.job_id, {
      importTariff: { grossVariablePriceEurPerKwh: 0.34 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }] },
    }))).toBe("PVN_SPEICHERWERT_NOT_COMPLETE");
    const summary = await rpcLoadJob(a, pvJob.job_id);
    expect(summary.status).toBe("pending");
    expect(summary.ledger_years).toEqual([1, 2, 3, 4, 5]);
  });

  it("another build gets restart-required without any write; a restart creates or resumes the job of its build", async () => {
    const before = await jobState(pvJob.job_id);
    const restart = await block(ctxA2, pvJob.job_id);
    expect(restart).toEqual({
      status: "restart-required",
      jobId: pvJob.job_id,
      reason: "simulation-build-changed",
      message: "Die Berechnung wurde mit einer früheren Version gestartet. Bitte starten Sie sie erneut.",
    });
    expect(RESTART_REQUIRED_MESSAGE).toBe(restart.status === "restart-required" ? restart.message : "");
    // The database refuses the other build on every path, before writing.
    const token = crypto.randomUUID();
    const header = encodeJsonPayload({ formatVersion: "speicherwert-ledger-header/v1" }, PAYLOAD_CAPS.header);
    const refused = await Promise.all([
      errorCode(callWrite(ctxA2.writer, "acquire_speicherwert_block", {
        p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_2, p_block_token: token, p_lease_seconds: 60,
      })),
      errorCode(callWrite(ctxA2.writer, "store_speicherwert_ledger_header", {
        p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_2, p_block_token: token,
        p_format_version: "speicherwert-ledger-header/v1", p_payload_base64: header.base64, p_sha256: header.sha256,
        p_content_sha256: header.contentSha256, p_uncompressed_bytes: header.uncompressedBytes,
      })),
      errorCode(callWrite(ctxA2.writer, "store_speicherwert_ledger_year", {
        p_job_id: pvJob.job_id, p_simulation_build_id: BUILD_2, p_block_token: token, p_operating_year: 6,
        p_format_version: "speicherwert-ledger-year/v1", p_payload_base64: header.base64, p_sha256: header.sha256,
        p_content_sha256: header.contentSha256, p_uncompressed_bytes: header.uncompressedBytes,
        p_header_content_sha256: pvJob.pv_sha256, p_pv_sha256: pvJob.pv_sha256,
      })),
      errorCode(finalizeJob(ctxA2, pvJob.job_id)),
    ]);
    expect(refused).toEqual([
      "PVN_SPEICHERWERT_BUILD_CHANGED", "PVN_SPEICHERWERT_BUILD_CHANGED",
      "PVN_SPEICHERWERT_BUILD_CHANGED", "PVN_SPEICHERWERT_INCOMPLETE",
    ]);
    expect(await jobState(pvJob.job_id)).toBe(before);

    // Restart on the same verified source: a new job for the new build, resumed on repeat.
    const restarted = await createSpeicherwertJob(ctxA2, sources.pv, { nominalCapacitiesKwh: CAPS });
    expect(restarted.status).toBe("created");
    pvJob2 = createdJob(restarted);
    expect(pvJob2.job_id).not.toBe(pvJob.job_id);
    expect(pvJob2.simulation_build_id).toBe(BUILD_2);
    expect(pvJob2.job_input.simulation.buildId).toBe(BUILD_2);
    expect(pvJob2.job_input_sha256).not.toBe(pvJob.job_input_sha256);
    expect(pvJob2.ledger_years).toEqual([]);
    const resumed = await createSpeicherwertJob(ctxA2, sources.pv, { nominalCapacitiesKwh: CAPS });
    expect(resumed).toMatchObject({ status: "existing", job: { job_id: pvJob2.job_id } });
    // The original build still resumes its own job.
    const original = await createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: CAPS });
    expect(original).toMatchObject({ status: "existing", job: { job_id: pvJob.job_id, ledger_years: [1, 2, 3, 4, 5] } });
    // And the new build's job is refused to the old build.
    expect(await block(ctxA, pvJob2.job_id)).toMatchObject({ status: "restart-required" });
    expect(await jobState(pvJob.job_id)).toBe(before);
  }, 60_000);

  let reference: OperatingYearSimulationResult;

  it("runs the remaining blocks in order, finalizes after the last and round-trips the exact single-run ledger", async () => {
    const second = await block(ctxA, pvJob.job_id);
    expect(second).toMatchObject({ status: "block-stored", operatingYears: [6, 7, 8, 9, 10], header: "unchanged" });
    const last = await block(ctxA, pvJob.job_id);
    expect(last).toMatchObject({ status: "complete", finalized: true });
    const final = (last as Extract<NextBlockResult, { status: "complete" }>).job;
    expect(final.status).toBe("complete");
    expect(final.validation).toMatchObject({
      validator: "speicherwert-ledger-validation/v1",
      status: "passed",
      rowsChecked: 15 * CAPS.length * 15,
    });
    expect(final.block_lease_operating_years).toBeNull();
    expect(await leaseOf(pvJob.job_id)).toBe("-");

    const { job, ledger } = await loadCompletedLedger(a, pvJob.job_id);
    reference = await referenceRun(job, (y) => seasonalPv(y));
    // Same build pipeline (this process): exact.
    expect(canonicalJson(ledger)).toBe(canonicalJson(reference));
    expect(ledger.zeroStorageBaselineVersion).toBeUndefined();

    // Completed: further block requests and finalizes change nothing, for any build.
    const state = await jobState(pvJob.job_id);
    expect(await block(ctxA, pvJob.job_id)).toMatchObject({ status: "complete", finalized: false });
    expect(await block(ctxA2, pvJob.job_id)).toMatchObject({ status: "complete", finalized: false });
    expect((await finalizeJob(ctxA2, pvJob.job_id)).ledger_sha256).toBe(final.ledger_sha256);
    expect(await jobState(pvJob.job_id)).toBe(state);
  }, 240_000);

  it("recovers after interrupted requests: in-process failure, killed request, partial store", async () => {
    const id = pvJob2.job_id;

    // 1. In-process failure during the simulation: lease and slot are released at once.
    const slot = createHeavySimulationSlot();
    const failure = await errorCode(block(ctxA2, id, {
      slot,
      onProgress: () => { throw new Error("simulated crash"); },
    }));
    expect(failure).toBe("THROW:Error");
    expect(slot.active).toBeNull();
    expect(await leaseOf(id)).toBe("-");
    expect((await rpcLoadJob(a, id)).ledger_years).toEqual([]);

    // 2. Killed request: its lease stays until it expires; then the next request takes over.
    const deadToken = crypto.randomUUID();
    expect(await callWrite(ctxA2.writer, "acquire_speicherwert_block", {
      p_job_id: id, p_simulation_build_id: BUILD_2, p_block_token: deadToken, p_lease_seconds: 3,
    })).toMatchObject({ status: "acquired", operating_years: [1, 2, 3, 4, 5] });
    const waiting = await block(ctxA2, id);
    expect(waiting).toMatchObject({ status: "busy", reason: "job-block-active" });
    expect((waiting as Extract<NextBlockResult, { status: "busy" }>).retryAfterSeconds).toBeLessThanOrEqual(3);
    await sleep(3_500);
    const takeover = await block(ctxA2, id);
    expect(takeover).toMatchObject({
      status: "block-stored", operatingYears: [1, 2, 3, 4, 5], header: "stored", tookOverExpiredLease: true,
    });
    // The dead request can no longer write or renew.
    expect(await errorCode(callWrite(ctxA2.writer, "renew_speicherwert_block", {
      p_job_id: id, p_block_token: deadToken, p_lease_seconds: 60,
    }))).toBe("PVN_SPEICHERWERT_LEASE_LOST");
    expect(await callWrite(ctxA2.writer, "release_speicherwert_block", { p_job_id: id, p_block_token: deadToken }))
      .toEqual({ released: false });

    // 3. Killed while storing: two years stored, then the process died (no release).
    let yearWrites = 0;
    const dying: SpeicherwertServerContext = {
      ...ctxA2,
      writer: {
        userId: ctxA2.writer.userId,
        client: {
          rpc: (fn, args) => {
            if (fn === "store_speicherwert_ledger_year" && ++yearWrites > 2) throw new Error("process killed");
            if (fn === "release_speicherwert_block") throw new Error("process killed");
            return service.rpc(fn, args);
          },
        },
      },
    };
    // Renewed before every write, so its lease is still live when it dies.
    expect(await errorCode(block(dying, id, { leaseSeconds: 2, renewSeconds: 0 }))).toBe("THROW:Error");
    expect((await rpcLoadJob(a, id)).ledger_years).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(await leaseOf(id)).toBe("6,7,8,9,10");
    expect(await block(ctxA2, id)).toMatchObject({ status: "busy", reason: "job-block-active" });
    await sleep(2_500);
    // Same build: the retry reproduces the stored years exactly (insert-once, `unchanged`).
    const retried = await block(ctxA2, id);
    expect(retried).toMatchObject({ status: "block-stored", operatingYears: [6, 7, 8, 9, 10], header: "unchanged", tookOverExpiredLease: true });
    expect((retried as Extract<NextBlockResult, { status: "block-stored" }>).years.map((y) => y.status))
      .toEqual(["unchanged", "unchanged", "stored", "stored", "stored"]);
  }, 240_000);

  it("renews the lease while a block computes, so a long block is never taken over", async () => {
    const id = pvJob2.job_id;
    let progressCalls = 0;
    let competitor: NextBlockResult | undefined;
    const result = await block(ctxA2, id, {
      leaseSeconds: 2,
      renewSeconds: 0.3,
      onProgress: async () => {
        progressCalls += 1;
        await sleep(400);
        // By now more than the 2 s lease has passed since it was acquired.
        if (progressCalls === 7) competitor = await block(ctxA2, id);
      },
    });
    expect(progressCalls).toBeGreaterThanOrEqual(7);
    expect(competitor).toMatchObject({ status: "busy", reason: "job-block-active" });
    expect(result).toMatchObject({ status: "complete", finalized: true });

    // Two "builds" of the same code in one process: identical; the cross-build
    // comparison reports zero differences.
    const one = await loadCompletedLedger(a, pvJob.job_id);
    const two = await loadCompletedLedger(a, id);
    const comparison = compareAcrossBuilds(one.ledger, two.ledger);
    expect(comparison.equal).toBe(true);
    expect(comparison.numeric.differing).toEqual({ kwh: 0, eur: 0 });
    expect(two.job.ledger_sha256).toBe(one.job.ledger_sha256);
  }, 240_000);

  it("lease fence: an expired holder cannot write; after takeover its token is refused", async () => {
    fenceJob = createdJob(await createSpeicherwertJob(ctxA2, sources.pv, { nominalCapacitiesKwh: [3, 6] }));
    expect(fenceJob.simulation_build_id).toBe(BUILD_2);
    const id = fenceJob.job_id;
    const header = encodeJsonPayload({ formatVersion: "speicherwert-ledger-header/v1", probe: true }, PAYLOAD_CAPS.header);
    const headerWrite = (token: string) => errorCode(callWrite(ctxA2.writer, "store_speicherwert_ledger_header", {
      p_job_id: id, p_simulation_build_id: BUILD_2, p_block_token: token,
      p_format_version: "speicherwert-ledger-header/v1", p_payload_base64: header.base64, p_sha256: header.sha256,
      p_content_sha256: header.contentSha256, p_uncompressed_bytes: header.uncompressedBytes,
    }));
    const acquire = (token: string, seconds: number) => callWrite(ctxA2.writer, "acquire_speicherwert_block", {
      p_job_id: id, p_simulation_build_id: BUILD_2, p_block_token: token, p_lease_seconds: seconds,
    });

    // Raw RPCs: expired without takeover → no write; renew re-validates; after takeover → refused.
    const k = crypto.randomUUID();
    expect(await acquire(k, 1)).toMatchObject({ status: "acquired" });
    await sleep(1_300);
    expect(await headerWrite(k)).toBe("PVN_SPEICHERWERT_LEASE_EXPIRED");
    expect(await callWrite(ctxA2.writer, "renew_speicherwert_block", { p_job_id: id, p_block_token: k, p_lease_seconds: 1 }))
      .toEqual({ status: "renewed" });
    await sleep(1_300);
    const m = crypto.randomUUID();
    expect(await acquire(m, 60)).toMatchObject({ status: "acquired", taken_over: true });
    expect(await headerWrite(k)).toBe("PVN_SPEICHERWERT_LEASE_LOST");
    expect(await errorCode(callWrite(ctxA2.writer, "renew_speicherwert_block", { p_job_id: id, p_block_token: k, p_lease_seconds: 60 })))
      .toBe("PVN_SPEICHERWERT_LEASE_LOST");
    expect((await rpcLoadJob(a, id)).header_content_sha256).toBeNull();
    expect(await callWrite(ctxA2.writer, "release_speicherwert_block", { p_job_id: id, p_block_token: m })).toEqual({ released: true });

    // Real blocks. A's lease renewals stall (slow database answer) until it is
    // past its 2 s lease; B takes over and stores the block; A then stops
    // without writing anything. (The renewal timer keeps a healthy lease alive
    // while the event loop is free, so the delay is modelled on the renewals.)
    const writesOfA: string[] = [];
    let stall: { held: Promise<void>; release: () => void } | null = null;
    const stallRenewals = () => {
      let release = () => {};
      const held = new Promise<void>((resolve) => { release = resolve; });
      stall = { held, release };
    };
    const ctxAlog: SpeicherwertServerContext = {
      ...ctxA2,
      writer: {
        userId: ctxA2.writer.userId,
        client: {
          rpc: async (fn, args) => {
            writesOfA.push(fn);
            if (fn === "renew_speicherwert_block" && stall) await stall.held;
            return service.rpc(fn, args);
          },
        },
      },
    };
    let b: NextBlockResult | undefined;
    const resultA = await block(ctxAlog, id, {
      leaseSeconds: 2,
      renewSeconds: 1,
      onProgress: async (p) => {
        if (p.completedRuns === 1) {
          stallRenewals();
          await sleep(2_500);
          b = await block(ctxA2, id);
          stall!.release();
          stall = null;
        }
      },
    });
    expect(b).toMatchObject({ status: "block-stored", operatingYears: [1, 2, 3, 4, 5], tookOverExpiredLease: true });
    expect(resultA).toMatchObject({ status: "busy", reason: "job-block-active" });
    expect(writesOfA.filter((fn) => fn.startsWith("store_"))).toEqual([]);
    expect(writesOfA).toContain("renew_speicherwert_block");
    expect((await rpcLoadJob(a, id)).ledger_years).toEqual([1, 2, 3, 4, 5]);
    expect(await leaseOf(id)).toBe("-");

    // Delayed past its lease without takeover: A re-validates and completes its block.
    const resumed = await block(ctxAlog, id, {
      leaseSeconds: 2,
      renewSeconds: 1,
      onProgress: async (p) => {
        if (p.completedRuns === 1) {
          stallRenewals();
          await sleep(2_500);
          stall!.release();
          stall = null;
        }
      },
    });
    expect(resumed).toMatchObject({ status: "block-stored", operatingYears: [6, 7, 8, 9, 10], header: "unchanged", tookOverExpiredLease: false });
  }, 240_000);

  it("off-thread computer: timer renewal keeps the lease, a failed computer releases it, a lost lease aborts it", async () => {
    const job = createdJob(await createSpeicherwertJob(ctxA2, sources.pv, { nominalCapacitiesKwh: [4, 8] }));
    const id = job.job_id;

    // 1. Worker failure: error propagates, lease and slot are released at once, nothing stored.
    const slot = createHeavySimulationSlot();
    const failed = await errorCode(block(ctxA2, id, {
      slot,
      compute: async () => { throw new SpeicherwertStoreError("PVN_SPEICHERWERT_WORKER_FAILED", "worker exited"); },
    }));
    expect(failed).toBe("PVN_SPEICHERWERT_WORKER_FAILED");
    expect(slot.active).toBeNull();
    expect(await leaseOf(id)).toBe("-");
    expect((await rpcLoadJob(a, id)).ledger_years).toEqual([]);

    // 2. A computer that reports no progress for longer than the lease (2 s):
    //    the timer renews it while the event loop is free; a competitor stays busy.
    let competitor: NextBlockResult | undefined;
    const renewed = await block(ctxA2, id, {
      leaseSeconds: 2,
      renewSeconds: 0.5,
      compute: async (request) => {
        await sleep(2_600);
        competitor = await block(ctxA2, id);
        await sleep(600);
        return computeLedgerBlock(request);
      },
    });
    expect(competitor).toMatchObject({ status: "busy", reason: "job-block-active" });
    expect(renewed).toMatchObject({ status: "block-stored", operatingYears: [1, 2, 3, 4, 5], tookOverExpiredLease: false });

    // 3. Renewal fails after a takeover (lease lost): the computer is aborted,
    //    the request ends as busy and writes nothing.
    const writesOfA: string[] = [];
    const slowRenewals: SpeicherwertServerContext = {
      ...ctxA2,
      writer: {
        userId: ctxA2.writer.userId,
        client: {
          rpc: async (fn, args) => {
            writesOfA.push(fn);
            if (fn === "renew_speicherwert_block") await sleep(1_500); // renewal arrives after expiry + takeover
            return service.rpc(fn, args);
          },
        },
      },
    };
    let abortedWith: unknown;
    let takeover: NextBlockResult | undefined;
    const lost = await block(slowRenewals, id, {
      leaseSeconds: 1,
      renewSeconds: 0.5,
      compute: (_request, { signal }) =>
        new Promise((_, reject) => {
          setTimeout(() => void block(ctxA2, id).then((r) => (takeover = r)), 1_100);
          signal.addEventListener("abort", () => { abortedWith = signal.reason; reject(new Error("worker terminated")); });
        }),
    });
    expect(abortedWith).toMatchObject({ code: "PVN_SPEICHERWERT_LEASE_LOST" });
    expect(lost).toMatchObject({ status: "busy", reason: "job-block-active" });
    expect(writesOfA.filter((fn) => fn.startsWith("store_"))).toEqual([]);
    await sleep(200);
    expect(takeover).toMatchObject({ status: "block-stored", operatingYears: [6, 7, 8, 9, 10], tookOverExpiredLease: true });
  }, 240_000);

  it("reuses a completed job across builds only when source, inputs and model parameters match", async () => {
    const ctx3: SpeicherwertServerContext = { ...ctxA, simulationBuildId: BUILD_3 };
    // Same verified source and inputs: the earliest completed job, from BUILD_1.
    const reused = await createSpeicherwertJob(ctx3, sources.pv, { nominalCapacitiesKwh: CAPS });
    expect(reused).toMatchObject({ status: "existing", reusedCompleted: true });
    const job = createdJob(reused);
    expect([job.job_id, job.status, job.simulation_build_id]).toEqual([pvJob.job_id, "complete", BUILD_1]);
    expect(await block(ctx3, job.job_id)).toMatchObject({ status: "complete", finalized: false });
    const priced = await priceCompletedJob(ctx3, job.job_id, {
      importTariff: { grossVariablePriceEurPerKwh: 0.3 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.08 }] },
    });
    expect(priced.document.ledgerSha256).toBe(job.ledger_sha256);

    // Changed inputs: a new job for the current build, no reuse.
    for (const options of [{ nominalCapacitiesKwh: [3, 6, 10, 12] }, { nominalCapacitiesKwh: CAPS, chunkOperatingYears: 3 }]) {
      const fresh = await createSpeicherwertJob(ctx3, sources.pv, options);
      expect(fresh, JSON.stringify(options)).toMatchObject({ status: "created", reusedCompleted: false });
      expect([createdJob(fresh).status, createdJob(fresh).simulation_build_id]).toEqual(["pending", BUILD_3]);
    }
    // Changed model parameters (battery spec, capacity curve) in the job input: no reuse.
    const base = (await rpcLoadJob(a, pvJob.job_id)).job_input;
    const withBuild3 = { ...base, simulation: { ...base.simulation, buildId: BUILD_3 } };
    const variants = [
      { ...withBuild3, simulation: { ...withBuild3.simulation, batterySpec: { ...withBuild3.simulation.batterySpec, auxiliaryPowerW: 10 } } },
      { ...withBuild3, simulation: { ...withBuild3.simulation, capacityCurveId: "usable-capacity-other-v9" } },
    ];
    for (const variant of variants) {
      const created = await rpcCreateJob(ctx3.writer, sources.pv.id, variant as never);
      expect([created.created, created.reused_completed, created.status]).toEqual([true, false, "pending"]);
    }
    // A battery model version other than the source's is refused outright.
    expect(await errorCode(rpcCreateJob(ctx3.writer, sources.pv.id, {
      ...withBuild3, simulation: { ...withBuild3.simulation, batteryModelVersion: "1.4.0" },
    } as never))).toBe("PVN_SPEICHERWERT_JOB_INPUT");
    // Unfinished jobs are never reused across builds: conflictJob ([3, 6], BUILD_1) stays pending.
    const notReused = await createSpeicherwertJob(ctx3, sources.pv, { nominalCapacitiesKwh: [3, 6] });
    expect(notReused).toMatchObject({ status: "created", reusedCompleted: false });
    expect(createdJob(notReused).job_id).not.toBe(conflictJob.job_id);
    // The original build still gets its completed job back (same identity, no reuse lookup needed).
    expect(await createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: CAPS }))
      .toMatchObject({ status: "existing", job: { job_id: pvJob.job_id } });
  }, 60_000);

  it("reports server readiness: schema, service-role credentials and build id", async () => {
    const env = { SPEICHERWERT_SIMULATION_BUILD_ID: "swst", SUPABASE_SERVICE_ROLE_KEY: "present" };
    const ready = await checkSpeicherwertReadiness({ serviceClient: rpcClient(service), env });
    expect(ready).toMatchObject({ ready: true, problems: [], limitations: [], buildIdSource: "local" });
    expect((await checkSpeicherwertReadiness({ serviceClient: rpcClient(clientA), env })).problems)
      .toEqual(["service-role-rejected"]);
    expect((await checkSpeicherwertReadiness({ serviceClient: rpcClient(anon), env })).problems)
      .toEqual(["service-role-rejected"]);
    expect((await checkSpeicherwertReadiness({ serviceClient: rpcClient(service), env: {} })).problems)
      .toEqual(["build-id-unavailable", "service-role-key-missing"]);
  });

  it("reprices a completed ledger from another build without physics, PV access or build check", async () => {
    const readLog: string[] = [];
    const writeLog: string[] = [];
    // pvJob was computed by BUILD_1; this server runs BUILD_2.
    const logged: SpeicherwertServerContext = {
      reader: rpcClient(clientA, readLog),
      writer: { client: rpcClient(service, writeLog), userId: ctxA.writer.userId },
      simulationBuildId: BUILD_2,
    };
    const base = {
      importTariff: { grossVariablePriceEurPerKwh: 0.34 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }] },
    };
    // The reuse test above already priced this job once (other assumptions).
    const before = (await loadPricings(a, pvJob.job_id)).length;
    readLog.length = 0;
    const first = await priceCompletedJob(logged, pvJob.job_id, base);
    const retry = await priceCompletedJob(logged, pvJob.job_id, base);
    const higher = await priceCompletedJob(logged, pvJob.job_id, { ...base, importTariff: { grossVariablePriceEurPerKwh: 0.42 } });
    expect([first.status, retry.status, higher.status]).toEqual(["stored", "unchanged", "stored"]);
    expect(retry.pricingId).toBe(first.pricingId);
    expect(new Set(readLog)).toEqual(new Set(["load_speicherwert_job", "load_speicherwert_ledger"]));
    expect(new Set(writeLog)).toEqual(new Set(["store_speicherwert_pricing"]));
    expect(canonicalJson(first.document.scenarios)).toBe(canonicalJson(calculateStorageBenefitScenarios(reference, base)));
    const stored = await loadPricings(a, pvJob.job_id);
    expect(stored).toHaveLength(before + 2);
    expect(stored.map((p) => canonicalJson(p.document))).toContain(canonicalJson(first.document));
    expect(stored.every((p) => p.document.ledgerSha256 === first.document.ledgerSha256)).toBe(true);
  }, 60_000);

  it("keeps a completed EV-first evaluation of the older baseline rule readable, without new pricing", async () => {
    const assumptions = {
      importTariff: { grossVariablePriceEurPerKwh: 0.34 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }] },
    };
    // v2 EV-first jobs can no longer be created. This reader presents the stored
    // job and its pricings as such a job: marker v2 on the job and in the ledger
    // header, with consistent digests. Nothing is changed in the database.
    const asLegacy = async (): Promise<SessionClient> => {
      const job = await rpcLoadJob(a, pvJob.job_id);
      const rows = await rpcLoadLedger(a, pvJob.job_id);
      const decode = (row: { payload_base64: string }) =>
        JSON.parse(gunzipSync(Buffer.from(row.payload_base64, "base64")).toString("utf8")) as Record<string, unknown>;
      const headerRow = rows.find((r) => r.part === "header")!;
      const header = encodeJsonPayload(
        { ...decode(headerRow), zeroStorageBaselineVersion: "zero-storage-baseline/v2" }, PAYLOAD_CAPS.header,
      );
      const payloadOf = (e: typeof header) => ({
        payload_base64: e.base64, sha256: e.sha256, content_sha256: e.contentSha256, uncompressed_bytes: e.uncompressedBytes,
      });
      const ledger_sha256 = ledgerManifestSha256(
        header.contentSha256,
        rows.filter((r) => r.part === "year").map((r) => ({ operatingYear: r.operating_year!, contentSha256: r.content_sha256 })),
      );
      const pricings = (await rpcLoadPricings(a, pvJob.job_id)).map((row) => ({
        ...row,
        ledger_sha256,
        ...payloadOf(encodeJsonPayload({ ...decode(row), ledgerSha256: ledger_sha256 }, PAYLOAD_CAPS.pricing)),
      }));
      const answers: Record<string, unknown> = {
        load_speicherwert_job: {
          ...job, ledger_sha256, source_ev_first: true,
          source_zero_storage_baseline_version: "zero-storage-baseline/v2",
          zero_storage_baseline_version: "zero-storage-baseline/v2",
        },
        load_speicherwert_ledger: rows.map((r) =>
          r.part === "header" ? { ...r, ...payloadOf(header) } : { ...r, header_content_sha256: header.contentSha256 }),
        load_speicherwert_pricings: pricings,
      };
      return { ...a, rpc: async (fn) => ({ data: answers[fn], error: null }) };
    };
    const legacy = await asLegacy();
    const { job, ledger } = await loadCompletedLedger(legacy, pvJob.job_id);
    expect(ledger.zeroStorageBaselineVersion).toBe("zero-storage-baseline/v2");
    expect(repricingRecalculationReason(job)).toBe("legacy-ev-first-baseline");
    expect(repricingRecalculationReason(await rpcLoadJob(a, pvJob.job_id))).toBeNull();

    // Viewing: the stored evaluation opens with its stored result.
    const [stored] = await rpcLoadPricings(a, pvJob.job_id);
    const shown = await loadStoredPricedJob(legacy, {
      sourceCalculationId: pvJob.source_calculation_id, jobId: pvJob.job_id, pricingId: stored.pricing_id,
    });
    expect(shown.document.scenarios.length).toBeGreaterThan(0);

    // Pricing: refused before any write, also for prices that were stored before.
    const writes: string[] = [];
    const limited: SpeicherwertServerContext = {
      ...ctxA, reader: legacy, writer: { client: rpcClient(service, writes), userId: ctxA.writer.userId },
    };
    expect(await errorCode(priceCompletedJob(limited, pvJob.job_id, assumptions))).toBe("PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE");
    expect(writes).toEqual([]);
  }, 60_000);

  it("carries the corrected EV-first baseline through a persisted ledger", async () => {
    const job = createdJob(await createSpeicherwertJob(ctxA, sources.evFirst, { nominalCapacitiesKwh: [3, 10] }));
    expect(job.source_ev_first).toBe(true);
    expect(job.source_zero_storage_baseline_version).toBe("zero-storage-baseline/v3");
    expect(job.zero_storage_baseline_version).toBe("zero-storage-baseline/v3");
    expect(await runToCompletion(ctxA, job.job_id)).toEqual(["block-stored", "block-stored", "complete"]);
    expect((await rpcLoadJob(a, job.job_id)).status).toBe("complete");
    const { ledger } = await loadCompletedLedger(a, job.job_id);
    expect(ledger.zeroStorageBaselineVersion).toBe("zero-storage-baseline/v3");
    expect(canonicalJson(ledger)).toBe(canonicalJson(await referenceRun(job, (y) => seasonalPv(y))));
  }, 240_000);

  it("account summaries: newest saved evaluation per source, same source verdict as assessSourceCalculations", async () => {
    // Migration 20261217120000 (Hub account pages).
    const applied = await query(
      "select count(*) from supabase_migrations.schema_migrations where version = '20261217120000';",
    );
    if (applied !== "1") throw new Error("Migration 20261217120000 is not applied locally");

    // Newest pricing of the completed jobs of sources.pv, straight from the tables.
    const [newestPricing, newestJob, count] = (await query(
      `select p.id || '|' || p.job_id || '|' || (select count(*) from private.speicherwert_pricings p2
              join private.speicherwert_jobs j2 on j2.id = p2.job_id
             where j2.source_calculation_id = '${sources.pv.id}' and j2.status = 'complete')
         from private.speicherwert_pricings p join private.speicherwert_jobs j on j.id = p.job_id
        where j.source_calculation_id = '${sources.pv.id}' and j.status = 'complete'
        order by p.created_at desc, p.id desc limit 1;`,
    )).split("|");
    const { data: listA, error: listError } = await clientA.rpc("list_speicherwert_evaluations");
    expect(listError).toBeNull();
    const rows = (listA ?? []) as Array<Record<string, unknown>>;
    // evFirst has a completed job without any pricing: not listed.
    expect(rows.map((r) => r.source_calculation_id)).toEqual([sources.pv.id]);
    expect(rows[0]).toMatchObject({
      job_id: newestJob,
      pricing_id: newestPricing,
      evaluation_count: Number(count),
      import_ct_per_kwh: 42,
      feed_in_ct_per_kwh: 7.86,
    });
    // The listed ids reopen exactly that stored pricing, with reads only.
    const readLog: string[] = [];
    const reopened = await loadStoredPricedJob(rpcClient(clientA, readLog), {
      sourceCalculationId: sources.pv.id,
      jobId: newestJob,
      pricingId: newestPricing,
    });
    expect(reopened.pricingId).toBe(newestPricing);
    expect(reopened.assumptions).toMatchObject({ importTariff: { grossVariablePriceEurPerKwh: 0.42 } });
    expect(new Set(readLog)).toEqual(new Set(["load_speicherwert_job", "load_speicherwert_pricings", "load_speicherwert_ledger"]));
    // Mixed ids: a job of another source, or a pricing of another job, is "not found".
    expect(await errorCode(loadStoredPricedJob(a, {
      sourceCalculationId: sources.evFirst.id, jobId: newestJob, pricingId: newestPricing,
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await errorCode(loadStoredPricedJob(a, {
      sourceCalculationId: sources.pv.id, jobId: newestJob, pricingId: crypto.randomUUID(),
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    // Another account: nothing listed, nothing reopened.
    const { data: listB } = await clientB.rpc("list_speicherwert_evaluations");
    expect(listB ?? []).toEqual([]);
    expect(await errorCode(loadStoredPricedJob(b, {
      sourceCalculationId: sources.pv.id, jobId: newestJob, pricingId: newestPricing,
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await rawRpcError(anon, "list_speicherwert_evaluations", {})).not.toBe("OK");

    // Source verdict: SQL (for the Hub) equals TS (SPEICHERWERT), on the rows as stored now.
    const ids = Object.values(sources).map((s) => s.id);
    const { data: fresh, error: freshError } = await clientA
      .from("calculations")
      .select("id, product_key, input, result_snapshot, result_schema_version, battery_model_version")
      .in("id", ids);
    expect(freshError).toBeNull();
    const ts = await assessSourceCalculations(ctxA.writer, (fresh ?? []) as SourceCalculationRow[]);
    const sql = (await callWrite(ctxA.writer, "check_speicherwert_eligibility", { p_calculation_ids: ids })) as Array<{
      calculation_id: string;
      status: string;
      reason: string | null;
    }>;
    expect(sql).toHaveLength(ids.length);
    for (const item of sql) {
      const expected = ts.get(item.calculation_id);
      const tag = Object.keys(sources).find((key) => sources[key].id === item.calculation_id);
      expect(expected?.status, tag).not.toBe("check-failed");
      expect({ status: item.status, reason: item.reason }, tag).toEqual({
        status: expected?.status,
        reason: expected?.status === "recalculation-required" ? expected.reason : null,
      });
    }
    expect(new Set(sql.map((item) => item.status))).toEqual(new Set(["usable", "recalculation-required", "invalid"]));
    // Server-only, bound to the verified user: the browser JWT cannot call it, B's id sees none of A's rows.
    expect(await rawRpcError(clientA, "check_speicherwert_eligibility", { p_user_id: ctxA.writer.userId, p_calculation_ids: ids }))
      .not.toBe("OK");
    expect(await callWrite(ctxB.writer, "check_speicherwert_eligibility", { p_calculation_ids: ids })).toEqual([]);
  }, 60_000);

  it("isolates owners: another account sees and changes nothing", async () => {
    const { data } = await clientB.from("calculations").select("id").eq("id", sources.pv.id);
    expect(data ?? []).toHaveLength(0);
    expect(await errorCode(rpcLoadJob(b, pvJob.job_id))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await rpcLoadLedger(b, pvJob.job_id)).toEqual([]);
    expect(await loadPricings(b, pvJob.job_id)).toEqual([]);
    expect(await errorCode(block(ctxB, pvJob.job_id))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await errorCode(finalizeJob(ctxB, pvJob.job_id))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await errorCode(priceCompletedJob(ctxB, pvJob.job_id, {
      importTariff: { grossVariablePriceEurPerKwh: 0.3 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.08 }] },
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    // B's server context cannot even read A's provenance status, so no job can be built from it.
    expect(await errorCode(createSpeicherwertJob(ctxB, sources.pv))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect((await rpcLoadJob(a, pvJob.job_id)).status).toBe("complete");
  }, 60_000);

  it("removes the job, ledger and pricings with the source calculation", async () => {
    const { error } = await clientA.from("calculations").delete().eq("id", sources.pv.id);
    expect(error).toBeNull();
    for (const id of [pvJob.job_id, pvJob2.job_id, conflictJob.job_id, fenceJob.job_id]) {
      expect(await errorCode(rpcLoadJob(a, id))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
      const counts = await query(
        `select (select count(*) from private.speicherwert_jobs where id = '${id}') || ',' ||
                (select count(*) from private.speicherwert_ledger_years where job_id = '${id}') || ',' ||
                (select count(*) from private.speicherwert_pricings where job_id = '${id}');`,
      );
      expect(counts).toBe("0,0,0");
    }
    expect(await query(
      `select count(*) from private.speicherwert_jobs where source_calculation_id = '${sources.evFirst.id}';`,
    )).not.toBe("0");
  });
});
