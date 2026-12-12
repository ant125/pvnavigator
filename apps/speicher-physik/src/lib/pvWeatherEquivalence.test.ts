import { describe, expect, it, vi } from "vitest";

import { commuterEvInput } from "@/test/evFixtures";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { adaptPvToTimeStep } from "./multiYearSimulation";
import {
  decodePvWeather,
  encodePvWeather,
  type PvWeatherCapture,
} from "./pvWeatherArtifact";
import { PV_WEATHER_CORRUPT_MESSAGE } from "./pvWeatherFormat";
import { runStoredRobustnessBatch } from "./robustnessBatch";
import {
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
} from "../../../../packages/pv-core";

const STEPS = STEPS_PER_NON_LEAP_YEAR_15;

function productionSeries(): PvWeatherCapture {
  const seriesByYear: Record<number, number[]> = {};
  for (const year of DEFAULT_MULTI_YEAR_YEARS) {
    const series = new Array<number>(STEPS);
    for (let step = 0; step < STEPS; step += 1) {
      const hour = Math.floor((step % 96) / 4);
      series[step] = hour >= 7 && hour < 18 ? (hour - 6) * 0.11 + (year % 3) * 0.01 : 0;
    }
    seriesByYear[year] = series;
  }
  return {
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
    latitude: 48.137154,
    longitude: 11.575382,
    surfaceCount: 5,
    seriesByYear,
  };
}

function expectSame(actual: unknown, expected: unknown, path = "$"): void {
  if (path.endsWith(".createdAt")) return;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    expect(Array.isArray(actual) && Array.isArray(expected), path).toBe(true);
    const left = actual as unknown[];
    const right = expected as unknown[];
    expect(left.length, path).toBe(right.length);
    for (let index = 0; index < left.length; index += 1) {
      expectSame(left[index], right[index], `${path}[${index}]`);
    }
    return;
  }
  if (
    actual &&
    expected &&
    typeof actual === "object" &&
    typeof expected === "object"
  ) {
    const left = actual as Record<string, unknown>;
    const right = expected as Record<string, unknown>;
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of keys) {
      expectSame(left[key], right[key], `${path}.${key}`);
    }
    return;
  }
  expect(Object.is(actual, expected), path).toBe(true);
}

const source = productionSeries();
const stored = decodePvWeather(encodePvWeather(source).bytes);
const originalPv = (year: number) => [...source.seriesByYear[year]];
const restoredPv = (year: number) => [...stored.seriesByYear[year]];

describe("stored PV weather stays numerically identical", () => {
  it("keeps an already expanded series unchanged", () => {
    const series = stored.seriesByYear[2016];
    expect(adaptPvToTimeStep(series, TIME_STEP_HOURS_15)).toBe(series);
  });

  it("does not call PVGIS when a robustness batch has no usable series", async () => {
    const fetchMock = vi.fn();
    const original = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;
    try {
      await expect(
        runStoredRobustnessBatch({
          input: {
            annualConsumptionKWh: 4500,
            pvSystemKwP: 8,
            street: "Marienplatz",
            houseNumber: "1",
            postalCode: "80331",
            city: "München",
            tiltDeg: 30,
            azimuthDeg: 180,
            ev: commuterEvInput({
              chargingStrategy: "pv-surplus",
              phaseMode: "automatic",
            }),
          },
          snapshot: {
            robustnessContinuation: {
              batchSize: 4,
              householdCount: 27,
              wasserWasserCount: 0,
              bdewTechnicalSizeKwh: 10,
              energyCapacityKwh: 10,
              productionTechnicalSizeKwh: null,
            },
          },
          kind: "household",
          offset: 0,
          pvByYear: {},
        }),
      ).rejects.toThrow(PV_WEATHER_CORRUPT_MESSAGE);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });

  it.each([
    {
      name: "Standardladen und Luft/Wasser",
      ev: commuterEvInput(),
      technology: "luftwasser" as const,
    },
    {
      name: "PV-Überschussladen mit Bedarfsabsicherung und Luft/Wasser",
      ev: commuterEvInput({
        chargingStrategy: "pv-surplus",
        phaseMode: "automatic",
      }),
      technology: "luftwasser" as const,
    },
    {
      name: "PV-Überschussladen mit Bedarfsabsicherung und Wasser/Wasser",
      ev: commuterEvInput({
        chargingStrategy: "pv-surplus",
        phaseMode: "automatic",
      }),
      technology: "wasserwasser" as const,
    },
  ])(
    "$name",
    async ({ ev, technology }) => {
      const shared = {
        annualConsumptionKWh: 4500,
        pvSystemKwP: 8,
        latitude: 48.137154,
        longitude: 11.575382,
        tiltDeg: 30,
        azimuthDeg: 180,
        heatPumpEnabled: true,
        heatPumpConsumptionKWh: 2500,
        heatPumpTechnology: technology,
        heatPumpDhwService: "space_heat_and_dhw" as const,
        ev,
        backupReserveKwh: 0,
        years: [2016] as const,
        batterySizes: [3, 5, 10, 30],
        householdRobustness: "included" as const,
      };
      const fresh = await calculateSpeicherResult({
        ...shared,
        getPvForYear: originalPv,
      });
      const replayed = await calculateSpeicherResult({
        ...shared,
        getPvForYear: restoredPv,
      });
      expectSame(replayed, fresh);
    },
    180_000,
  );
});
