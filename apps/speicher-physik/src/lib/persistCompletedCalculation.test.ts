import { describe, expect, it } from "vitest";

import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import type { HouseholdCalculationPayload } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
} from "./householdLoadPipeline";
import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "../../../../packages/pv-core";
import {
  mapCompletedCalculation,
  SPEICHER_GRENZE_INPUT_SCHEMA_VERSION,
  SPEICHER_GRENZE_PRODUCT_KEY,
  SPEICHER_GRENZE_RESULT_SCHEMA_VERSION,
} from "./persistCompletedCalculation";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const input: HouseholdCalculationInput = {
  annualConsumptionKWh: 4000,
  pvSystemKwP: 10,
  street: "Musterstraße",
  houseNumber: "1",
  postalCode: "80331",
  city: "München",
  tiltDeg: 35,
  azimuthDeg: 180,
  pvSurfaces: [{ systemSizeKwP: 10, tiltDeg: 35, azimuthDeg: 180 }],
  heatPumpEnabled: false,
  backupReserveKwh: 0,
};

const payload: HouseholdCalculationPayload = {
  displayAddress: "Musterstraße 1, 80331 München",
  verifiedResult: {
    energy: {
      year: {
        selfConsumptionWithoutStorage: 1800,
        pvYieldKwhAnnual: 9500,
      },
    },
    batteryModelVersion: "1.1.0",
  },
  speicherGrenz: {
    batterySizes: [5, 6, 7],
    average: { 5: 2100, 6: 2200, 7: 2280 },
    averageBatteryChargedKwh: { 5: 400, 6: 450, 7: 500 },
    averageBatteryDischargedKwh: { 5: 380, 6: 430, 7: 480 },
    averageDirectPvToHouseholdKwh: { 5: 1700, 6: 1700, 7: 1700 },
    averageDirectPvToAuxiliaryKwh: { 5: 0, 6: 0, 7: 0 },
    averageBatteryToHouseholdKwh: { 5: 380, 6: 430, 7: 480 },
    averageBatteryToAuxiliaryKwh: { 5: 0, 6: 0, 7: 0 },
    averageGridToHouseholdKwh: { 5: 1900, 6: 1850, 7: 1800 },
    averageGridToAuxiliaryKwh: { 5: 0, 6: 0, 7: 0 },
    averageGridExportKwh: { 5: 7400, 6: 7300, 7: 7200 },
    averageAuxiliaryConsumptionKwh: { 5: 0, 6: 0, 7: 0 },
    averageChargeLossKwh: { 5: 20, 6: 20, 7: 20 },
    averageDischargeLossKwh: { 5: 20, 6: 20, 7: 20 },
    averageChargeLossPvToBatteryKwh: { 5: 10, 6: 10, 7: 10 },
    averageChargeLossChemicalKwh: { 5: 10, 6: 10, 7: 10 },
    averageDischargeLossChemicalKwh: { 5: 10, 6: 10, 7: 10 },
    averageDischargeLossBatteryToAcKwh: { 5: 10, 6: 10, 7: 10 },
    averageSocStartKwh: { 5: 0, 6: 0, 7: 0 },
    averageSocEndKwh: { 5: 0, 6: 0, 7: 0 },
    averageSocEndPct: { 5: 0, 6: 0, 7: 0 },
    averageEnergyBalanceErrorKwh: { 5: 0, 6: 0, 7: 0 },
    averageSelfDischargeLossKwh: { 5: 0, 6: 0, 7: 0 },
    averageSelfConsumptionWithoutStorageKwh: 1800,
    averagePvYieldKwhAnnual: 9500,
    averageLoadKwhAnnual: 4000,
    batteryModelVersion: "1.2.0",
  },
  robustness: {
    cohortSize: 2,
    householdAnnualKwh: 4000,
    bdewTechnicalSizeKwh: 6,
    sizeUnchangedCount: 1,
    sizeFrequency: [{ sizeKwh: 6, householdCount: 2 }],
    ranges: {
      eigenverbrauchKwh: { min: 2000, p25: 2100, median: 2200, p75: 2300, max: 2400 },
      eigenverbrauchsquotePct: { min: 20, p25: 21, median: 22, p75: 23, max: 24 },
      autarkiePct: { min: 50, p25: 51, median: 52, p75: 53, max: 54 },
      netzbezugKwh: { min: 1600, p25: 1700, median: 1800, p75: 1900, max: 2000 },
      einspeisungKwh: { min: 7000, p25: 7100, median: 7200, p75: 7300, max: 7400 },
      technicalSpeichergrenzeKwh: { min: 5, p25: 5, median: 6, p75: 6, max: 7 },
    },
    conclusionParagraphs: ["Die empfohlene Größe bleibt robust."],
    houses: [
      {
        houseId: "h1",
        technicalSpeichergrenzeKwh: 6,
        eigenverbrauchKwh: 2200,
        eigenverbrauchsquotePct: 23,
        autarkiePct: 55,
        netzbezugKwh: 1800,
        einspeisungKwh: 7300,
      },
    ],
  },
  wasserWasserRobustness: null,
  heatPump: null,
  ev: null,
  householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
};

