import type { AccessRpcClient } from "@/lib/calculationAccess";
import {
  decodePvWeather,
  PV_WEATHER_FORMAT_VERSION,
  type EncodedPvWeather,
  type PvWeatherDocument,
} from "@/lib/pvWeatherArtifact";

export type PvWeatherStoreResult = {
  status: "stored" | "unavailable";
  sha256: string | null;
  gzipBytes: number | null;
  uncompressedBytes: number | null;
  encodeMs: number;
  rpcMs: number;
};

export type PvWeatherLoadResult =
  | {
      status: "ready";
      document: PvWeatherDocument;
      sha256: string;
      gzipBytes: number;
      rpcMs: number;
      decodeMs: number;
    }
  | {
      status: "missing" | "corrupt" | "unauthenticated";
      rpcMs: number;
    };

type StoredRow = {
  format_version?: unknown;
  payload_base64?: unknown;
  sha256?: unknown;
  uncompressed_bytes?: unknown;
  compressed_bytes?: unknown;
};

function logPvWeather(
  event: string,
  details: Record<string, string | number | null>,
): void {
  console.info(JSON.stringify({ event, ...details }));
}

/**
 * Stores an already encoded document for a calculation that exists.
 * A failure leaves that calculation in place. Callers must not fetch
 * PVGIS again to fill the gap.
 */
export async function storeRecordedPvWeather(
  supabase: AccessRpcClient,
  args: { calculationId: string; encoded: EncodedPvWeather },
): Promise<PvWeatherStoreResult> {
  const empty: PvWeatherStoreResult = {
    status: "unavailable",
    sha256: null,
    gzipBytes: null,
    uncompressedBytes: null,
    encodeMs: args.encoded.encodeMs,
    rpcMs: 0,
  };
  const started = performance.now();
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await supabase.rpc("store_calculation_pv_weather", {
      p_calculation_id: args.calculationId,
      p_format_version: PV_WEATHER_FORMAT_VERSION,
      p_payload_base64: Buffer.from(args.encoded.bytes).toString("base64"),
      p_sha256: args.encoded.sha256,
      p_uncompressed_bytes: args.encoded.uncompressedBytes,
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    console.error("PV weather store failed", args.calculationId, caught);
    return { ...empty, rpcMs: performance.now() - started };
  }
  const rpcMs = performance.now() - started;
  if (error) {
    console.error("PV weather store failed", args.calculationId, error.message);
    return { ...empty, rpcMs };
  }
  const row = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  if (row.sha256 !== args.encoded.sha256) {
    console.error("PV weather store checksum was not confirmed", args.calculationId);
    return { ...empty, rpcMs };
  }
  logPvWeather("pv-weather-stored", {
    calculationId: args.calculationId,
    sha256: args.encoded.sha256,
    gzipBytes: args.encoded.gzipBytes,
    uncompressedBytes: args.encoded.uncompressedBytes,
    encodeMs: Number(args.encoded.encodeMs.toFixed(1)),
    rpcMs: Number(rpcMs.toFixed(1)),
  });
  return {
    status: "stored",
    sha256: args.encoded.sha256,
    gzipBytes: args.encoded.gzipBytes,
    uncompressedBytes: args.encoded.uncompressedBytes,
    encodeMs: args.encoded.encodeMs,
    rpcMs,
  };
}

function rowsOf(data: unknown): StoredRow[] {
  if (Array.isArray(data)) return data as StoredRow[];
  if (data && typeof data === "object") return [data as StoredRow];
  return [];
}

/**
 * Loads the PV series of one owned calculation.
 * A missing row and a foreign calculation look the same to the caller.
 * This function does not call PVGIS.
 */
export async function loadRecordedPvWeather(
  supabase: AccessRpcClient,
  calculationId: string,
): Promise<PvWeatherLoadResult> {
  const started = performance.now();
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await supabase.rpc("load_calculation_pv_weather", {
      p_calculation_id: calculationId,
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    console.error("PV weather load failed", calculationId, caught);
    return { status: "corrupt", rpcMs: performance.now() - started };
  }
  const rpcMs = performance.now() - started;
  if (error) {
    if (error.message.includes("PVN_PV_WEATHER_UNAUTHENTICATED")) {
      return { status: "unauthenticated", rpcMs };
    }
    console.error("PV weather load failed", calculationId, error.message);
    return { status: "corrupt", rpcMs };
  }
  const rows = rowsOf(data);
  if (rows.length !== 1) return { status: "missing", rpcMs };
  const row = rows[0];
  if (
    row.format_version !== PV_WEATHER_FORMAT_VERSION ||
    typeof row.payload_base64 !== "string" ||
    typeof row.sha256 !== "string" ||
    typeof row.uncompressed_bytes !== "number" ||
    typeof row.compressed_bytes !== "number"
  ) {
    console.error("PV weather row is incomplete", calculationId);
    return { status: "corrupt", rpcMs };
  }
  const decodeStarted = performance.now();
  try {
    const bytes = Buffer.from(row.payload_base64, "base64");
    if (bytes.length !== row.compressed_bytes) {
      throw new Error("PV weather compressed size does not match");
    }
    const decoded = decodePvWeather(bytes, {
      sha256: row.sha256,
      uncompressedBytes: row.uncompressed_bytes,
    });
    return {
      status: "ready",
      document: decoded,
      sha256: decoded.sha256,
      gzipBytes: bytes.length,
      rpcMs,
      decodeMs: performance.now() - decodeStarted,
    };
  } catch (caught) {
    console.error("PV weather payload was rejected", calculationId, caught);
    return { status: "corrupt", rpcMs };
  }
}
