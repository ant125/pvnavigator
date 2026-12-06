import { describe, expect, it, vi } from "vitest";

import type { AccessRpcClient } from "@/lib/calculationAccess";
import {
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "../../../../packages/pv-core";
import { encodePvWeather } from "./pvWeatherArtifact";
import {
  loadRecordedPvWeather,
  storeRecordedPvWeather,
} from "./pvWeatherStore";

describe("pv weather store", () => {
  it("sends the gzip bytes once and does not invent a second copy", async () => {
    const seriesByYear: Record<number, number[]> = {};
    for (const year of DEFAULT_MULTI_YEAR_YEARS) {
      seriesByYear[year] = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15).fill(0);
    }
    seriesByYear[2006][0] = 1.25;
    const encoded = encodePvWeather({
      weatherDatabase: DEFAULT_WEATHER_DATABASE,
      latitude: 48.1,
      longitude: 11.5,
      surfaceCount: 1,
      seriesByYear,
    });
    const rpc = vi.fn<AccessRpcClient["rpc"]>(async (fn) => {
      if (fn === "store_calculation_pv_weather") {
        return {
          data: { sha256: encoded.sha256, compressed_bytes: encoded.gzipBytes },
          error: null,
        };
      }
      return {
        data: [
          {
            format_version: encoded.formatVersion,
            payload_base64: Buffer.from(encoded.bytes).toString("base64"),
            sha256: encoded.sha256,
            uncompressed_bytes: encoded.uncompressedBytes,
            compressed_bytes: encoded.gzipBytes,
          },
        ],
        error: null,
      };
    });
    const stored = await storeRecordedPvWeather({ rpc } as AccessRpcClient, {
      calculationId: "11111111-1111-4111-8111-111111111111",
      encoded,
    });
    expect(stored.status).toBe("stored");
    const loaded = await loadRecordedPvWeather(
      { rpc } as AccessRpcClient,
      "11111111-1111-4111-8111-111111111111",
    );
    expect(loaded.status).toBe("ready");
    if (loaded.status === "ready") {
      expect(Object.is(loaded.document.seriesByYear[2006][0], 1.25)).toBe(true);
    }
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("reports a missing row without a replacement fetch", async () => {
    const rpc = vi.fn<AccessRpcClient["rpc"]>(async () => ({
      data: [],
      error: null,
    }));
    const loaded = await loadRecordedPvWeather(
      { rpc } as AccessRpcClient,
      "11111111-1111-4111-8111-111111111111",
    );
    expect(loaded.status).toBe("missing");
  });
});
