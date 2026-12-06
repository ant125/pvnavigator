import { afterEach, expect, it, vi } from "vitest";
import { persistCompletedCalculation } from "@/lib/persistCompletedCalculation";
import { storeRecordedPvWeather } from "@/lib/pvWeatherStore";
import { storeRecordedSolarDays } from "@/lib/solarDaysStore";
import { storeRecordedYearSeries } from "@/lib/yearSeriesStore";
import { POST } from "./route";

const { rpc, runPhysicalKernel } = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: { ok: true, id: "slot" }, error: null })),
  runPhysicalKernel: vi.fn(),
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

vi.mock("@/lib/persistCompletedCalculation", () => ({ persistCompletedCalculation: vi.fn() }));
vi.mock("@/lib/pvWeatherStore", () => ({ storeRecordedPvWeather: vi.fn() }));
vi.mock("@/lib/solarDaysStore", () => ({ storeRecordedSolarDays: vi.fn() }));
vi.mock("@/lib/yearSeriesStore", () => ({ storeRecordedYearSeries: vi.fn() }));

vi.mock("../../../../../../packages/pv-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../../../packages/pv-core")>()),
  runPhysicalKernel,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("aborts the whole calculation when the second roof has a missing hour", async () => {
  vi.stubEnv("PVGIS_ROOF_FETCH_CONCURRENCY", "1");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const rows: { time: string; P: number }[] = [];
  for (let ms = Date.UTC(2006, 0, 1, 0, 10); ms < Date.UTC(2021, 0, 1); ms += 3_600_000) {
    const iso = new Date(ms).toISOString();
    const date = iso.slice(0, 10).replaceAll("-", "");
    const time = iso.slice(11, 16).replace(":", "");
    rows.push({ time: `${date}:${time}`, P: 100 });
  }
  const pvgis = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ outputs: { hourly: rows } }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ outputs: { hourly: rows.toSpliced(12, 1) } }) });
  vi.stubGlobal("fetch", pvgis);

  const response = await POST(new Request("http://localhost/api/calculate", {
    method: "POST",
    body: JSON.stringify({
      annualConsumptionKWh: 4500,
      pvSystemKwP: 10,
      street: "Teststraße", houseNumber: "1", postalCode: "86150", city: "Augsburg",
      tiltDeg: 30, azimuthDeg: 180,
      pvSurfaces: [
        { systemSizeKwP: 5, tiltDeg: 30, azimuthDeg: 180 },
        { systemSizeKwP: 5, tiltDeg: 30, azimuthDeg: 270 },
      ],
    }),
  }));
  const events = (await response.text()).split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)));

  expect(response.headers.get("content-type")).toContain("text/event-stream");
  expect(pvgis).toHaveBeenCalledTimes(2);
  expect(events.at(-1)).toEqual({
    type: "error", message: expect.stringMatching(/PV-Erzeugungsdaten.*Speicherberechnung/),
  });
  expect(events).not.toContainEqual(expect.objectContaining({ type: "complete" }));
  expect(runPhysicalKernel).not.toHaveBeenCalled();
  expect(persistCompletedCalculation).not.toHaveBeenCalled();
  expect(storeRecordedPvWeather).not.toHaveBeenCalled();
  expect(storeRecordedYearSeries).not.toHaveBeenCalled();
  expect(storeRecordedSolarDays).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith("release_calculation_run", { p_id: "slot" });
});
