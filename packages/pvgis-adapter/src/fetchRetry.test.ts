import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Exercises HTTP 429 / 529 / timeout retry behaviour of the seriescalc path
 * via {@link loadPVGISHourlyProfilesByYear} with a mocked fetch.
 */

function minimalHourlyJson(year: number) {
  const outputs: Array<{ time: string; P: number }> = [];
  for (let m = 1; m <= 12; m++) {
    const days = m === 2 ? 28 : [4, 6, 9, 11].includes(m) ? 30 : 31;
    for (let d = 1; d <= days; d++) {
      for (let h = 0; h < 24; h++) {
        const mm = String(m).padStart(2, "0");
        const dd = String(d).padStart(2, "0");
        const hh = String(h).padStart(2, "0");
        outputs.push({ time: `${year}${mm}${dd}:${hh}00`, P: 100 });
      }
    }
  }
  return {
    outputs: { hourly: outputs },
  };
}

describe("PVGIS fetch retry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("retries HTTP 429 then succeeds", async () => {
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts += 1;
        if (attempts < 2) {
          return new Response("slow down", { status: 429 });
        }
        return new Response(JSON.stringify(minimalHourlyJson(2018)), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    const { loadPVGISHourlyProfilesByYear } = await import("./index");
    const byYear = await loadPVGISHourlyProfilesByYear({
      latitude: 48.1,
      longitude: 11.5,
      systemSizeKwP: 5,
      tiltDeg: 30,
      azimuthDeg: 0,
      startYear: 2018,
      endYear: 2018,
    });
    expect(attempts).toBe(2);
    expect(byYear[2018]).toHaveLength(8760);
  });

  it("retries HTTP 529 then succeeds", async () => {
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts += 1;
        if (attempts < 2) {
          return new Response("overloaded", { status: 529 });
        }
        return new Response(JSON.stringify(minimalHourlyJson(2018)), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    const { loadPVGISHourlyProfilesByYear } = await import("./index");
    const byYear = await loadPVGISHourlyProfilesByYear({
      latitude: 48.1,
      longitude: 11.5,
      systemSizeKwP: 5,
      tiltDeg: 30,
      azimuthDeg: 0,
      startYear: 2018,
      endYear: 2018,
    });
    expect(attempts).toBe(2);
    expect(byYear[2018]).toHaveLength(8760);
  });

  it("does not retry HTTP 400", async () => {
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts += 1;
        return new Response("bad", { status: 400 });
      })
    );
    const { loadPVGISHourlyProfilesByYear } = await import("./index");
    await expect(
      loadPVGISHourlyProfilesByYear({
        latitude: 48.1,
        longitude: 11.5,
        systemSizeKwP: 5,
        tiltDeg: 30,
        azimuthDeg: 0,
        startYear: 2018,
        endYear: 2018,
      })
    ).rejects.toThrow(/PVGIS request failed: 400/);
    expect(attempts).toBe(1);
  });

  it("retries AbortError timeout then succeeds", async () => {
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts += 1;
        if (attempts < 2) {
          const err = new Error("aborted");
          err.name = "AbortError";
          throw err;
        }
        return new Response(JSON.stringify(minimalHourlyJson(2018)), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    const { loadPVGISHourlyProfilesByYear } = await import("./index");
    const byYear = await loadPVGISHourlyProfilesByYear({
      latitude: 48.1,
      longitude: 11.5,
      systemSizeKwP: 5,
      tiltDeg: 30,
      azimuthDeg: 0,
      startYear: 2018,
      endYear: 2018,
    });
    expect(attempts).toBe(2);
    expect(byYear[2018]).toHaveLength(8760);
  });
});
