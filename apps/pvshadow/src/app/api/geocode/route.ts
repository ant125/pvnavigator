import { geocodeAddress } from "@geocoding/core";
import { NextResponse } from "next/server";

import { admitGeocodeRequest } from "@/lib/geocode/admission";
import {
  ADDRESS_FIELD_MESSAGES,
  parseLegacyAddressQuery,
  toGeocodeQuery,
  validateStructuredAddress,
  type StructuredAddress,
} from "@/lib/geocode/addressInput";
import { verifyHumanRequest } from "@/lib/geocode/botCheck";
import { GEOCODE_MESSAGES, type GeocodeResponseCode } from "@/lib/geocode/messages";
import {
  MIN_CLIENT_HASH_SECRET_LENGTH,
  hashClientAddress,
  isSameOriginRequest,
  readLimitedJsonBody,
  resolveClientAddress,
} from "@/lib/geocode/serverGuards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Google must answer within this time, otherwise the lookup is unavailable. */
const GOOGLE_TIMEOUT_MS = 5000;

const CLIENT_HASH_SECRET_ENV = "PVSHADOW_CLIENT_HASH_SECRET";

// Google status values that may appear in logs. Never the error_message text.
const LOGGABLE_GOOGLE_STATUS = new Set([
  "ZERO_RESULTS",
  "IMPRECISE_RESULT",
  "POSTAL_CODE_MISMATCH",
  "OVER_DAILY_LIMIT",
  "OVER_QUERY_LIMIT",
  "REQUEST_DENIED",
  "INVALID_REQUEST",
  "UNKNOWN_ERROR",
  "TIMEOUT",
]);

const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function log(outcome: string, detail?: Record<string, string | undefined>) {
  // Outcome codes only: no address, IP, client hash, key or Google message.
  console.warn(JSON.stringify({ event: "pvshadow_geocode", outcome, ...detail }));
}

function reply(
  httpStatus: number,
  code: Exclude<GeocodeResponseCode, "OK" | "INVALID_ADDRESS">,
  retryAfterSeconds?: number
) {
  const headers: Record<string, string> = { ...BASE_HEADERS };
  if (retryAfterSeconds !== undefined) headers["Retry-After"] = String(retryAfterSeconds);
  return NextResponse.json(
    {
      status: code,
      message: GEOCODE_MESSAGES[code],
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
    { status: httpStatus, headers }
  );
}

const STRUCTURED_KEYS = ["city", "houseNumber", "postalCode", "street"];

/** Exactly the four string fields, or the legacy single-string body. */
function parseBody(value: unknown): StructuredAddress | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length === 4 && keys.every((key, index) => key === STRUCTURED_KEYS[index])) {
    if (STRUCTURED_KEYS.every((key) => typeof record[key] === "string")) {
      return {
        street: record.street as string,
        houseNumber: record.houseNumber as string,
        postalCode: record.postalCode as string,
        city: record.city as string,
      };
    }
    return null;
  }
  if (keys.length === 1 && keys[0] === "address" && typeof record.address === "string") {
    return parseLegacyAddressQuery(record.address);
  }
  return null;
}

function geocodeStatusOf(error: unknown): string | null {
  if (error && typeof error === "object" && "geocodeStatus" in error) {
    const status = (error as { geocodeStatus: unknown }).geocodeStatus;
    return typeof status === "string" ? status : null;
  }
  return null;
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    log("rejected_origin");
    return reply(403, "FORBIDDEN");
  }

  const body = await readLimitedJsonBody(request);
  if (!body.ok) {
    log(`rejected_${body.reason}`);
    if (body.reason === "too_large") return reply(413, "INVALID_REQUEST");
    if (body.reason === "unsupported_media_type") return reply(415, "INVALID_REQUEST");
    return reply(400, "INVALID_REQUEST");
  }

  const verdict = await verifyHumanRequest();
  if (verdict === "bot") {
    log("rejected_bot");
    return reply(403, "FORBIDDEN");
  }
  if (verdict === "error") {
    log("bot_check_failed");
    return reply(503, "UNAVAILABLE");
  }

  const parsed = parseBody(body.value);
  if (!parsed) {
    log("rejected_body_shape");
    return reply(400, "INVALID_REQUEST");
  }
  const validation = validateStructuredAddress(parsed);
  if (!validation.ok) {
    log("rejected_address", { field: validation.field });
    return NextResponse.json(
      { status: "INVALID_ADDRESS", field: validation.field, message: ADDRESS_FIELD_MESSAGES[validation.field] },
      { status: 400, headers: BASE_HEADERS }
    );
  }

  const clientAddress = resolveClientAddress(request);
  if (!clientAddress) {
    log("client_address_missing");
    return reply(503, "UNAVAILABLE");
  }
  const secret = process.env[CLIENT_HASH_SECRET_ENV] ?? "";
  if (secret.length < MIN_CLIENT_HASH_SECRET_LENGTH) {
    log("not_configured", { setting: CLIENT_HASH_SECRET_ENV });
    return reply(503, "UNAVAILABLE");
  }
  const clientHash = hashClientAddress(clientAddress, secret);

  // The global budget unit is reserved here, before the external request,
  // and is not returned if Google fails: a retry needs a new admission.
  const admission = await admitGeocodeRequest(clientHash, (failure, sqlState) =>
    log("admission_failed", { failure, sqlState })
  );
  if (admission.outcome === "client_limited") {
    log("client_limited");
    return reply(429, "RATE_LIMITED", admission.retryAfterSeconds);
  }
  if (admission.outcome === "budget_exhausted") {
    log("budget_exhausted");
    return reply(503, "UNAVAILABLE", admission.retryAfterSeconds);
  }
  if (admission.outcome !== "admitted") {
    return reply(503, "UNAVAILABLE");
  }

  try {
    // Germany only (request filter and result check), exact building
    // address, and the resolved postal code must match the entered one.
    const result = await geocodeAddress(toGeocodeQuery(validation.address), {
      timeoutMs: GOOGLE_TIMEOUT_MS,
      countryCode: "DE",
      language: "de",
      region: "de",
      requireExactAddress: true,
      expectedPostalCode: validation.address.postalCode,
    });
    if (!isCoordinate(result.latitude, 90) || !isCoordinate(result.longitude, 180)) {
      log("google_invalid_coordinates");
      return reply(503, "UNAVAILABLE");
    }
    return NextResponse.json(
      {
        status: "OK",
        results: [{ geometry: { location: { lat: result.latitude, lng: result.longitude } } }],
      },
      { status: 200, headers: BASE_HEADERS }
    );
  } catch (error) {
    const status = geocodeStatusOf(error);
    const loggable = status && LOGGABLE_GOOGLE_STATUS.has(status) ? status : "OTHER";
    if (status === "ZERO_RESULTS") {
      return reply(404, "NOT_FOUND");
    }
    if (status === "IMPRECISE_RESULT") {
      log("google_imprecise");
      return reply(422, "NOT_PRECISE");
    }
    if (status === "POSTAL_CODE_MISMATCH") {
      log("google_postal_code_mismatch");
      return reply(422, "POSTAL_CODE_MISMATCH");
    }
    log("google_failed", { googleStatus: loggable });
    return reply(503, "UNAVAILABLE");
  }
}
