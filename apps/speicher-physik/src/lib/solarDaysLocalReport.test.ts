/**
 * One local Augsburg reference report with a real year series and solar series.
 * Runs only when SOLAR_LOCAL_REPORT=1. It does not delete existing calculations.
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import { setVerifiedResult } from "@/app/(speicher)/calculate/verifiedResultStore.server";
import { nonLeapQuarterHourDayStart } from "../../../../packages/pv-core";
import {
  calculationAddress,
  recordCompletedCalculation,
  type AccessRpcClient,
} from "./calculationAccess";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { mapCompletedCalculation } from "./persistCompletedCalculation";
import { decodeSolarDays } from "./solarDaysArtifact";
import { storeRecordedSolarDays } from "./solarDaysStore";
import { buildSolarDayView } from "./solarDaysView";
import { storeRecordedYearSeries } from "./yearSeriesStore";

const enabled = process.env.SOLAR_LOCAL_REPORT === "1";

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
    throw new Error("local Supabase URL is required");
  }
  return { url, anonKey };
}

function dayPvKwh(pvKwh: readonly number[], month: number, day: number): number {
  const start = nonLeapQuarterHourDayStart(month, day);
  let sum = 0;
  for (let index = 0; index < 96; index += 1) sum += pvKwh[start + index] ?? 0;
  return sum;
}

describe.skipIf(!enabled)("local Augsburg solar report", () => {
  it("stores the 2006 reference year and both solar days", async () => {
    const { url, anonKey } = localSupabase();
    const email = `solar-3d-${randomUUID().slice(0, 8)}@example.com`;
    const password = `Solar3d-${randomUUID()}`;
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const created = await client.auth.signUp({ email, password });
    if (created.error || !created.data.session || !created.data.user) {
      throw new Error(created.error?.message ?? "signup returned no session");
    }

    const input: HouseholdCalculationInput = {
      annualConsumptionKWh: 4500,
      pvSystemKwP: 14,
      street: "Referenz",
      houseNumber: "1",
      postalCode: "86150",
      city: "Augsburg",
      tiltDeg: 30,
      azimuthDeg: 90,
      pvSurfaces: [
        { systemSizeKwP: 7, tiltDeg: 30, azimuthDeg: 90 },
        { systemSizeKwP: 7, tiltDeg: 30, azimuthDeg: 270 },
      ],
      backupReserveKwh: 0,
    };

    const result = await calculateSpeicherResult({
      annualConsumptionKWh: input.annualConsumptionKWh,
      pvSystemKwP: input.pvSystemKwP,
      latitude: 48.38067,
      longitude: 10.8742784,
      tiltDeg: input.tiltDeg,
      azimuthDeg: input.azimuthDeg,
      pvSurfaces: input.pvSurfaces,
      backupReserveKwh: 0,
      years: [2006],
      includeHorizontalSolar: true,
    });

    expect(result.solarDays.status).toBe("ready");
    if (result.solarDays.status !== "ready" || !result.yearSeries) {
      throw new Error("solar year was not captured");
    }
    const solar = buildSolarDayView(
      decodeSolarDays(result.solarDays.encoded.bytes),
      12,
      17,
    );
    const solar20 = buildSolarDayView(
      decodeSolarDays(result.solarDays.encoded.bytes),
      12,
      20,
    );
    expect(solar.globalKwhM2).toBeCloseTo(0.357, 3);
    expect(solar.directFractionPercent).toBeCloseTo(2.801, 3);
    expect(solar20.globalKwhM2).toBeCloseTo(1.41507, 4);
    expect(solar20.directFractionPercent).toBeCloseTo(67.634, 3);
    const pv17 = dayPvKwh(result.yearSeries.pvKwh, 12, 17);
    const pv20 = dayPvKwh(result.yearSeries.pvKwh, 12, 20);
    expect(pv17).toBeCloseTo(2.97857, 3);
    expect(pv20).toBeCloseTo(16.11057, 3);

    const payload = {
      verifiedResult: setVerifiedResult(result.verifiedResult),
      speicherGrenz: result.speicherGrenz,
      robustness: result.robustness,
      wasserWasserRobustness: result.wasserWasserRobustness,
      displayAddress: "Referenz, 86150 Augsburg",
      heatPump: result.heatPump,
      ev: result.ev,
      dayProfiles: result.dayProfiles,
      householdLoadPipeline: result.householdLoadPipeline,
    };
    const mapped = mapCompletedCalculation({
      userId: created.data.user.id,
      input,
      payload,
    });
    const row: Record<string, unknown> = { ...mapped };
    delete row.user_id;
    const access: AccessRpcClient = {
      rpc: (fn, args) => client.rpc(fn, args),
    };
    const recorded = await recordCompletedCalculation(access, {
      address: calculationAddress(input),
      row,
    });
    expect(recorded.status).toBe("recorded");
    if (recorded.status !== "recorded") return;
    const yearStored = await storeRecordedYearSeries(access, {
      calculationId: recorded.calculationId,
      series: result.yearSeries,
      householdLoadPipeline: result.householdLoadPipeline,
    });
    const solarStored = await storeRecordedSolarDays(access, {
      calculationId: recorded.calculationId,
      solarDays: result.solarDays,
    });
    expect(yearStored.status).toBe("stored");
    expect(solarStored.status).toBe("stored");

    writeFileSync(
      "/tmp/pvn-solar-3d-report.json",
      JSON.stringify({
        calculationId: recorded.calculationId,
        email,
        reflected17: solar.reflectedKwhM2,
        reflected20: solar20.reflectedKwhM2,
        pv17,
        pv20,
        global17: solar.globalKwhM2,
        direct17: solar.directFractionPercent,
        global20: solar20.globalKwhM2,
        direct20: solar20.directFractionPercent,
        session: created.data.session,
      }),
    );
  }, 180_000);
});
