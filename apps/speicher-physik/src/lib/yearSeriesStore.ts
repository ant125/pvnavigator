import type { AccessRpcClient } from "@/lib/calculationAccess";
import type { HouseholdLoadPipeline } from "@/lib/householdLoadPipeline";
import type { TechnicalYearSeriesCapture } from "@/lib/technicalDayProfiles";
import {
  decodeYearSeries,
  encodeYearSeries,
  YEAR_SERIES_FORMAT_VERSION,
  type YearSeriesDocument,
} from "@/lib/yearSeriesArtifact";

export type YearSeriesWriteStatus = "stored" | "unavailable";

export type YearSeriesStoreResult = {
  status: YearSeriesWriteStatus;
  sha256: string | null;
  gzipBytes: number | null;
  jsonBytes: number | null;
  encodeMs: number;
  rpcMs: number;
};

export type YearSeriesLoadResult =
  | {
      status: "ready";
      document: YearSeriesDocument;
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

function logYearSeries(
  event: string,
  details: Record<string, string | number | null>,
): void {
  console.info(JSON.stringify({ event, ...details }));
}

/**
 * Encodes the includeHourly year and stores it for a calculation that
 * already exists. A failure leaves that calculation in place.
 */
export async function storeRecordedYearSeries(
  supabase: AccessRpcClient,
  args: {
    calculationId: string;
    series: TechnicalYearSeriesCapture | null;
    householdLoadPipeline: HouseholdLoadPipeline;
  },
): Promise<YearSeriesStoreResult> {
  const empty: YearSeriesStoreResult = {
    status: "unavailable",
    sha256: null,
    gzipBytes: null,
    jsonBytes: null,
    encodeMs: 0,
    rpcMs: 0,
  };
  if (!args.series || !args.series.householdKwh) {
    console.error("Year series was not captured for", args.calculationId);
    return empty;
  }

  let encoded;
  try {
    encoded = encodeYearSeries({
      weatherYear: args.series.weatherYear,
      weatherDatabase: args.series.weatherDatabase,
      householdLoadPipeline: args.householdLoadPipeline,
      batteryModelVersion: args.series.batteryModelVersion,
      technicalCapacityKwh: args.series.technicalCapacityKwh,
      timeStepHours: args.series.timeStepHours,
      socStartFraction: args.series.socStartFraction,
      householdKwh: args.series.householdKwh,
      heatPumpKwh: args.series.heatPumpKwh,
      evKwh: args.series.evKwh,
      loadKwh: args.series.loadKwh,
      pvKwh: args.series.pvKwh,
      batteryChargeKwh: args.series.batteryChargeKwh,
      batteryDischargeKwh: args.series.batteryDischargeKwh,
      soc: args.series.soc,
      gridImportKwh: args.series.gridImportKwh,
      gridExportKwh: args.series.gridExportKwh,
    });
  } catch (error) {
    console.error("Year series encode failed", args.calculationId, error);
    return empty;
  }

  const encodeMs = encoded.stringifyMs + encoded.gzipMs;
  const started = performance.now();
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await supabase.rpc("store_calculation_year_series", {
      p_calculation_id: args.calculationId,
      p_format_version: YEAR_SERIES_FORMAT_VERSION,
      p_weather_year: args.series.weatherYear,
      p_payload_base64: Buffer.from(encoded.bytes).toString("base64"),
      p_sha256: encoded.sha256,
      p_uncompressed_bytes: encoded.jsonBytes,
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    console.error("Year series store failed", args.calculationId, caught);
    return { ...empty, encodeMs, rpcMs: performance.now() - started };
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
    console.error("Year series store did not confirm the checksum", {
      calculationId: args.calculationId,
      message: error?.message ?? "checksum mismatch",
    });
    return {
      ...empty,
      encodeMs,
      rpcMs,
    };
  }

  logYearSeries("year-series-stored", {
    calculationId: args.calculationId,
    sha256: encoded.sha256,
    gzipBytes: encoded.gzipBytes,
    jsonBytes: encoded.jsonBytes,
    encodeMs: Number(encodeMs.toFixed(1)),
    rpcMs: Number(rpcMs.toFixed(1)),
  });
  return {
    status: "stored",
    sha256: encoded.sha256,
    gzipBytes: encoded.gzipBytes,
    jsonBytes: encoded.jsonBytes,
    encodeMs,
    rpcMs,
  };
}

function rowsOf(data: unknown): StoredRow[] {
  if (Array.isArray(data)) return data as StoredRow[];
  if (data && typeof data === "object") return [data as StoredRow];
  return [];
}

/**
 * Loads one owned year series through the caller's session.
 * The RPC refuses every other calculation id.
 */
export async function loadRecordedYearSeries(
  supabase: AccessRpcClient,
  calculationId: string,
): Promise<YearSeriesLoadResult> {
  const started = performance.now();
  let data: unknown;
  let error: { message: string } | null;
  try {
    const response = await supabase.rpc("load_calculation_year_series", {
      p_calculation_id: calculationId,
    });
    data = response.data;
    error = response.error;
  } catch (caught) {
    console.error("Year series load failed", calculationId, caught);
    return {
      status: "unavailable",
      reason: "invalid",
      rpcMs: performance.now() - started,
    };
  }
  const rpcMs = performance.now() - started;
  if (error) {
    console.error("Year series load failed", calculationId, error.message);
    return { status: "unavailable", reason: "invalid", rpcMs };
  }
  const rows = rowsOf(data);
  if (rows.length !== 1) {
    return { status: "unavailable", reason: "missing", rpcMs };
  }
  const row = rows[0];
  if (
    row.format_version !== YEAR_SERIES_FORMAT_VERSION ||
    typeof row.payload_base64 !== "string" ||
    typeof row.sha256 !== "string" ||
    typeof row.compressed_bytes !== "number"
  ) {
    console.error("Year series row is incomplete", calculationId);
    return { status: "unavailable", reason: "invalid", rpcMs };
  }

  const decodeStarted = performance.now();
  try {
    const bytes = Buffer.from(row.payload_base64, "base64");
    if (bytes.length !== row.compressed_bytes) {
      throw new Error("Year series compressed size does not match");
    }
    const decoded = decodeYearSeries(bytes, { expectedSha256: row.sha256 });
    if (decoded.sha256 !== row.sha256) {
      throw new Error("Year series checksum does not match");
    }
    return {
      status: "ready",
      document: decoded.document,
      sha256: decoded.sha256,
      gzipBytes: bytes.length,
      rpcMs,
      decodeMs: performance.now() - decodeStarted,
    };
  } catch (caught) {
    console.error("Year series payload was rejected", calculationId, caught);
    return { status: "unavailable", reason: "invalid", rpcMs };
  }
}
