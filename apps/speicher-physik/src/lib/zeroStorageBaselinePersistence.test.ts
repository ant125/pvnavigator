/**
 * Round trip of `zero_storage_baseline_version` through the local Supabase
 * API (record_completed_calculation → RLS select → historical reader →
 * Speicherwert reuse gate). Requires `supabase start` (127.0.0.1:54321) and
 * the local `supabase_db_pvnavigator-local` container; never a remote URL.
 */
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type {
  HouseholdCalculationInput,
  HouseholdCalculationPayload,
} from "@/app/(speicher)/calculate/runHouseholdCalculation";
import { commuterEvInput } from "@/test/evFixtures";
import { BATTERY_MODEL_VERSION, STEPS_PER_NON_LEAP_YEAR_15 } from "../../../../packages/pv-core";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import {
  calculationAddress,
  recordCompletedCalculation,
  type AccessRpcClient,
} from "./calculationAccess";
import {
  HISTORICAL_SPEICHER_REPORT_SELECT,
  parseHistoricalSpeicherReport,
  type CalculationHistoryRow,
} from "./historicalSpeicherReport";
import { mapCompletedCalculation } from "./persistCompletedCalculation";
import {
  ZERO_STORAGE_BASELINE_SNAPSHOT_KEY,
  assessZeroStorageBaselineReuse,
} from "./zeroStorageBaseline";

const exec = promisify(execFile);
const V2 = "zero-storage-baseline/v2";

function localSupabase(): { url: string; anonKey: string } {
  const file = readFileSync(resolve(process.cwd(), ".env.development.local"), "utf8");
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
    throw new Error("Baseline-marker API test requires the local Supabase URL");
  }
  return { url, anonKey };
}

async function query(statement: string): Promise<string> {
  const { stdout } = await exec(
    "docker",
    [
      "exec", "-i", "supabase_db_pvnavigator-local",
      "psql", "-U", "postgres", "-d", "postgres",
      "-v", "ON_ERROR_STOP=1", "-tA", "-c", statement,
    ],
    { timeout: 30_000 },
  );
  return stdout.trim();
}

const CHECKSUM_SQL =
  "select count(*)::text || ' ' || md5(coalesce(string_agg(c.id::text || '|' || c.updated_at::text || '|' || md5(c.result_snapshot::text), ',' order by c.id), '')) from public.calculations c left join auth.users u on u.id = c.user_id where u.email is null or u.email not like '%@example.com';";

function asAccess(client: SupabaseClient): AccessRpcClient {
  return { rpc: (fn, args) => client.rpc(fn, args) };
}

function syntheticPv15(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const hour = Math.floor(i / 4) % 24;
    out[i] = hour >= 8 && hour < 16 ? 0.15 : 0;
  }
  return out;
}

const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
const input: HouseholdCalculationInput = {
  annualConsumptionKWh: 4000,
  pvSystemKwP: 10,
  street: "Testweg",
  houseNumber: "11",
  postalCode: "86150",
  city: "Augsburg",
  tiltDeg: 30,
  azimuthDeg: 180,
  heatPumpEnabled: false,
  ev: commuterEvInput({
    chargingStrategy: "pv-surplus",
    homeWindow: { WD: window, SA: window, SU: window },
    workplace: { enabled: false },
    maxHomeChargePowerKw: 3.7,
    reserveKwh: 10,
  }),
  backupReserveKwh: 0,
};

