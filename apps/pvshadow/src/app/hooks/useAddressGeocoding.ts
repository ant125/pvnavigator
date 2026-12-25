"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  ADDRESS_FIELD_MESSAGES,
  addressFromKey,
  addressKey,
  isAddressComplete,
  validateStructuredAddress,
  type AddressField,
  type StructuredAddress,
} from "@/lib/geocode/addressInput";
import { GEOCODE_MESSAGES } from "@/lib/geocode/messages";

export const GEOCODE_DEBOUNCE_MS = 700;

export type GeocodeLookupState =
  | { status: "idle" }
  | { status: "invalid"; key: string; field: AddressField; message: string }
  | { status: "loading"; key: string }
  | { status: "found"; key: string; location: { lat: number; lng: number } }
  | { status: "not_found"; key: string; message: string }
  | { status: "not_precise"; key: string; message: string }
  | { status: "rate_limited"; key: string; message: string; retryAfterSeconds: number | null }
  | { status: "unavailable"; key: string; message: string; retryAfterSeconds: number | null };

type Options = {
  /** False while the marker position is the user's choice: no lookups. */
  enabled: boolean;
  debounceMs?: number;
  fetchImpl?: typeof fetch;
  /**
   * Called once per successful lookup, only for the address currently
   * entered and only while lookups are enabled (after the stale check).
   */
  onFound?: (key: string, location: { lat: number; lng: number }) => void;
};

function retryAfterFrom(response: Response, body: Record<string, unknown> | null): number | null {
  const fromBody = Number(body?.retryAfterSeconds);
  if (Number.isFinite(fromBody) && fromBody > 0) return fromBody;
  const fromHeader = Number(response.headers.get("Retry-After"));
  return Number.isFinite(fromHeader) && fromHeader > 0 ? fromHeader : null;
}

async function toLookupState(key: string, response: Response): Promise<GeocodeLookupState> {
  let body: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = await response.json();
    body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    body = null;
  }

  if (response.ok && body?.status === "OK") {
    const results = body.results as Array<{ geometry?: { location?: { lat?: unknown; lng?: unknown } } }> | undefined;
    const location = results?.[0]?.geometry?.location;
    if (typeof location?.lat === "number" && typeof location?.lng === "number") {
      return { status: "found", key, location: { lat: location.lat, lng: location.lng } };
    }
    return { status: "unavailable", key, message: GEOCODE_MESSAGES.UNAVAILABLE, retryAfterSeconds: null };
  }
  if (response.status === 400 && body?.status === "INVALID_ADDRESS" && typeof body.field === "string" && body.field in ADDRESS_FIELD_MESSAGES) {
    const field = body.field as AddressField;
    return { status: "invalid", key, field, message: ADDRESS_FIELD_MESSAGES[field] };
  }
  if (response.status === 422) {
    const message =
      body?.status === "POSTAL_CODE_MISMATCH" ? GEOCODE_MESSAGES.POSTAL_CODE_MISMATCH : GEOCODE_MESSAGES.NOT_PRECISE;
    return { status: "not_precise", key, message };
  }
  if (response.status === 404) {
    return { status: "not_found", key, message: GEOCODE_MESSAGES.NOT_FOUND };
  }
  if (response.status === 429) {
    return { status: "rate_limited", key, message: GEOCODE_MESSAGES.RATE_LIMITED, retryAfterSeconds: retryAfterFrom(response, body) };
  }
  if (response.status === 403) {
    return { status: "unavailable", key, message: GEOCODE_MESSAGES.FORBIDDEN, retryAfterSeconds: null };
  }
  if (response.status === 400 || response.status === 413 || response.status === 415) {
    return { status: "unavailable", key, message: GEOCODE_MESSAGES.INVALID_REQUEST, retryAfterSeconds: null };
  }
  return { status: "unavailable", key, message: GEOCODE_MESSAGES.UNAVAILABLE, retryAfterSeconds: retryAfterFrom(response, body) };
}

/**
 * Address lookup with debounce, cancellation of outdated requests and a
 * sequence check so a late answer for an older address never wins.
 */
const IDLE: GeocodeLookupState = { status: "idle" };

export function useAddressGeocoding(address: StructuredAddress, options: Options) {
  const { enabled, debounceMs = GEOCODE_DEBOUNCE_MS, fetchImpl, onFound } = options;
  const [state, setState] = useState<GeocodeLookupState>({ status: "idle" });
  const [retryToken, setRetryToken] = useState(0);
  const sequence = useRef(0);
  const onFoundRef = useRef(onFound);
  useEffect(() => {
    onFoundRef.current = onFound;
  }, [onFound]);

  const key = addressKey(address);

  useEffect(() => {
    const requestId = ++sequence.current;
    const current = addressFromKey(key);
    if (!enabled || !isAddressComplete(current)) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const validation = validateStructuredAddress(current);
      if (!validation.ok) {
        setState({ status: "invalid", key, field: validation.field, message: ADDRESS_FIELD_MESSAGES[validation.field] });
        return;
      }
      setState({ status: "loading", key });
      try {
        const response = await (fetchImpl ?? fetch)("/api/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validation.address),
          signal: controller.signal,
        });
        const next = await toLookupState(key, response);
        if (requestId !== sequence.current || controller.signal.aborted) return;
        setState(next);
        if (next.status === "found") onFoundRef.current?.(next.key, next.location);
      } catch {
        if (requestId !== sequence.current || controller.signal.aborted) return;
        setState({ status: "unavailable", key, message: GEOCODE_MESSAGES.UNAVAILABLE, retryAfterSeconds: null });
      }
    }, debounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, enabled, retryToken, debounceMs, fetchImpl]);

  const retry = useCallback(() => setRetryToken((token) => token + 1), []);

  // Only a state for the address currently entered is ever exposed: while a
  // new address waits for its debounce, older results (and their messages)
  // are hidden, and nothing is shown while lookups are disabled.
  const visible = !enabled || (state.status !== "idle" && state.key !== key) ? IDLE : state;

  return { state: visible, addressKey: key, retry };
}
