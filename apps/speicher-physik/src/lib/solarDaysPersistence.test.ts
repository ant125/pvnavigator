import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import {
  calculationAddress,
  recordCompletedCalculation,
  type AccessRpcClient,
} from "./calculationAccess";
import { nonLeapCivilHourIndex } from "../../../../packages/pvgis-adapter";
import {
  encodeSolarDays,
  type SolarHourInput,
} from "./solarDaysArtifact";
import {
  loadRecordedSolarDays,
  storeRecordedSolarDays,
} from "./solarDaysStore";
import { buildSolarDayView } from "./solarDaysView";

const exec = promisify(execFile);

const YEAR_GZIP =
  "H4sIAAAAAAAAEysuSM1Mzkgt0k0vSs2rStWtTE0s0i1OLcpMLdYvMwQAjtiFMR4AAAA=";
const YEAR_SHA =
  "ad29b2c28ef42e43d09ffd95a321d5ca8bce9eabcf7a9736695d7aedf86797a7";

function localSupabase(): { url: string; anonKey: string } {
  const file = readFileSync(
    resolve(process.cwd(), ".env.development.local"),
    "utf8",
  );
  const values = new Map<string, string>();
  for (const line of file.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const [key, ...rest] = trimmed.split("=");
    values.set(key, rest.join("=").trim().replace(/^"|"$/g, ""));
  }
  const url = values.get("NEXT_PUBLIC_SUPABASE_URL") ?? "";
  const anonKey = values.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") ?? "";
  if (!url.startsWith("http://127.0.0.1:54321") || anonKey.length < 20) {
    throw new Error("Solar-days API test requires the local Supabase URL");
  }
  return { url, anonKey };
}

function asAccess(client: SupabaseClient): AccessRpcClient {
  return { rpc: (fn, args) => client.rpc(fn, args) };
}

async function query(statement: string): Promise<string> {
  const { stdout } = await exec(
    "docker",
    [
      "exec",
      "-i",
      "supabase_db_pvnavigator-local",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-tA",
      "-c",
      statement,
    ],
    { timeout: 30_000 },
  );
  return stdout.trim();
}

function quietHour(): SolarHourInput {
  return {
    globalKwhM2: 0,
    beamKwhM2: 0,
    diffuseKwhM2: 0,
    reflectedKwhM2: 0,
    sunElevationDeg: 0,
    temperatureC: 1,
    windSpeedMs: null,
    reconstructed: null,
  };
}

function energyHour(
  beam: number,
  diffuse: number,
  reflected: number,
  elevation: number,
  temperature: number,
): SolarHourInput {
  return {
    globalKwhM2: beam + diffuse + reflected,
    beamKwhM2: beam,
    diffuseKwhM2: diffuse,
    reflectedKwhM2: reflected,
    sunElevationDeg: elevation,
    temperatureC: temperature,
    windSpeedMs: null,
    reconstructed: null,
  };
}

function referenceHours(): SolarHourInput[] {
  const hours = Array.from({ length: 8760 }, quietHour);
  const december17 = nonLeapCivilHourIndex(12, 17, 0);
  hours[december17 + 10] = energyHour(0.01, 0.347, 0, 18.27, 4.75);
  for (let hour = 11; hour <= 16; hour++) {
    hours[december17 + hour] = energyHour(0, 0, 0, 1, 4.75);
  }
  const december20 = nonLeapCivilHourIndex(12, 20, 0);
  hours[december20 + 10] = energyHour(0.95707, 0.45, 0.008, 18.19, 1.59);
  for (let hour = 11; hour <= 16; hour++) {
    hours[december20 + hour] = energyHour(0, 0, 0, 1, 1.59);
  }
  const springGap = nonLeapCivilHourIndex(3, 26, 2);
  hours[springGap] = {
    globalKwhM2: null,
    beamKwhM2: null,
    diffuseKwhM2: null,
    reflectedKwhM2: null,
    sunElevationDeg: null,
    temperatureC: null,
    windSpeedMs: null,
    reconstructed: null,
  };
  return hours;
}

