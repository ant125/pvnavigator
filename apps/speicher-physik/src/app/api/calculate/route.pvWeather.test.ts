/**
 * Route wiring of the stored PV profile. Every completed calculation keeps
 * its PV weather (Speicherwert v1 requires it on the source calculation),
 * not only runs with a robustness continuation. Physics is not run here:
 * `runHouseholdCalculation` is replaced by a fixed result.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_MULTI_YEAR_YEARS, DEFAULT_WEATHER_DATABASE } from "@pv-core/calculations";
import { encodePvWeather, type PvWeatherCapture } from "@/lib/pvWeatherArtifact";
import { persistCompletedCalculation } from "@/lib/persistCompletedCalculation";
import { recordCalculationProvenance } from "@/lib/calculationProvenance";
import { storeRecordedPvWeather } from "@/lib/pvWeatherStore";
import { storeRecordedSolarDays } from "@/lib/solarDaysStore";
import { storeRecordedYearSeries } from "@/lib/yearSeriesStore";
import { POST } from "./route";

const { rpc, runHouseholdCalculation } = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: { ok: true, id: "slot" }, error: null })),
  runHouseholdCalculation: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getServerUser: async () => ({ id: "user" }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { account_kind: "privat" }, error: null }),
    };
    return { from: () => query, rpc };
  },
}));

vi.mock("@/lib/calculationAccess", () => ({
  calculationAddress: () => ({}),
  checkCalculationAccess: async () => ({ status: "allowed" }),
}));

vi.mock("@geocoding/core", () => ({
  buildAddressString: () => "Teststraße 1, 86150 Augsburg",
  geocodeAddress: async () => ({ latitude: 48.5, longitude: 10.8 }),
}));

vi.mock("@/app/(speicher)/calculate/runHouseholdCalculation", () => ({ runHouseholdCalculation }));
vi.mock("@/lib/persistCompletedCalculation", () => ({ persistCompletedCalculation: vi.fn() }));
vi.mock("@/lib/pvWeatherStore", () => ({ storeRecordedPvWeather: vi.fn() }));
vi.mock("@/lib/solarDaysStore", () => ({ storeRecordedSolarDays: vi.fn() }));
vi.mock("@/lib/yearSeriesStore", () => ({ storeRecordedYearSeries: vi.fn() }));
vi.mock("@/lib/calculationProvenance", () => ({ recordCalculationProvenance: vi.fn() }));

const STEPS = 35_040;

function pvWeatherCapture(): PvWeatherCapture {
  const seriesByYear: Record<number, number[]> = {};
  for (const year of DEFAULT_MULTI_YEAR_YEARS) {
    seriesByYear[year] = Array.from({ length: STEPS }, (_, i) => {
      const hour = (i % 96) / 4;
      return hour > 6 && hour < 20 ? Math.round(1000 * Math.sin(((hour - 6) / 14) * Math.PI) * (1 + (year % 7) / 100)) / 1000 : 0;
    });
  }
  return { weatherDatabase: DEFAULT_WEATHER_DATABASE, latitude: 48.5, longitude: 10.8, surfaceCount: 1, seriesByYear };
}

async function post(): Promise<Array<Record<string, unknown>>> {
  const response = await POST(new Request("http://localhost/api/calculate", {
    method: "POST",
    body: JSON.stringify({
      annualConsumptionKWh: 4500,
      pvSystemKwP: 10,
      street: "Teststraße", houseNumber: "1", postalCode: "86150", city: "Augsburg",
      tiltDeg: 30, azimuthDeg: 180,
    }),
  }));
  return (await response.text()).split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)));
}

const capture = pvWeatherCapture();
const expected = encodePvWeather(capture);
const ROW = {
  input: { annualConsumptionKWh: 4500 },
  result_snapshot: { householdLoadPipeline: "h25-dynamized-v1" },
  input_schema_version: "speicher-grenze-input/v1",
  result_schema_version: "speicher-grenze-result/v3",
  battery_model_version: "1.2.0",
};

beforeEach(() => {
  vi.mocked(persistCompletedCalculation).mockResolvedValue(
    { status: "recorded", calculationId: "calc-1", tier: "free", row: ROW } as never,
  );
  vi.mocked(recordCalculationProvenance).mockResolvedValue({ status: "recorded" });
  vi.mocked(storeRecordedYearSeries).mockResolvedValue({ status: "stored" } as never);
  vi.mocked(storeRecordedSolarDays).mockResolvedValue({ status: "stored" } as never);
  vi.mocked(storeRecordedPvWeather).mockResolvedValue({ status: "stored" } as never);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it("stores the PV profile of a calculation without robustness continuation (no EV)", async () => {
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  const events = await post();

  expect(storeRecordedPvWeather).toHaveBeenCalledTimes(1);
  const [, args] = vi.mocked(storeRecordedPvWeather).mock.calls[0];
  expect(args.calculationId).toBe("calc-1");
  expect(args.encoded.sha256).toBe(expected.sha256);
  expect(args.encoded.formatVersion).toBe(expected.formatVersion);
  const complete = events.at(-1) as { type: string; payload: Record<string, unknown> };
  expect(complete.type).toBe("complete");
  expect(complete.payload).not.toHaveProperty("robustnessContinuation");
});

it("stamps the continuation with the same PV checksum when one exists", async () => {
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1", robustnessContinuation: { cohort: "x" } },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  const events = await post();

  expect(vi.mocked(storeRecordedPvWeather).mock.calls[0][1].encoded.sha256).toBe(expected.sha256);
  const complete = events.at(-1) as { payload: { robustnessContinuation: Record<string, unknown> } };
  expect(complete.payload.robustnessContinuation).toEqual({
    cohort: "x",
    pvWeatherFormat: expected.formatVersion,
    pvWeatherSha256: expected.sha256,
  });
});

it("keeps the report when no PV capture exists or the PV store fails", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: null,
  });
  expect((await post()).at(-1)).toMatchObject({ type: "complete", calculationId: "calc-1" });
  expect(storeRecordedPvWeather).not.toHaveBeenCalled();

  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  vi.mocked(storeRecordedPvWeather).mockResolvedValue({ status: "unavailable" } as never);
  expect((await post()).at(-1)).toMatchObject({ type: "complete", calculationId: "calc-1" });
  expect(errors).toHaveBeenCalledWith("PV weather store failed", "calc-1");
});

it("issues the provenance record last, bound to the written row and the stored PV", async () => {
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  const events = await post();

  expect(recordCalculationProvenance).toHaveBeenCalledTimes(1);
  expect(recordCalculationProvenance).toHaveBeenCalledWith({
    userId: "user",
    calculationId: "calc-1",
    row: ROW,
    pv: { formatVersion: expected.formatVersion, sha256: expected.sha256 },
  });
  const pvOrder = vi.mocked(storeRecordedPvWeather).mock.invocationCallOrder[0];
  const provenanceOrder = vi.mocked(recordCalculationProvenance).mock.invocationCallOrder[0];
  expect(pvOrder).toBeLessThan(provenanceOrder);
  expect(events.at(-1)).toMatchObject({ type: "complete", calculationId: "calc-1" });
});

it("binds no PV when the PV store failed or no capture exists, and keeps the report", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  vi.mocked(storeRecordedPvWeather).mockResolvedValue({ status: "unavailable" } as never);
  await post();
  expect(vi.mocked(recordCalculationProvenance).mock.calls[0][0].pv).toBeNull();

  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: null,
  });
  await post();
  expect(vi.mocked(recordCalculationProvenance).mock.calls[1][0].pv).toBeNull();
});

it("keeps the report when the provenance record cannot be issued", async () => {
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  vi.mocked(recordCalculationProvenance).mockResolvedValue({ status: "failed", code: "PVN_PROVENANCE_SOURCE_CHANGED" });
  expect((await post()).at(-1)).toMatchObject({ type: "complete", calculationId: "calc-1" });
});

it("issues no provenance record when the calculation was not recorded", async () => {
  runHouseholdCalculation.mockResolvedValue({
    payload: { householdLoadPipeline: "h25-dynamized-v1" },
    yearSeries: null, solarDays: null, pvWeather: capture,
  });
  vi.mocked(persistCompletedCalculation).mockResolvedValue({ status: "failed" } as never);
  expect((await post()).at(-1)).toMatchObject({ type: "error" });
  expect(recordCalculationProvenance).not.toHaveBeenCalled();
});
