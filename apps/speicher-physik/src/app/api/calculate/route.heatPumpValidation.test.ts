import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { geocodeAddress } from "@geocoding/core";
import { persistCompletedCalculation } from "@/lib/persistCompletedCalculation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { HEAT_PUMP_CONSUMPTION_MESSAGE } from "@/app/(speicher)/utils/heatPumpConsumption";
import { POST } from "./route";

const { rpc } = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: { ok: true, id: "slot" }, error: null })),
}));

vi.mock("@/lib/auth", () => ({
  getServerUser: async () => ({ id: "user" }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { account_kind: "privat" }, error: null }),
    };
    return { from: () => query, rpc };
  }),
}));

vi.mock("@/lib/calculationAccess", () => ({
  calculationAddress: () => ({}),
  checkCalculationAccess: async () => ({ status: "allowed" }),
}));

// Geocoding is the first step of the run; failing it here keeps the valid
// requests from reaching PVGIS while showing that they passed validation.
vi.mock("@geocoding/core", () => ({
  buildAddressString: () => "Teststraße 1, 86150 Augsburg",
  geocodeAddress: vi.fn(async () => {
    throw new Error("geocoding stopped by test");
  }),
}));

vi.mock("@/lib/persistCompletedCalculation", () => ({ persistCompletedCalculation: vi.fn() }));
vi.mock("@/lib/pvWeatherStore", () => ({ storeRecordedPvWeather: vi.fn() }));
vi.mock("@/lib/solarDaysStore", () => ({ storeRecordedSolarDays: vi.fn() }));
vi.mock("@/lib/yearSeriesStore", () => ({ storeRecordedYearSeries: vi.fn() }));

const BASE_BODY = {
  annualConsumptionKWh: 4500,
  pvSystemKwP: 10,
  street: "Teststraße",
  houseNumber: "1",
  postalCode: "86150",
  city: "Augsburg",
  tiltDeg: 30,
  azimuthDeg: 180,
  pvSurfaces: [{ systemSizeKwP: 10, tiltDeg: 30, azimuthDeg: 180 }],
  backupReserveKwh: 0,
};

const HEAT_PUMP = {
  heatPumpEnabled: true,
  heatPumpTechnology: "luftwasser",
  heatPumpDhwService: "space_heat_and_dhw",
};

function post(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/calculate", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchSpy = vi.fn(async () => {
    throw new Error("no network in this test");
  });
  vi.stubGlobal("fetch", fetchSpy);
  vi.mocked(createServerSupabaseClient).mockClear();
  vi.mocked(geocodeAddress).mockClear();
  vi.mocked(persistCompletedCalculation).mockClear();
  rpc.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/calculate heat-pump consumption", () => {
  it.each([
    ["missing", {}],
    ["null", { heatPumpConsumptionKWh: null }],
    ["zero", { heatPumpConsumptionKWh: 0 }],
    ["negative", { heatPumpConsumptionKWh: -500 }],
    ["a string", { heatPumpConsumptionKWh: "3200" }],
  ])(
    "rejects an enabled heat pump with %s consumption before any service call",
    async (_label, consumption) => {
      const response = await post({ ...BASE_BODY, ...HEAT_PUMP, ...consumption });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: HEAT_PUMP_CONSUMPTION_MESSAGE });
      expect(createServerSupabaseClient).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
      expect(geocodeAddress).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(persistCompletedCalculation).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["household only, heat pump disabled", { heatPumpEnabled: false }],
    ["household only, heat-pump fields omitted", {}],
    ["household and heat pump", { ...HEAT_PUMP, heatPumpConsumptionKWh: 3200 }],
  ])("accepts %s", async (_label, extra) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await post({ ...BASE_BODY, ...extra });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    await response.text();
    expect(createServerSupabaseClient).toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("acquire_calculation_run");
    expect(geocodeAddress).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockRestore();
  });
});
