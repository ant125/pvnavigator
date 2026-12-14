/**
 * Speicherwert persistence through the local Supabase API (B9).
 *
 * Requires `supabase start` (127.0.0.1:54321, migration 20261213120000
 * applied) and the local `supabase_db_pvnavigator-local` container; refuses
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
 * when missing), concurrent and retried chunk writes, conflict refusal,
 * incomplete jobs, finalization, exact round trip against a single
 * in-process run, repricing, EV-first baseline marker, owner isolation and
 * cascade on source deletion.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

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
  buildJobInput,
  callRpc,
  callWrite,
  canonicalJson,
  checkSourceProvenance,
  createSpeicherwertJob,
  createSpeicherwertServerContext,
  encodeJsonPayload,
  finalizeJob,
  jobChunkWindows,
  ledgerManifestSha256,
  loadCompletedLedger,
  loadPricings,
  PAYLOAD_CAPS,
  priceCompletedJob,
  rpcCreateJob,
  rpcLoadJob,
  rpcLoadLedger,
  runJobChunk,
  scenarioInputFromJob,
  sha256Hex,
  SpeicherwertStoreError,
  type CreateJobResult,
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

const progress = { onProgress: yieldToEventLoop };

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
  let ctxB: SpeicherwertServerContext;
  const sources: Record<string, SourceCalculationRow> = {};
  const sourcePvSha: Record<string, string> = {};
  let pvJob: SpeicherwertJobSummary;
  let conflictJob: SpeicherwertJobSummary;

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
      nominalCapacitiesKwh: capacities,
    });
  }

  beforeAll(async () => {
    checksumBefore = await query(CHECKSUM_SQL);
    const applied = await query(
      "select count(*) from supabase_migrations.schema_migrations where version = '20261213120000';",
    );
    if (applied !== "1") throw new Error("Migration 20261213120000 is not applied locally");
    clientA = await signUp(emailA);
    clientB = await signUp(emailB);
    anon = newClient();
    service = newClient(await localServiceRoleKey());
    a = rpcClient(clientA);
    b = rpcClient(clientB);
    ctxA = await createSpeicherwertServerContext(sessionClient(clientA), rpcClient(service));
    ctxB = await createSpeicherwertServerContext(sessionClient(clientB), rpcClient(service));

    const plainSnap = { householdLoadPipeline: PIPELINE, ev: { enabled: false } };
    const evInput = storedInput({ ev: EV_FIRST_INPUT });
    const evSnap = { householdLoadPipeline: PIPELINE, ev: { enabled: true, chargingStrategy: "pv-surplus" } };
    await record("plain", { input: storedInput(), snapshot: plainSnap }, false);
    await record("pv", { input: storedInput(), snapshot: plainSnap }, true);
    await record("evFirst", { input: evInput, snapshot: { ...evSnap, zero_storage_baseline_version: "zero-storage-baseline/v2" } }, true);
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
        .update({ input: { ...sources.editInput.input, annualConsumptionKWh: 4321 } })
        .eq("id", sources.editInput.id);
      expect(editedInput.error).toBeNull();
      const editedSnapshot = await clientA
        .from("calculations")
        .update({ result_snapshot: { ...sources.editSnapshot.result_snapshot, edited: true } })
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
    const writes: Array<[string, Record<string, unknown>]> = [
      ["create_speicherwert_job", { p_user_id: userA, p_source_calculation_id: sources.pv.id, p_job_input: jobInputFor("pv", CAPS) }],
      ["store_speicherwert_ledger_header", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_format_version: "speicherwert-ledger-header/v1",
        p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
        p_uncompressed_bytes: header.uncompressedBytes,
      }],
      ["store_speicherwert_ledger_year", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_operating_year: 1, p_format_version: "speicherwert-ledger-year/v1",
        p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
        p_uncompressed_bytes: header.uncompressedBytes, p_header_content_sha256: header.contentSha256,
        p_pv_sha256: pvJob.pv_sha256,
      }],
      ["finalize_speicherwert_job", {
        p_user_id: userA, p_job_id: pvJob.job_id, p_ledger_sha256: sha256Hex("x"),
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
    expect(await errorCode(callWrite(ctxB.writer, "store_speicherwert_ledger_header", {
      p_job_id: pvJob.job_id, p_format_version: "speicherwert-ledger-header/v1",
      p_payload_base64: header.base64, p_sha256: header.sha256, p_content_sha256: header.contentSha256,
      p_uncompressed_bytes: header.uncompressedBytes,
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    // A raw service-role call without a user id is refused.
    expect(await rawRpcError(service, "create_speicherwert_job", {
      p_user_id: null, p_source_calculation_id: sources.pv.id, p_job_input: jobInputFor("pv", CAPS),
    })).toMatch(/PVN_SPEICHERWERT_UNAUTHENTICATED/);
    expect((await rpcLoadJob(a, pvJob.job_id)).ledger_years).toEqual([]);
  });

  it("concurrent identical writes of one ledger year store it once; conflicting content is refused", async () => {
    conflictJob = createdJob(await createSpeicherwertJob(ctxA, sources.pv, { nominalCapacitiesKwh: [3, 6] }));
    expect(conflictJob.job_id).not.toBe(pvJob.job_id);
    expect((await runJobChunk(ctxA, conflictJob.job_id, [1], progress)).years.map((y) => y.status)).toEqual(["stored"]);
    const header = (await rpcLoadLedger(a, conflictJob.job_id)).find((r) => r.part === "header")!;
    const doc = { formatVersion: "speicherwert-ledger-year/v1", operatingYear: 2, results: [{ marker: 2 }] };
    const encoded = encodeJsonPayload(doc, PAYLOAD_CAPS.year);
    const args = (e: typeof encoded, year: number) => ({
      p_job_id: conflictJob.job_id,
      p_operating_year: year,
      p_format_version: "speicherwert-ledger-year/v1",
      p_payload_base64: e.base64,
      p_sha256: e.sha256,
      p_content_sha256: e.contentSha256,
      p_uncompressed_bytes: e.uncompressedBytes,
      p_header_content_sha256: header.content_sha256,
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
    // A structurally wrong ledger can never be finalized: the TS validator stops it first.
    for (const w of [[4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15]]) await runJobChunk(ctxA, conflictJob.job_id, w, progress);
    expect(await errorCode(finalizeJob(ctxA, conflictJob.job_id))).toMatch(/^THROW:/);
    expect((await rpcLoadJob(a, conflictJob.job_id)).status).toBe("pending");
  }, 180_000);

  it("chunk retries and concurrent duplicate chunks are idempotent", async () => {
    const [w1] = jobChunkWindows(pvJob);
    expect(jobChunkWindows(pvJob)).toEqual([[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11, 12, 13, 14, 15]]);
    const duplicate = await Promise.all([runJobChunk(ctxA, pvJob.job_id, w1, progress), runJobChunk(ctxA, pvJob.job_id, w1, progress)]);
    for (const year of w1) {
      const statuses = duplicate.map((d) => d.years.find((y) => y.operatingYear === year)!.status).sort();
      expect(statuses, `year ${year}`).toEqual(["stored", "unchanged"]);
    }
    expect(duplicate.map((d) => d.header).sort()).toEqual(["stored", "unchanged"]);
    const retry = await runJobChunk(ctxA, pvJob.job_id, w1, progress);
    expect(retry.header).toBe("unchanged");
    expect(retry.years.every((y) => y.status === "unchanged")).toBe(true);
    expect(retry.validation.status).toBe("passed");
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

  let reference: OperatingYearSimulationResult;

  it("finalizes after all years 1–15 and round-trips the exact single-run ledger", async () => {
    const [, w2, w3] = jobChunkWindows(pvJob);
    await Promise.all([runJobChunk(ctxA, pvJob.job_id, w2, progress), runJobChunk(ctxA, pvJob.job_id, w3, progress)]);
    const finals = await Promise.all([finalizeJob(ctxA, pvJob.job_id), finalizeJob(ctxA, pvJob.job_id)]);
    expect(finals.every((f) => f.status === "complete")).toBe(true);
    expect(finals.filter((f) => f.finalized === true)).toHaveLength(1);
    expect(finals[0].ledger_sha256).toBe(finals[1].ledger_sha256);
    expect(finals[0].validation).toMatchObject({
      validator: "speicherwert-ledger-validation/v1",
      status: "passed",
      rowsChecked: 15 * CAPS.length * 15,
    });

    const { job, ledger } = await loadCompletedLedger(a, pvJob.job_id);
    reference = await referenceRun(job, (y) => seasonalPv(y));
    expect(canonicalJson(ledger)).toBe(canonicalJson(reference));
    expect(ledger.zeroStorageBaselineVersion).toBeUndefined();

    // Completed: further chunk writes are no-ops when identical.
    const late = await runJobChunk(ctxA, pvJob.job_id, [7], progress);
    expect(late.years[0].status).toBe("unchanged");
    expect((await finalizeJob(ctxA, pvJob.job_id)).ledger_sha256).toBe(finals[0].ledger_sha256);
  }, 240_000);

  it("reprices the completed ledger without physics or PV access", async () => {
    const readLog: string[] = [];
    const writeLog: string[] = [];
    const logged: SpeicherwertServerContext = {
      reader: rpcClient(clientA, readLog),
      writer: { client: rpcClient(service, writeLog), userId: ctxA.writer.userId },
    };
    const base = {
      importTariff: { grossVariablePriceEurPerKwh: 0.34 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }] },
    };
    const first = await priceCompletedJob(logged, pvJob.job_id, base);
    const retry = await priceCompletedJob(logged, pvJob.job_id, base);
    const higher = await priceCompletedJob(logged, pvJob.job_id, { ...base, importTariff: { grossVariablePriceEurPerKwh: 0.42 } });
    expect([first.status, retry.status, higher.status]).toEqual(["stored", "unchanged", "stored"]);
    expect(retry.pricingId).toBe(first.pricingId);
    expect(new Set(readLog)).toEqual(new Set(["load_speicherwert_job", "load_speicherwert_ledger"]));
    expect(new Set(writeLog)).toEqual(new Set(["store_speicherwert_pricing"]));
    expect(canonicalJson(first.document.scenarios)).toBe(canonicalJson(calculateStorageBenefitScenarios(reference, base)));
    const stored = await loadPricings(a, pvJob.job_id);
    expect(stored).toHaveLength(2);
    expect(canonicalJson(stored[0].document)).toBe(canonicalJson(first.document));
    expect(stored.every((p) => p.document.ledgerSha256 === first.document.ledgerSha256)).toBe(true);
  }, 60_000);

  it("carries the corrected EV-first baseline through a persisted ledger", async () => {
    const job = createdJob(await createSpeicherwertJob(ctxA, sources.evFirst, { nominalCapacitiesKwh: [3, 10] }));
    expect(job.source_ev_first).toBe(true);
    expect(job.source_zero_storage_baseline_version).toBe("zero-storage-baseline/v2");
    for (const w of jobChunkWindows(job)) await runJobChunk(ctxA, job.job_id, w, progress);
    expect((await finalizeJob(ctxA, job.job_id)).status).toBe("complete");
    const { ledger } = await loadCompletedLedger(a, job.job_id);
    expect(ledger.zeroStorageBaselineVersion).toBe("zero-storage-baseline/v2");
    expect(canonicalJson(ledger)).toBe(canonicalJson(await referenceRun(job, (y) => seasonalPv(y))));
  }, 240_000);

  it("isolates owners: another account sees and changes nothing", async () => {
    const { data } = await clientB.from("calculations").select("id").eq("id", sources.pv.id);
    expect(data ?? []).toHaveLength(0);
    expect(await errorCode(rpcLoadJob(b, pvJob.job_id))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await rpcLoadLedger(b, pvJob.job_id)).toEqual([]);
    expect(await loadPricings(b, pvJob.job_id)).toEqual([]);
    expect(await errorCode(runJobChunk(ctxB, pvJob.job_id, [1]))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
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
    for (const id of [pvJob.job_id, conflictJob.job_id]) {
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
