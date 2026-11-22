import type { AccessRpcClient } from "@/lib/calculationAccess";
import type { SolarDaysPreparation } from "@/lib/prepareHorizontalSolarDays";
import {
  decodeSolarDays,
  SOLAR_DAYS_FORMAT_VERSION,
  type SolarDaysDocument,
} from "@/lib/solarDaysArtifact";

export type SolarDaysWriteStatus = "stored" | "unavailable";

export type SolarDaysStoreResult = {
  status: SolarDaysWriteStatus;
  sha256: string | null;
  gzipBytes: number | null;
  jsonBytes: number | null;
  rpcMs: number;
};

export type SolarDaysLoadResult =
  | {
      status: "ready";
      document: SolarDaysDocument;
      sha256: string;
      gzipBytes: number;
      rpcMs: number;
      decodeMs: number;
    }
  | {
      status: "unavailable";
      reason: "missing" | "invalid";
      rpcMs: number;
    };

type StoredRow = {
  format_version?: unknown;
  weather_year?: unknown;
  payload_base64?: unknown;
  sha256?: unknown;
  uncompressed_bytes?: unknown;
  compressed_bytes?: unknown;
};

function logSolarDays(
  event: string,
  details: Record<string, string | number | null>,
): void {
  console.info(JSON.stringify({ event, ...details }));
}

/**
 * Stores the artifact already produced for this calculation.
 * Does not call PVGIS and does not encode a second copy.
 * A failure leaves the report and the year series in place.
 */
export async function storeRecordedSolarDays(
  supabase: AccessRpcClient,
  args: {
    calculationId: string;
    solarDays: SolarDaysPreparation;
  },
): Promise<SolarDaysStoreResult> {
  const empty: SolarDaysStoreResult = {
    status: "unavailable",
    sha256: null,
    gzipBytes: null,
    jsonBytes: null,
    rpcMs: 0,
  };
  if (args.solarDays.status !== "ready") {
    const reason =
      args.solarDays.status === "not-requested"
        ? "not-requested"
        : args.solarDays.reason;
    console.warn(
      `[speicher] solar days were not stored reason=${reason} calculation=${args.calculationId}`,
    );
    return empty;
  }

  const encoded = args.solarDays.encoded;
  const started = performance.now();
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await supabase.rpc("store_calculation_solar_days", {
      p_calculation_id: args.calculationId,
      p_format_version: SOLAR_DAYS_FORMAT_VERSION,
      p_weather_year: args.solarDays.weatherYear,
      p_payload_base64: Buffer.from(encoded.bytes).toString("base64"),
      p_sha256: encoded.sha256,
      p_uncompressed_bytes: encoded.jsonBytes,
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    console.error("Solar days store failed", args.calculationId, caught);
    return { ...empty, rpcMs: performance.now() - started };
  }
  const rpcMs = performance.now() - started;
  const storedSha =
    data && typeof data === "object"
      ? (data as { sha256?: unknown }).sha256
      : null;
  const storedBytes =
    data && typeof data === "object"
      ? (data as { compressed_bytes?: unknown }).compressed_bytes
      : null;
  if (
    error ||
    storedSha !== encoded.sha256 ||
    storedBytes !== encoded.gzipBytes
  ) {
    console.error("Solar days store did not confirm the checksum", {
      calculationId: args.calculationId,
      message: error?.message ?? "checksum mismatch",
    });
    return { ...empty, rpcMs };
  }

  logSolarDays("solar-days-stored", {
    calculationId: args.calculationId,
    weatherYear: args.solarDays.weatherYear,
    sha256: encoded.sha256,
    gzipBytes: encoded.gzipBytes,
    jsonBytes: encoded.jsonBytes,
    rpcMs: Number(rpcMs.toFixed(1)),
  });
  return {
    status: "stored",
    sha256: encoded.sha256,
    gzipBytes: encoded.gzipBytes,
    jsonBytes: encoded.jsonBytes,
    rpcMs,
  };
}

function rowsOf(data: unknown): StoredRow[] {
  if (Array.isArray(data)) return data as StoredRow[];
  if (data && typeof data === "object") return [data as StoredRow];
  return [];
}

/**
 * Loads one owned solar-days artifact through the caller's session.
 * The RPC returns no row for every other calculation id.
 */
export async function loadRecordedSolarDays(
  supabase: AccessRpcClient,
  calculationId: string,
): Promise<SolarDaysLoadResult> {
  const started = performance.now();
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await supabase.rpc("load_calculation_solar_days", {
      p_calculation_id: calculationId,
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    console.error("Solar days load failed", calculationId, caught);
    return {
      status: "unavailable",
      reason: "invalid",
      rpcMs: performance.now() - started,
    };
  }
  const rpcMs = performance.now() - started;
  if (error) {
    console.error("Solar days load failed", calculationId, error.message);
    return { status: "unavailable", reason: "invalid", rpcMs };
  }
  const rows = rowsOf(data);
  if (rows.length !== 1) {
    return { status: "unavailable", reason: "missing", rpcMs };
  }
  const row = rows[0];
  if (
    row.format_version !== SOLAR_DAYS_FORMAT_VERSION ||
    typeof row.weather_year !== "number" ||
    typeof row.payload_base64 !== "string" ||
    typeof row.sha256 !== "string" ||
    typeof row.compressed_bytes !== "number"
  ) {
    console.error("Solar days row is incomplete", calculationId);
    return { status: "unavailable", reason: "invalid", rpcMs };
  }

  const decodeStarted = performance.now();
  try {
    const bytes = Buffer.from(row.payload_base64, "base64");
    if (bytes.length !== row.compressed_bytes) {
      throw new Error("Solar days compressed size does not match");
    }
    const document = decodeSolarDays(bytes, { expectedSha256: row.sha256 });
    if (document.weatherYear !== row.weather_year) {
      throw new Error("Solar days weather year does not match the stored year");
    }
    return {
      status: "ready",
      document,
      sha256: row.sha256,
      gzipBytes: bytes.length,
      rpcMs,
      decodeMs: performance.now() - decodeStarted,
    };
  } catch (caught) {
    console.error("Solar days payload was rejected", calculationId, caught);
    return { status: "unavailable", reason: "invalid", rpcMs };
  }
}
