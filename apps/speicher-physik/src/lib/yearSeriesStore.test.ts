import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { AccessRpcClient } from "./calculationAccess";
import { HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1 } from "./householdLoadPipeline";
import type { TechnicalYearSeriesCapture } from "./technicalDayProfiles";
import { storeRecordedYearSeries } from "./yearSeriesStore";
import { buildYearSeriesDay, buildYearSeriesSummary } from "./yearSeriesView";
import { encodeYearSeries, decodeYearSeries } from "./yearSeriesArtifact";

function zeros(length: number): number[] {
  return new Array<number>(length).fill(0);
}

function series(): TechnicalYearSeriesCapture {
  const steps = 35040;
  return {
    weatherYear: 2014,
    weatherDatabase: "PVGIS-SARAH2",
    batteryModelVersion: "1.1.0",
    technicalCapacityKwh: 10,
    timeStepHours: 0.25,
    backupReserveKwh: 0,
    socStartFraction: 0,
    householdKwh: zeros(steps),
    heatPumpKwh: null,
    evKwh: null,
    loadKwh: zeros(steps),
    pvKwh: zeros(steps),
    batteryChargeKwh: zeros(steps),
    batteryDischargeKwh: zeros(steps),
    soc: zeros(steps),
    gridImportKwh: zeros(steps),
    gridExportKwh: zeros(steps),
    ledger: {
      pvYieldKwh: 0,
      loadKwh: 0,
      batteryChargedKwh: 0,
      batteryDischargedKwh: 0,
      gridImportKwh: 0,
      gridExportKwh: 0,
      energyBalanceErrorKwh: 0,
      socStartKwh: 0,
      socEndKwh: 0,
    },
  };
}

describe("year series store", () => {
  it("keeps the report status when the database rejects the artifact", async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === "store_calculation_year_series") {
        return { data: null, error: { message: "timeout" } };
      }
      return { data: null, error: { message: "unexpected" } };
    });
    const client = { rpc } as AccessRpcClient;
    const stored = await storeRecordedYearSeries(client, {
      calculationId: "11111111-1111-4111-8111-111111111111",
      series: series(),
      householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    });
    expect(stored.status).toBe("unavailable");
    expect(stored.sha256).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects a checksum the database does not echo", async () => {
    const client: AccessRpcClient = {
      rpc: async () => ({
        data: { sha256: "0".repeat(64), compressed_bytes: 1 },
        error: null,
      }),
    };
    const stored = await storeRecordedYearSeries(client, {
      calculationId: "11111111-1111-4111-8111-111111111111",
      series: series(),
      householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    });
    expect(stored.status).toBe("unavailable");
  });

  it("serves a compact summary and one 96-step day", () => {
    const captured = series();
    captured.pvKwh = captured.pvKwh.map((_, index) => (index === 16320 ? 1.25 : 0));
    const encoded = encodeYearSeries({
      ...captured,
      householdKwh: captured.householdKwh!,
      householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    });
    const document = decodeYearSeries(encoded.bytes).document;
    const summary = buildYearSeriesSummary(document);
    const day = buildYearSeriesDay(document, 6, 20);
    expect(summary.months).toHaveLength(12);
    expect(summary.dayCount).toBe(365);
    expect(JSON.stringify(summary)).not.toContain("16320");
    expect(day.intervals).toHaveLength(96);
    expect(day.intervals[0]?.pvKwh).toBe(1.25);
    expect(JSON.stringify(day).length).toBeLessThan(100_000);
    expect(read("src/app/(speicher)/result/[id]/page.tsx")).not.toContain(
      "year-series",
    );
    expect(read("src/app/api/calculations/[id]/pdf/route.ts")).not.toContain(
      "yearSeries",
    );
    expect(read("src/app/home-demo/EnergyDemo.tsx")).not.toContain("yearSeries");
    expect(read("src/lib/persistCompletedCalculation.ts")).not.toContain(
      "yearSeries",
    );
  });
});

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}
