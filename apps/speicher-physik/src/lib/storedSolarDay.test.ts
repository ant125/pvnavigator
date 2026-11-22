import { describe, expect, it, vi } from "vitest";

import { isAbortError } from "./yearEnergyAnalysis";
import {
  createStoredSolarSession,
  lookupStoredSolarDay,
  parseStoredSolarDay,
  requestStoredSolarDay,
  solarRadiationShares,
  storedSolarDayUrl,
  type StoredSolarDay,
} from "./storedSolarDay";

const ID = "68d070b0-9b45-488f-9d92-1522e91b6d01";
const FOREIGN = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function day(overrides: Partial<StoredSolarDay> = {}): StoredSolarDay {
  return {
    weatherYear: 2006,
    date: "2006-12-17",
    month: 12,
    day: 17,
    globalKwhM2: 0.357,
    beamKwhM2: 0.01,
    diffuseKwhM2: 0.347,
    reflectedKwhM2: 0,
    directFractionPercent: 2.801120448179272,
    daylightMeanTemperatureC: 4.75,
    maxSunElevationDeg: 18.27,
    sunElevationHours: 7,
    sunHourNote: "Anzahl lokaler Stunden mit Sonnenhöhe über 0°. Keine gemessene Sonnenscheindauer.",
    reconstructedHours: 0,
    ...overrides,
  };
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    status: "ready",
    view: "day",
    ...day(),
    ...overrides,
  };
}

describe("stored solar day", () => {
  it("requests one day and not the hourly series", () => {
    const url = storedSolarDayUrl(ID, 12, 17);
    expect(url).toBe(`/api/calculations/${ID}/solar-days?month=12&day=17`);
    expect(url).not.toContain("hours");
    expect(url).not.toContain("pvgis");
  });

  it("keeps a loaded day and stops after a missing artifact", () => {
    const session = createStoredSolarSession();
    expect(lookupStoredSolarDay(session, 12, 17).action).toBe("fetch");
    session.cache.set("12-17", day());
    expect(lookupStoredSolarDay(session, 12, 17)).toEqual({
      action: "cached",
      day: day(),
    });
    expect(lookupStoredSolarDay(session, 12, 20).action).toBe("fetch");
    session.absent = true;
    expect(lookupStoredSolarDay(session, 12, 20).action).toBe("absent");
  });

  it("rejects a solar day that does not match the selected energy day", () => {
    expect(parseStoredSolarDay(payload(), { weatherYear: 2006, month: 12, day: 17 })?.date).toBe(
      "2006-12-17",
    );
    expect(parseStoredSolarDay(payload({ day: 20, date: "2006-12-20" }), {
      weatherYear: 2006,
      month: 12,
      day: 17,
    })).toBeNull();
    expect(parseStoredSolarDay(payload({ weatherYear: 2005, date: "2005-12-17" }), {
      weatherYear: 2006,
      month: 12,
      day: 17,
    })).toBeNull();
    expect(parseStoredSolarDay({ status: "unavailable" }, {
      weatherYear: 2006,
      month: 12,
      day: 17,
    })).toBeNull();
  });

  it("builds the bar from stored components and keeps a non-zero reflection", () => {
    const flat = solarRadiationShares(day());
    expect(flat?.directPercent).toBeCloseTo(2.801120448179272, 6);
    expect(flat?.diffusePercent).toBeCloseTo(97.19887955182073, 4);
    expect(flat?.reflectedPercent).toBe(0);
    const tilted = solarRadiationShares(day({
      globalKwhM2: 1,
      beamKwhM2: 0.6,
      diffuseKwhM2: 0.3,
      reflectedKwhM2: 0.1,
    }));
    expect(tilted).toEqual({
      directPercent: 60,
      diffusePercent: 30,
      reflectedPercent: 10,
    });
    expect(solarRadiationShares(day({ globalKwhM2: 0, directFractionPercent: null }))).toBeNull();
    expect(solarRadiationShares(day({ reflectedKwhM2: null }))).toBeNull();
  });

  it("treats a missing artifact as missing and a bad payload as an error", async () => {
    const missing = await requestStoredSolarDay(
      ID,
      { weatherYear: 2006, month: 12, day: 17 },
      new AbortController().signal,
      vi.fn(async () => new Response(JSON.stringify({ status: "unavailable", reason: "missing" }), { status: 404 })),
    );
    expect(missing.status).toBe("missing");

    const foreign = await requestStoredSolarDay(
      FOREIGN,
      { weatherYear: 2006, month: 12, day: 17 },
      new AbortController().signal,
      vi.fn(async () => new Response(JSON.stringify({ status: "unavailable", reason: "missing" }), { status: 404 })),
    );
    expect(foreign.status).toBe("missing");

    const broken = await requestStoredSolarDay(
      ID,
      { weatherYear: 2006, month: 12, day: 17 },
      new AbortController().signal,
      vi.fn(async () => new Response("{", { status: 200, headers: { "content-type": "application/json" } })),
    );
    expect(broken.status).toBe("error");
  });

  it("ignores a response that arrives after the day changed", async () => {
    const controller = new AbortController();
    let release: (value: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const request = requestStoredSolarDay(
      ID,
      { weatherYear: 2006, month: 12, day: 17 },
      controller.signal,
      vi.fn(() => pending),
    );
    controller.abort();
    release(new Response(JSON.stringify(payload()), { status: 200 }));
    await expect(request).resolves.toEqual({ status: "aborted" });
  });

  it("settles a browser rejection of the abort reason without failing the load", async () => {
    const controller = new AbortController();
    const request = requestStoredSolarDay(
      ID,
      { weatherYear: 2006, month: 12, day: 17 },
      controller.signal,
      () =>
        new Promise((_resolve, reject) => {
          controller.signal.addEventListener("abort", () => {
            reject(controller.signal.reason);
          });
        }),
    );
    controller.abort();
    await expect(request).resolves.toEqual({ status: "aborted" });
    expect(isAbortError(controller.signal.reason)).toBe(true);
    expect(isAbortError("superseded")).toBe(true);
    expect(isAbortError(new TypeError("Failed to fetch"))).toBe(false);
  });
});
