import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANNUAL_CONSUMPTION_POSTAL_CODE_MESSAGE,
  ANNUAL_CONSUMPTION_RANGE_MESSAGE,
} from "../utils/annualConsumption";
import { HEAT_PUMP_CONSUMPTION_MESSAGE } from "../utils/heatPumpConsumption";

const geocodeAddress = vi.fn();
const buildAddressString = vi.fn(() => "Branderstraße 44, 86154 Augsburg");
const calculateSpeicherResult = vi.fn();

vi.mock("@geocoding/core", () => ({
  buildAddressString: () => buildAddressString(),
  geocodeAddress: () => geocodeAddress(),
}));

vi.mock("@/lib/calculateSpeicherResult", () => ({
  calculateSpeicherResult: () => calculateSpeicherResult(),
}));

import { runHouseholdCalculation } from "./runHouseholdCalculation";

const BASE_PARAMS = {
  annualConsumptionKWh: 6000,
  pvSystemKwP: 10,
  street: "Branderstraße",
  houseNumber: "44",
  postalCode: "86154",
  city: "Augsburg",
  tiltDeg: 30,
  azimuthDeg: 180,
  pvSurfaces: [{ systemSizeKwP: 10, tiltDeg: 30, azimuthDeg: 180 }],
  heatPumpEnabled: false,
  backupReserveKwh: 0,
};

describe("runHouseholdCalculation Hausverbrauch gate", () => {
  beforeEach(() => {
    geocodeAddress.mockReset();
    calculateSpeicherResult.mockReset();
    buildAddressString.mockClear();
  });

  it("rejects PLZ-as-consumption before geocode and kernel", async () => {
    await expect(
      runHouseholdCalculation({
        ...BASE_PARAMS,
        annualConsumptionKWh: 86154,
      })
    ).rejects.toThrow(ANNUAL_CONSUMPTION_POSTAL_CODE_MESSAGE);

    expect(geocodeAddress).not.toHaveBeenCalled();
    expect(calculateSpeicherResult).not.toHaveBeenCalled();
  });

  it("rejects out-of-range values before geocode and kernel", async () => {
    await expect(
      runHouseholdCalculation({
        ...BASE_PARAMS,
        annualConsumptionKWh: 499,
      })
    ).rejects.toThrow(ANNUAL_CONSUMPTION_RANGE_MESSAGE);

    await expect(
      runHouseholdCalculation({
        ...BASE_PARAMS,
        annualConsumptionKWh: 50001,
      })
    ).rejects.toThrow(ANNUAL_CONSUMPTION_RANGE_MESSAGE);

    expect(geocodeAddress).not.toHaveBeenCalled();
    expect(calculateSpeicherResult).not.toHaveBeenCalled();
  });

  it("rejects non-finite values before geocode and kernel", async () => {
    await expect(
      runHouseholdCalculation({
        ...BASE_PARAMS,
        annualConsumptionKWh: Number.NaN,
      })
    ).rejects.toThrow(ANNUAL_CONSUMPTION_RANGE_MESSAGE);

    expect(geocodeAddress).not.toHaveBeenCalled();
    expect(calculateSpeicherResult).not.toHaveBeenCalled();
  });
});

describe("runHouseholdCalculation Wärmepumpe gate", () => {
  // Geocoding is the first step after the gate; the run wraps its error.
  const GEOCODE_REACHED = "geocode reached";
  const passedGate = async (run: Promise<unknown>) => {
    const error = await run.then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toBe(HEAT_PUMP_CONSUMPTION_MESSAGE);
    expect(geocodeAddress).toHaveBeenCalledTimes(1);
  };

  beforeEach(() => {
    geocodeAddress.mockReset();
    geocodeAddress.mockImplementation(() => {
      throw new Error(GEOCODE_REACHED);
    });
    calculateSpeicherResult.mockReset();
  });

  it("rejects an enabled heat pump without consumption before geocode and kernel", async () => {
    await expect(
      runHouseholdCalculation({
        ...BASE_PARAMS,
        heatPumpEnabled: true,
        heatPumpTechnology: "luftwasser",
        heatPumpDhwService: "space_heat_and_dhw",
      })
    ).rejects.toThrow(HEAT_PUMP_CONSUMPTION_MESSAGE);

    expect(geocodeAddress).not.toHaveBeenCalled();
    expect(calculateSpeicherResult).not.toHaveBeenCalled();
  });

  it("rejects zero, negative and non-finite consumption before geocode and kernel", async () => {
    for (const heatPumpConsumptionKWh of [0, -500, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        runHouseholdCalculation({
          ...BASE_PARAMS,
          heatPumpEnabled: true,
          heatPumpConsumptionKWh,
          heatPumpTechnology: "luftwasser",
          heatPumpDhwService: "space_heat_and_dhw",
        }),
        String(heatPumpConsumptionKWh),
      ).rejects.toThrow(HEAT_PUMP_CONSUMPTION_MESSAGE);
    }

    expect(geocodeAddress).not.toHaveBeenCalled();
    expect(calculateSpeicherResult).not.toHaveBeenCalled();
  });

  it("lets a disabled heat pump without consumption pass the gate", async () => {
    await passedGate(runHouseholdCalculation({ ...BASE_PARAMS, heatPumpEnabled: false }));
  });

  it("lets a valid heat-pump calculation pass the gate", async () => {
    await passedGate(
      runHouseholdCalculation({
        ...BASE_PARAMS,
        heatPumpEnabled: true,
        heatPumpConsumptionKWh: 3200,
        heatPumpTechnology: "luftwasser",
        heatPumpDhwService: "space_heat_and_dhw",
      })
    );
  });
});