function longestArrayLength(value: unknown): number {
  if (Array.isArray(value)) {
    return Math.max(
      value.length,
      ...value.map((item) => longestArrayLength(item)),
    );
  }
  if (value && typeof value === "object") {
    return Math.max(
      0,
      ...Object.values(value).map((item) => longestArrayLength(item)),
    );
  }
  return 0;
}

function containsKey(value: unknown, key: string): boolean {
  if (!value || typeof value !== "object") return false;
  if (Object.prototype.hasOwnProperty.call(value, key)) return true;
  return Object.values(value).some((item) => containsKey(item, key));
}

describe("mapCompletedCalculation", () => {
  const row = mapCompletedCalculation({
    userId: USER_ID,
    input,
    payload,
  });

  it("sets product_key, schema versions, and user_id", () => {
    expect(row.product_key).toBe(SPEICHER_GRENZE_PRODUCT_KEY);
    expect(row.product_key).toBe("speicher_grenze");
    expect(row.input_schema_version).toBe(SPEICHER_GRENZE_INPUT_SCHEMA_VERSION);
    expect(row.result_schema_version).toBe(SPEICHER_GRENZE_RESULT_SCHEMA_VERSION);
    expect(row.user_id).toBe(USER_ID);
    expect(row.battery_model_version).toBe("1.1.0");
  });

  it("populates listing summary fields", () => {
    expect(row.name).toBe("Musterstraße 1, 80331 München");
    expect(row.summary_address).toBe("Musterstraße 1, 80331 München");
    expect(row.summary_pv_kwp).toBe(10);
    expect(row.summary_consumption_kwh).toBe(4000);
  });

  it("does not persist large kernel or time-series arrays", () => {
    expect(longestArrayLength(row.result_snapshot)).toBeLessThan(50);
    expect(containsKey(row.result_snapshot, "hourly")).toBe(false);
    expect(containsKey(row.result_snapshot, "quarterHour")).toBe(false);
    expect(containsKey(row.result_snapshot, "profile")).toBe(false);
    expect(containsKey(row.input, "getPvForYear")).toBe(false);
  });

  it("versions the production capacity sweep and leaves a shorter sweep unmarked", () => {
    const presentation = row.result_snapshot.presentation as Record<string, unknown>;
    expect(presentation).not.toHaveProperty("capacitySweepId");
    const production = mapCompletedCalculation({
      userId: USER_ID,
      input,
      payload: {
        ...payload,
        speicherGrenz: {
          ...payload.speicherGrenz,
          batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
        },
      },
    });
    expect(production.result_snapshot.presentation).toMatchObject({
      capacitySweepId: "usable-kwh-3-30-v1",
    });
    expect(production.result_schema_version).toBe("speicher-grenze-result/v3");
  });

  it("leaves the snapshot free of day profiles when the payload has none", () => {
    expect(row.result_snapshot).not.toHaveProperty("dayProfiles");
    expect(row.result_schema_version).toBe("speicher-grenze-result/v3");
  });

  it("stores an optional day-profile package without a full-year series", () => {
    const intervals = Array.from({ length: 96 }, (_, index) => ({
      index,
      yearIndex: index,
    }));
    const withDays = mapCompletedCalculation({
      userId: USER_ID,
      input,
      payload: {
        ...payload,
        dayProfiles: {
          status: "ready",
          note: "Zwei Kalendertage aus einem konkreten Simulationsjahr. Kein Mittel über die Wetterjahre 2006–2020.",
          weatherYear: 2014,
          days: {
            summer: { date: "2014-06-20", intervals },
            winter: { date: "2014-12-20", intervals },
          },
        } as HouseholdCalculationPayload["dayProfiles"],
      },
    });
    expect(withDays.result_schema_version).toBe(
      SPEICHER_GRENZE_RESULT_SCHEMA_VERSION,
    );
    expect(withDays.result_snapshot.dayProfiles).toMatchObject({
      status: "ready",
      weatherYear: 2014,
    });
    expect(longestArrayLength(withDays.result_snapshot)).toBe(96);
    expect(containsKey(withDays.result_snapshot, "hourly")).toBe(false);
    expect(containsKey(withDays.result_snapshot, "quarterHour")).toBe(false);
    expect(JSON.stringify(withDays.result_snapshot.speicherGrenz)).toBe(
      JSON.stringify(row.result_snapshot.speicherGrenz),
    );
  });

  it("stores v3 snapshot fields including the energy capacity", () => {
    expect(row.result_schema_version).toBe("speicher-grenze-result/v3");
    expect(row.result_snapshot.displayAddress).toBe(
      "Musterstraße 1, 80331 München",
    );
    expect(row.result_snapshot.presentation).toEqual({
      recommendedTechnicalSize: expect.any(Number),
      recommendedPlanningSize: expect.any(Number),
      energyKpiCapacityKwh: expect.any(Number),
      // C1 (owner-approved 2026-12-26) identifies every new calculation.
      sizingRule: "dc-full-cycles-reserve-additive-v1",
      planningRemainingFraction: 0.8,
    });
    const presentation = row.result_snapshot.presentation as {
      recommendedTechnicalSize: number;
      recommendedPlanningSize: number;
    };
    expect(presentation.recommendedTechnicalSize).toBeGreaterThanOrEqual(0);
    expect(presentation.recommendedPlanningSize).toBeGreaterThanOrEqual(0);
  });

  it("freezes a company attribution without changing the physics input", () => {
    const plain = mapCompletedCalculation({ userId: USER_ID, input, payload });
    const attributed = mapCompletedCalculation({
      userId: USER_ID,
      input,
      payload,
      reportAttribution: {
        companyName: "Bombe Ltd",
        clientGivenName: "Grace",
        clientFamilyName: "Hopper",
      },
    });
    expect(plain.input).not.toHaveProperty("reportAttribution");
    expect(attributed.input.reportAttribution).toEqual({
      companyName: "Bombe Ltd",
      clientGivenName: "Grace",
      clientFamilyName: "Hopper",
    });
    const physics = { ...attributed.input };
    delete physics.reportAttribution;
    expect(physics).toEqual(plain.input);
    expect(attributed.result_snapshot).toEqual(plain.result_snapshot);
  });

  it("stores the H25 variant that the calculation actually used", () => {
    expect(row.result_schema_version).toBe("speicher-grenze-result/v3");
    expect(row.result_snapshot.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
    );
    expect(row.input).not.toHaveProperty("dynamisierungApplied");
    const dynamized = mapCompletedCalculation({
      userId: USER_ID,
      input,
      payload: {
        ...payload,
        householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
      },
    });
    expect(dynamized.result_snapshot.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    );
    expect(dynamized.result_snapshot.speicherGrenz).toEqual(
      row.result_snapshot.speicherGrenz,
    );
    expect(dynamized.input).not.toHaveProperty("dynamisierungApplied");
    expect(dynamized.result_schema_version).toBe(
      SPEICHER_GRENZE_RESULT_SCHEMA_VERSION,
    );
  });

  it("rejects a completed calculation without a known H25 token", () => {
    const broken = { ...payload };
    delete (broken as { householdLoadPipeline?: string }).householdLoadPipeline;
    expect(() =>
      mapCompletedCalculation({
        userId: USER_ID,
        input,
        payload: broken,
      }),
    ).toThrow(/householdLoadPipeline/);
  });
});