const input: HouseholdCalculationInput = {
  annualConsumptionKWh: 4500,
  pvSystemKwP: 7,
  street: "Solarprüfung",
  houseNumber: "3",
  postalCode: "86150",
  city: "Augsburg",
  tiltDeg: 30,
  azimuthDeg: 180,
  backupReserveKwh: 0,
};

describe("solar days through the local Supabase API", () => {
  const stamp = crypto.randomUUID().slice(0, 8);
  const emailA = `solar-3c-a-${stamp}@example.com`;
  const emailB = `solar-3c-b-${stamp}@example.com`;
  let url = "";
  let anonKey = "";
  let owner: SupabaseClient;
  let other: SupabaseClient;
  let calculationId = "";
  let checksumBefore = "";
  let legacyId = "";
  let legacySnapshot = "";
  let storedRpcMs = 0;

  beforeAll(async () => {
    const local = localSupabase();
    url = local.url;
    anonKey = local.anonKey;
    checksumBefore = await query(
      "select count(*)::text || ' ' || md5(coalesce(string_agg(c.id::text || '|' || c.updated_at::text || '|' || md5(c.result_snapshot::text), ',' order by c.id), '')) from public.calculations c left join auth.users u on u.id = c.user_id where u.email is null or u.email not like '%@example.com';",
    );

    const signUp = async (email: string) => {
      const client = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const created = await client.auth.signUp({
        email,
        password: `SolarDays-${crypto.randomUUID()}`,
      });
      if (created.error || !created.data.session) {
        throw new Error(created.error?.message ?? "local signup returned no session");
      }
      return client;
    };
    owner = await signUp(emailA);
    other = await signUp(emailB);

    // Seed an older sibling report in this suite so the delete-isolation check
    // does not depend on leftover rows from a previous local database.
    const older = await recordCompletedCalculation(asAccess(owner), {
      address: calculationAddress({
        ...input,
        houseNumber: "1",
        street: "Solarprüfung-Alt",
      }),
      row: {
        product_key: "speicher_grenze",
        name: "Solarprüfung Alt",
        input: {},
        result_snapshot: { legacyReport: true, marker: `older-${stamp}` },
        input_schema_version: "speicher-grenze-input/v1",
        result_schema_version: "speicher-grenze-result/v2",
        summary_address: "Solarprüfung-Alt 1, 86150 Augsburg",
        summary_pv_kwp: 7,
        summary_consumption_kwh: 4500,
      },
    });
    if (older.status !== "recorded") {
      throw new Error(`older report was not recorded (${older.status})`);
    }
    legacyId = older.calculationId;
    legacySnapshot = await query(
      `select md5(result_snapshot::text) from public.calculations where id = '${legacyId}';`,
    );
    if (!legacyId || !legacySnapshot) {
      throw new Error("older report seed is missing id or snapshot checksum");
    }

    const recorded = await recordCompletedCalculation(asAccess(owner), {
      address: calculationAddress(input),
      row: {
        product_key: "speicher_grenze",
        name: "Solarprüfung",
        input: {},
        result_snapshot: { legacyReport: true },
        input_schema_version: "speicher-grenze-input/v1",
        result_schema_version: "speicher-grenze-result/v2",
        summary_address: "Solarprüfung 3, 86150 Augsburg",
        summary_pv_kwp: 7,
        summary_consumption_kwh: 4500,
      },
    });
    if (recorded.status !== "recorded") {
      throw new Error(`report was not recorded (${recorded.status})`);
    }
    calculationId = recorded.calculationId;
    const year = await owner.rpc("store_calculation_year_series", {
      p_calculation_id: calculationId,
      p_format_version: "speicher-grenze-year-series/v1",
      p_weather_year: 2006,
      p_payload_base64: YEAR_GZIP,
      p_sha256: YEAR_SHA,
      p_uncompressed_bytes: 32,
    });
    if (year.error) throw new Error(year.error.message);
  }, 60_000);

  afterAll(async () => {
    const emails = [emailA, emailB].filter((email) =>
      /^solar-3c-[ab]-[0-9a-f]{8}@example\.com$/.test(email),
    );
    if (emails.length === 0) return;
    const list = emails.map((email) => `'${email}'`).join(", ");
    await query(`delete from auth.users where email in (${list});`);
    const checksumAfter = await query(
      "select count(*)::text || ' ' || md5(coalesce(string_agg(c.id::text || '|' || c.updated_at::text || '|' || md5(c.result_snapshot::text), ',' order by c.id), '')) from public.calculations c left join auth.users u on u.id = c.user_id where u.email is null or u.email not like '%@example.com';",
    );
    if (checksumBefore && checksumAfter !== checksumBefore) {
      throw new Error("existing local calculations changed");
    }
  });

  it("stores the prepared year and returns one December day to its owner", async () => {
    const encoded = encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: false,
      reconstructedPresent: false,
      hours: referenceHours(),
    });
    const stored = await storeRecordedSolarDays(asAccess(owner), {
      calculationId,
      solarDays: {
        status: "ready",
        weatherYear: 2006,
        encoded,
        fetchMs: 0,
        radiationDatabase: "PVGIS-SARAH2",
        temperatureDatabase: "ERA5",
        optionalFields: { windSpeed: false, reconstructedFlag: false },
      },
    });
    storedRpcMs = stored.rpcMs;
    expect(stored.status).toBe("stored");
    expect(stored.gzipBytes).toBe(encoded.gzipBytes);
    expect(stored.jsonBytes).toBe(encoded.jsonBytes);

    const loaded = await loadRecordedSolarDays(asAccess(owner), calculationId);
    expect(loaded.status).toBe("ready");
    if (loaded.status !== "ready") return;
    expect(loaded.document.days).toHaveLength(365);
    expect(loaded.document.months).toHaveLength(12);
    expect(loaded.document.hourly.globalKwhM2).toHaveLength(8760);
    expect(loaded.sha256).toBe(encoded.sha256);

    const day17 = buildSolarDayView(loaded.document, 12, 17);
    const day20 = buildSolarDayView(loaded.document, 12, 20, {
      includeHours: true,
    });
    expect(day17.globalKwhM2).toBeCloseTo(0.357, 6);
    expect(day17.directFractionPercent).toBeCloseTo(2.801120448179272, 6);
    expect(day17.sunElevationHours).toBe(7);
    expect(day20.globalKwhM2).toBeCloseTo(1.41507, 6);
    expect(day20.directFractionPercent).toBeCloseTo(67.6341099733582, 6);
    expect(day20.hours).toHaveLength(24);
    const spring = buildSolarDayView(loaded.document, 3, 26, {
      includeHours: true,
    });
    expect(spring.hours?.[2]?.temperatureC).toBeNull();
    expect(JSON.stringify(day17)).not.toContain("48.38067");

    const varied = referenceHours();
    let noise = 1;
    for (let index = 0; index < varied.length; index++) {
      const sample = varied[index];
      if (!sample || sample.globalKwhM2 === null) continue;
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
      const beam = (noise % 10000) / 10000;
      const diffuse = ((noise >>> 8) % 10000) / 10000;
      const reflected = ((noise >>> 16) % 1000) / 10000;
      varied[index] = energyHour(
        beam,
        diffuse,
        reflected,
        (noise % 9000) / 100,
        ((noise >>> 4) % 4000) / 100 - 10,
      );
    }
    const bulky = encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: false,
      reconstructedPresent: false,
      hours: varied,
    });
    const bulkyStored = await storeRecordedSolarDays(asAccess(owner), {
      calculationId,
      solarDays: {
        status: "ready",
        weatherYear: 2006,
        encoded: bulky,
        fetchMs: 0,
        radiationDatabase: "PVGIS-SARAH2",
        temperatureDatabase: "ERA5",
        optionalFields: { windSpeed: false, reconstructedFlag: false },
      },
    });
    expect(bulkyStored.status).toBe("stored");
    await storeRecordedSolarDays(asAccess(owner), {
      calculationId,
      solarDays: {
        status: "ready",
        weatherYear: 2006,
        encoded,
        fetchMs: 0,
        radiationDatabase: "PVGIS-SARAH2",
        temperatureDatabase: "ERA5",
        optionalFields: { windSpeed: false, reconstructedFlag: false },
      },
    });

    console.info(
      JSON.stringify({
        event: "solar-days-store-benchmark",
        gzipBytes: stored.gzipBytes,
        jsonBytes: stored.jsonBytes,
        rpcMs: Number(stored.rpcMs.toFixed(1)),
        bulkyGzipBytes: bulkyStored.gzipBytes,
        bulkyJsonBytes: bulkyStored.jsonBytes,
        bulkyRpcMs: Number(bulkyStored.rpcMs.toFixed(1)),
        decodeMs: Number(loaded.decodeMs.toFixed(1)),
        dayBytes: Buffer.byteLength(JSON.stringify(day17)),
      }),
    );
  }, 60_000);

  it("refuses the other account, an anonymous caller, and the private table", async () => {
    const foreign = await loadRecordedSolarDays(asAccess(other), calculationId);
    expect(foreign).toMatchObject({ status: "unavailable", reason: "missing" });
    const missing = await loadRecordedSolarDays(
      asAccess(other),
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(missing).toMatchObject({ status: "unavailable", reason: "missing" });

    const overwrite = await other.rpc("store_calculation_solar_days", {
      p_calculation_id: calculationId,
      p_format_version: "speicher-grenze-solar-days/v1",
      p_weather_year: 2006,
      p_payload_base64: YEAR_GZIP,
      p_sha256: YEAR_SHA,
      p_uncompressed_bytes: 32,
    });
    expect(overwrite.error?.message).toContain("PVN_SOLAR_DAYS_NOT_FOUND");

    const anon = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const anonymous = await anon.rpc("load_calculation_solar_days", {
      p_calculation_id: calculationId,
    });
    expect(anonymous.error).not.toBeNull();

    const direct = await owner.schema("private").from("calculation_solar_days").select("calculation_id");
    expect(direct.error).not.toBeNull();
    expect(direct.data).toBeNull();
  });

  it("rejects a bad checksum and a payload above the gzip cap", async () => {
    const encoded = encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: false,
      reconstructedPresent: false,
      hours: referenceHours(),
    });
    const bad = await owner.rpc("store_calculation_solar_days", {
      p_calculation_id: calculationId,
      p_format_version: "speicher-grenze-solar-days/v1",
      p_weather_year: 2006,
      p_payload_base64: Buffer.from(encoded.bytes).toString("base64"),
      p_sha256: `${encoded.sha256.slice(0, 63)}${encoded.sha256.endsWith("0") ? "1" : "0"}`,
      p_uncompressed_bytes: encoded.jsonBytes,
    });
    expect(bad.error?.message).toContain("PVN_SOLAR_DAYS_CHECKSUM");

    const oversized = await owner.rpc("store_calculation_solar_days", {
      p_calculation_id: calculationId,
      p_format_version: "speicher-grenze-solar-days/v1",
      p_weather_year: 2006,
      p_payload_base64: "A".repeat(1_398_104),
      p_sha256: encoded.sha256,
      p_uncompressed_bytes: encoded.jsonBytes,
    });
    expect(oversized.error?.message).toContain("PVN_SOLAR_DAYS_SIZE");

    const still = await loadRecordedSolarDays(asAccess(owner), calculationId);
    expect(still.status).toBe("ready");
    if (still.status === "ready") {
      expect(still.sha256).toBe(encoded.sha256);
    }
    expect(storedRpcMs).toBeGreaterThanOrEqual(0);
  }, 60_000);

  it("removes the solar artifact with the calculation and leaves older reports unchanged", async () => {
    const removed = await owner.from("calculations").delete().eq("id", calculationId);
    expect(removed.error).toBeNull();
    const remaining = await query(
      `select count(*) from private.calculation_solar_days where calculation_id = '${calculationId}';`,
    );
    expect(remaining).toBe("0");
    const legacy = await query(
      `select md5(result_snapshot::text) from public.calculations where id = '${legacyId}';`,
    );
    expect(legacy).toBe(legacySnapshot);
    const gone = await loadRecordedSolarDays(asAccess(owner), calculationId);
    expect(gone).toMatchObject({ status: "unavailable", reason: "missing" });
  });
});