describe("zero_storage_baseline_version through the local Supabase API", () => {
  const stamp = crypto.randomUUID().slice(0, 8);
  const email = `zsb-${stamp}@example.com`;
  let owner: SupabaseClient;
  let checksumBefore = "";
  let baselineKwh = 0;
  const ids = { marked: "", legacy: "", unknown: "" };

  async function record(snapshotPatch: (snapshot: Record<string, unknown>) => Record<string, unknown>, payload: HouseholdCalculationPayload) {
    const mapped = mapCompletedCalculation({ userId: "ignored", input, payload });
    const row: Record<string, unknown> = {
      ...mapped,
      result_snapshot: snapshotPatch({ ...mapped.result_snapshot }),
    };
    delete row.user_id;
    const recorded = await recordCompletedCalculation(asAccess(owner), {
      address: calculationAddress(input),
      row,
    });
    if (recorded.status !== "recorded") {
      throw new Error(`report was not recorded (${recorded.status})`);
    }
    return recorded.calculationId;
  }

  async function load(id: string): Promise<CalculationHistoryRow> {
    const { data, error } = await owner
      .from("calculations")
      .select(HISTORICAL_SPEICHER_REPORT_SELECT)
      .eq("id", id)
      .single();
    if (error || !data) throw new Error(error?.message ?? "row not readable");
    return data as unknown as CalculationHistoryRow;
  }

  beforeAll(async () => {
    const { url, anonKey } = localSupabase();
    checksumBefore = await query(CHECKSUM_SQL);

    const pv = syntheticPv15();
    const output = await calculateSpeicherResult({
      ...input,
      latitude: 48.37,
      longitude: 10.9,
      getPvForYear: () => pv,
      years: [2019],
      batterySizes: [5, 10],
      householdRobustness: "separate",
    });
    expect(output.zeroStorageBaselineVersion).toBe(V2);
    baselineKwh = output.verifiedResult.energy.year.selfConsumptionWithoutStorage;
    const payload: HouseholdCalculationPayload = {
      verifiedResult: output.verifiedResult,
      speicherGrenz: output.speicherGrenz,
      robustness: output.robustness,
      ...(output.robustnessContinuation
        ? { robustnessContinuation: output.robustnessContinuation }
        : {}),
      wasserWasserRobustness: output.wasserWasserRobustness,
      displayAddress: "Testweg 11, 86150 Augsburg",
      heatPump: output.heatPump,
      ev: output.ev,
      dayProfiles: output.dayProfiles,
      householdLoadPipeline: output.householdLoadPipeline,
      zeroStorageBaselineVersion: output.zeroStorageBaselineVersion,
    };

    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const created = await client.auth.signUp({
      email,
      password: `Zsb-${crypto.randomUUID()}`,
    });
    if (created.error || !created.data.session) {
      throw new Error(created.error?.message ?? "local signup returned no session");
    }
    owner = client;

    ids.marked = await record((s) => s, payload);
    // An older snapshot: written before the marker existed.
    ids.legacy = await record((s) => {
      delete s[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY];
      return s;
    }, payload);
    ids.unknown = await record(
      (s) => ({ ...s, [ZERO_STORAGE_BASELINE_SNAPSHOT_KEY]: "zero-storage-baseline/v9" }),
      payload,
    );
  }, 180_000);

  afterAll(async () => {
    if (!/^zsb-[0-9a-f]{8}@example\.com$/.test(email)) return;
    await query(`delete from auth.users where email = '${email}';`);
    const checksumAfter = await query(CHECKSUM_SQL);
    if (checksumBefore && checksumAfter !== checksumBefore) {
      throw new Error("existing local calculations changed");
    }
  });

  it("stores the marker on a new EV-first snapshot and reads it back as reusable", async () => {
    const row = await load(ids.marked);
    const snapshot = row.result_snapshot as Record<string, unknown>;
    expect(snapshot[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY]).toBe(V2);
    expect(row.battery_model_version).toBe(BATTERY_MODEL_VERSION);

    const parsed = parseHistoricalSpeicherReport(row);
    expect(parsed.status).toBe("ok");
    if (parsed.status !== "ok") return;
    expect(parsed.report.zeroStorageBaselineVersion).toBe(V2);
    // The corrected baseline survives the jsonb round trip unchanged.
    expect(
      Object.is(parsed.report.verifiedResult.energy.year.selfConsumptionWithoutStorage, baselineKwh),
    ).toBe(true);
    expect(assessZeroStorageBaselineReuse(row)).toEqual({
      status: "reusable",
      evFirst: true,
      version: V2,
    });
  });

  it("reads an older EV-first snapshot without the marker and requires a fresh calculation", async () => {
    const row = await load(ids.legacy);
    const snapshot = row.result_snapshot as Record<string, unknown>;
    expect(ZERO_STORAGE_BASELINE_SNAPSHOT_KEY in snapshot).toBe(false);

    const parsed = parseHistoricalSpeicherReport(row);
    expect(parsed.status).toBe("ok");
    if (parsed.status === "ok") {
      expect("zeroStorageBaselineVersion" in parsed.report).toBe(false);
    }
    expect(assessZeroStorageBaselineReuse(row)).toEqual({
      status: "recalculation-required",
      reason: "legacy-ev-first-baseline",
    });
  });

  it("rejects an unknown stored marker explicitly", async () => {
    const row = await load(ids.unknown);
    expect(
      (row.result_snapshot as Record<string, unknown>)[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY],
    ).toBe("zero-storage-baseline/v9");
    expect(parseHistoricalSpeicherReport(row).status).toBe("incompatible");
    expect(() => assessZeroStorageBaselineReuse(row)).toThrow(
      /Unknown zero_storage_baseline_version/,
    );
  });
});
