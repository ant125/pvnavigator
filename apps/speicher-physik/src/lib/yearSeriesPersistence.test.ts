import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { commuterEvInput } from "@/test/evFixtures";
import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "../../../../packages/pv-core";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import {
  calculationAddress,
  recordCompletedCalculation,
  type AccessRpcClient,
} from "./calculationAccess";
import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import { mapCompletedCalculation } from "./persistCompletedCalculation";
import type { TechnicalDayProfilesReady } from "./technicalDayProfiles";
import {
  loadRecordedYearSeries,
  storeRecordedYearSeries,
} from "./yearSeriesStore";
import { buildYearSeriesDay, buildYearSeriesSummary } from "./yearSeriesView";

const exec = promisify(execFile);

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
    throw new Error("Year-series API test requires the local Supabase URL");
  }
  return { url, anonKey };
}

function asAccess(client: SupabaseClient): AccessRpcClient {
  return {
    rpc: (fn, args) => client.rpc(fn, args),
  };
}

async function signUp(url: string, anonKey: string, email: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const password = `YearSeries-${crypto.randomUUID()}`;
  const created = await client.auth.signUp({ email, password });
  if (created.error || !created.data.session) {
    throw new Error(created.error?.message ?? "local signup returned no session");
  }
  return client;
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

async function sql(statement: string): Promise<void> {
  await query(statement);
}

function syntheticPv(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const day = Math.floor(i / 96);
    const hour = Math.floor((i % 96) / 4);
    const season = day >= 120 && day < 250 ? 1 : 0.2;
    out[i] = hour >= 9 && hour < 16 ? 1.6 * season : 0;
  }
  return out;
}

const input: HouseholdCalculationInput = {
  annualConsumptionKWh: 5000,
  pvSystemKwP: 8,
  street: "Testweg",
  houseNumber: "9",
  postalCode: "86150",
  city: "Augsburg",
  tiltDeg: 30,
  azimuthDeg: 180,
  heatPumpEnabled: true,
  heatPumpConsumptionKWh: 2500,
  heatPumpTechnology: "luftwasser",
  heatPumpDhwService: "space_heat_and_dhw",
  ev: commuterEvInput(),
  backupReserveKwh: 0,
};

