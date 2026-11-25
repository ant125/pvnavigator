import { describe, expect, it, vi } from "vitest";
import type { AccessRpcClient } from "@/lib/calculationAccess";
import { encodeSolarDays, type SolarHourInput } from "./solarDaysArtifact";
import { storeRecordedSolarDays } from "./solarDaysStore";

function hour(): SolarHourInput {
  return {
    globalKwhM2: 0,
    beamKwhM2: 0,
    diffuseKwhM2: 0,
    reflectedKwhM2: 0,
    sunElevationDeg: 0,
    temperatureC: 0,
    windSpeedMs: null,
    reconstructed: null,
  };
}

describe("storeRecordedSolarDays", () => {
  it("stores the prepared artifact and does not call PVGIS again", async () => {
    const encoded = encodeSolarDays({
      weatherYear: 2006,
      radiationDatabase: "PVGIS-SARAH2",
      temperatureDatabase: "ERA5",
      windPresent: false,
      reconstructedPresent: false,
      hours: Array.from({ length: 8760 }, hour),
    });
    const rpc = vi.fn<AccessRpcClient["rpc"]>(async () => ({
      data: { sha256: encoded.sha256, compressed_bytes: encoded.gzipBytes },
      error: null,
    }));
    const stored = await storeRecordedSolarDays(
      { rpc } as AccessRpcClient,
      {
        calculationId: "11111111-1111-4111-8111-111111111111",
        solarDays: {
          status: "ready",
          weatherYear: 2006,
          encoded,
          fetchMs: 12,
          radiationDatabase: "PVGIS-SARAH2",
          temperatureDatabase: "ERA5",
          optionalFields: { windSpeed: false, reconstructedFlag: false },
        },
      },
    );
    expect(stored.status).toBe("stored");
    expect(stored.sha256).toBe(encoded.sha256);
    expect(rpc).toHaveBeenCalledTimes(1);
    const args = rpc.mock.calls[0]?.[1] as unknown as {
      p_payload_base64: string;
    };
    expect(args.p_payload_base64).toBe(
      Buffer.from(encoded.bytes).toString("base64"),
    );
  });

  it("leaves the report path intact when the solar query failed", async () => {
    const rpc = vi.fn();
    const stored = await storeRecordedSolarDays(
      { rpc } as unknown as AccessRpcClient,
      {
        calculationId: "11111111-1111-4111-8111-111111111111",
        solarDays: {
          status: "unavailable",
          reason: "timeout",
          message: "Die zusätzliche horizontale PVGIS-Abfrage hat das Zeitlimit erreicht.",
        },
      },
    );
    expect(stored.status).toBe("unavailable");
    expect(rpc).not.toHaveBeenCalled();
  });
});