describe("year series through the local Supabase API", () => {
  const stamp = crypto.randomUUID().slice(0, 8);
  const emailA = `year-1d-a-${stamp}@example.com`;
  const emailB = `year-1d-b-${stamp}@example.com`;
  let owner: SupabaseClient;
  let other: SupabaseClient;
  let calculationId = "";
  let failedId = "";
  let checksumBefore = "";
  let stored: Awaited<ReturnType<typeof storeRecordedYearSeries>>;
  let simulated: Awaited<ReturnType<typeof calculateSpeicherResult>>;

  beforeAll(async () => {
    const { url, anonKey } = localSupabase();
    checksumBefore = await query(
      "select count(*)::text || ' ' || md5(coalesce(string_agg(c.id::text || '|' || c.updated_at::text || '|' || md5(c.result_snapshot::text), ',' order by c.id), '')) from public.calculations c left join auth.users u on u.id = c.user_id where u.email is null or u.email not like '%@example.com';",
    );

    simulated = await calculateSpeicherResult({
      ...input,
      latitude: 48.37,
      longitude: 10.9,
      getPvForYear: () => syntheticPv(),
      years: [2014, 2016],
      batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
    });
    if (!simulated.yearSeries) {
      const profiles = simulated.dayProfiles;
      const detail =
        profiles.status === "unavailable"
          ? `${profiles.reason} capacity ${profiles.technicalCapacityKwh} sizes ${profiles.simulatedBatterySizesKwh.at(-1)}`
          : profiles.status;
      throw new Error(`year series missing: ${detail}`);
    }
    owner = await signUp(url, anonKey, emailA);
    other = await signUp(url, anonKey, emailB);
    const payload = {
      verifiedResult: simulated.verifiedResult,
      speicherGrenz: simulated.speicherGrenz,
      robustness: simulated.robustness,
      wasserWasserRobustness: simulated.wasserWasserRobustness,
      displayAddress: "Testweg 9, 86150 Augsburg",
      heatPump: simulated.heatPump,
      ev: simulated.ev,
      dayProfiles: simulated.dayProfiles,
      householdLoadPipeline: simulated.householdLoadPipeline,
    };
    const mapped = mapCompletedCalculation({
      userId: "ignored",
      input,
      payload,
    });
    const row: Record<string, unknown> = { ...mapped };
    delete row.user_id;
    const recorded = await recordCompletedCalculation(asAccess(owner), {
      address: calculationAddress(input),
      row,
    });
    if (recorded.status !== "recorded") {
      throw new Error(`report was not recorded (${recorded.status})`);
    }
    calculationId = recorded.calculationId;
    stored = await storeRecordedYearSeries(asAccess(owner), {
      calculationId,
      series: simulated.yearSeries,
      householdLoadPipeline: simulated.householdLoadPipeline,
    });

    const failedAddress = calculationAddress({
      ...input,
      houseNumber: "10",
    });
    const failed = await recordCompletedCalculation(asAccess(owner), {
      address: failedAddress,
      row: {
        ...row,
        name: "Upload fehlgeschlagen",
        summary_address: "Testweg 10, 86150 Augsburg",
      },
    });
    if (failed.status !== "recorded") {
      throw new Error(`failed-upload report was not recorded (${failed.status})`);
    }
    failedId = failed.calculationId;
  }, 180_000);

  afterAll(async () => {
    const emails = [emailA, emailB].filter((email) =>
      /^year-1d-[ab]-[0-9a-f]{8}@example\.com$/.test(email),
    );
    if (emails.length === 0) return;
    const list = emails.map((email) => `'${email}'`).join(", ");
    await sql(`delete from auth.users where email in (${list});`);
    const checksumAfter = await query(
      "select count(*)::text || ' ' || md5(coalesce(string_agg(c.id::text || '|' || c.updated_at::text || '|' || md5(c.result_snapshot::text), ',' order by c.id), '')) from public.calculations c left join auth.users u on u.id = c.user_id where u.email is null or u.email not like '%@example.com';",
    );
    if (checksumBefore && checksumAfter !== checksumBefore) {
      throw new Error("existing local calculations changed");
    }
  });

  it("stores the simulated year and reads it back with the same session", async () => {
    expect(stored.status).toBe("stored");
    expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.gzipBytes).toBeGreaterThan(100);
    const started = performance.now();
    const loaded = await loadRecordedYearSeries(asAccess(owner), calculationId);
    const readMs = performance.now() - started;
    expect(loaded.status).toBe("ready");
    if (loaded.status !== "ready") return;
    expect(loaded.sha256).toBe(stored.sha256);
    expect(loaded.gzipBytes).toBe(stored.gzipBytes);
    expect(loaded.document.steps).toBe(35040);
    expect(loaded.document.pvKwh).toHaveLength(35040);
    expect(loaded.document.days).toHaveLength(365);
    expect(loaded.document.months).toHaveLength(12);
    expect(loaded.document.weatherDatabase).toBe("PVGIS-SARAH2");
    expect(loaded.document.technicalCapacityKwh).toBe(
      simulated.yearSeries?.technicalCapacityKwh,
    );

    const profiles = simulated.dayProfiles as TechnicalDayProfilesReady;
    expect(profiles.status).toBe("ready");
    for (const day of [profiles.days.summer, profiles.days.winter]) {
      for (const step of day.intervals) {
        expect(
          Object.is(loaded.document.pvKwh[step.yearIndex], step.pvKwh),
        ).toBe(true);
        expect(
          Object.is(loaded.document.soc[step.yearIndex], step.soc),
        ).toBe(true);
        expect(
          Object.is(loaded.document.loadKwh[step.yearIndex], step.loadKwh),
        ).toBe(true);
        expect(
          Object.is(
            loaded.document.householdKwh[step.yearIndex],
            step.householdLoadKwh,
          ),
        ).toBe(true);
      }
    }

    for (let index = 1; index < loaded.document.days.length; index++) {
      expect(loaded.document.days[index]?.socStartFraction).toBe(
        loaded.document.days[index - 1]?.socEndFraction,
      );
    }

    const summary = buildYearSeriesSummary(loaded.document);
    const june = buildYearSeriesDay(loaded.document, 6, 20);
    const december = buildYearSeriesDay(loaded.document, 12, 20);
    expect(summary.monthCount).toBe(12);
    expect(june.intervals).toHaveLength(96);
    expect(december.intervals).toHaveLength(96);
    expect(june.intervals[0]?.pvKwh).toBe(profiles.days.summer.intervals[0]?.pvKwh);
    expect(december.intervals[10]?.soc).toBe(
      profiles.days.winter.intervals[10]?.soc,
    );
    const dayBytes = Buffer.byteLength(JSON.stringify(june));
    expect(dayBytes).toBeLessThan(100_000);

    const { data: report, error } = await owner
      .from("calculations")
      .select("id, result_schema_version, result_snapshot")
      .eq("id", calculationId)
      .single();
    expect(error).toBeNull();
    expect(report?.result_schema_version).toBe("speicher-grenze-result/v3");
    expect(JSON.stringify(report?.result_snapshot)).not.toContain(
      "speicher-grenze-year-series/v1",
    );

    console.info(
      JSON.stringify({
        event: "year-series-api-benchmark",
        gzipBytes: stored.gzipBytes,
        jsonBytes: stored.jsonBytes,
        encodeMs: Number(stored.encodeMs.toFixed(1)),
        storeRpcMs: Number(stored.rpcMs.toFixed(1)),
        readMs: Number(readMs.toFixed(1)),
        decodeMs: Number(loaded.decodeMs.toFixed(1)),
        dayResponseBytes: dayBytes,
        summaryBytes: Buffer.byteLength(JSON.stringify(summary)),
      }),
    );
  });

  it("refuses the other account and a calculation without a year series", async () => {
    const foreign = await loadRecordedYearSeries(asAccess(other), calculationId);
    expect(foreign.status).toBe("unavailable");
    if (foreign.status === "unavailable") expect(foreign.reason).toBe("missing");
    const denied = await storeRecordedYearSeries(asAccess(other), {
      calculationId,
      series: simulated.yearSeries,
      householdLoadPipeline: simulated.householdLoadPipeline,
    });
    expect(denied.status).toBe("unavailable");
    const again = await loadRecordedYearSeries(asAccess(owner), calculationId);
    expect(again.status).toBe("ready");
    if (again.status === "ready") expect(again.sha256).toBe(stored.sha256);

    const missing = await loadRecordedYearSeries(
      asAccess(owner),
      "33333333-3333-4333-8333-333333333333",
    );
    expect(missing.status).toBe("unavailable");
    const absent = await loadRecordedYearSeries(asAccess(owner), failedId);
    expect(absent.status).toBe("unavailable");
    if (absent.status === "unavailable") expect(absent.reason).toBe("missing");
    const { data: report } = await owner
      .from("calculations")
      .select("id")
      .eq("id", failedId)
      .single();
    expect(report?.id).toBe(failedId);
  });

  it("rejects a damaged gzip payload and keeps the earlier calculations", async () => {
    if (!/^[0-9a-f-]{36}$/.test(calculationId)) {
      throw new Error("calculation id is not a uuid");
    }
    await sql(
      `update private.calculation_year_series
          set payload = set_byte(payload, octet_length(payload) - 1,
                get_byte(payload, octet_length(payload) - 1) # 255)
        where calculation_id = '${calculationId}';`,
    );
    const damaged = await loadRecordedYearSeries(asAccess(owner), calculationId);
    expect(damaged.status).toBe("unavailable");
    if (damaged.status === "unavailable") expect(damaged.reason).toBe("invalid");

    const { data: report } = await owner
      .from("calculations")
      .select("id, result_schema_version")
      .eq("id", calculationId)
      .single();
    expect(report?.id).toBe(calculationId);
    expect(report?.result_schema_version).toBe("speicher-grenze-result/v3");
  });
});

describe("one real PVGIS-SARAH2 weather year", () => {
  it(
    "captures the hourly year from the production PV fetch",
    async () => {
      localSupabase();
      const result = await calculateSpeicherResult({
        annualConsumptionKWh: 5000,
        pvSystemKwP: 8,
        latitude: 48.37,
        longitude: 10.9,
        tiltDeg: 30,
        azimuthDeg: 180,
        backupReserveKwh: 0,
        years: [2006],
        batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
      });
      expect(result.yearSeries?.weatherDatabase).toBe("PVGIS-SARAH2");
      expect(result.yearSeries?.weatherYear).toBe(2006);
      expect(result.yearSeries?.pvKwh).toHaveLength(35040);
      expect(result.dayProfiles.status).toBe("ready");
      if (result.dayProfiles.status !== "ready" || !result.yearSeries) return;
      const summer = result.dayProfiles.days.summer.intervals[0];
      expect(
        Object.is(result.yearSeries.pvKwh[summer.yearIndex], summer.pvKwh),
      ).toBe(true);
      expect(result.yearSeries.pvKwh.some((value) => value > 0)).toBe(true);
    },
    180_000,
  );
});
