// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GEOCODE_MESSAGES } from "@/lib/geocode/messages";
import type { StructuredAddress } from "@/lib/geocode/addressInput";

import { GEOCODE_DEBOUNCE_MS, useAddressGeocoding, type GeocodeLookupState } from "./useAddressGeocoding";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ADDRESS: StructuredAddress = { street: "Musterstraße", houseNumber: "12a", postalCode: "80331", city: "München" };

type Deferred = { resolve: (response: Response) => void; reject: (error: unknown) => void; init: RequestInit };

let root: Root;
let container: HTMLDivElement;
let latest: { state: GeocodeLookupState; retry: () => void; addressKey: string };
const pending: Deferred[] = [];
const fetchImpl = vi.fn(
  (_url: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      pending.push({ resolve, reject, init: init ?? {} });
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })
) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const onFound = vi.fn();

type HookResult = ReturnType<typeof useAddressGeocoding>;
const capture = (result: HookResult) => {
  latest = result;
};

function Harness({
  address,
  enabled = true,
  onRender,
}: {
  address: StructuredAddress;
  enabled?: boolean;
  onRender: (result: HookResult) => void;
}) {
  onRender(useAddressGeocoding(address, { enabled, fetchImpl, onFound }));
  return null;
}

function render(address: StructuredAddress, enabled = true) {
  act(() => root.render(<Harness address={address} enabled={enabled} onRender={capture} />));
}

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const found = (lat: number, lng: number) =>
  reply(200, { status: "OK", results: [{ geometry: { location: { lat, lng } } }] });

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function settle(index: number, response: Response | Error) {
  await act(async () => {
    if (response instanceof Error) pending[index].reject(response);
    else pending[index].resolve(response);
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  pending.length = 0;
  fetchImpl.mockClear();
  onFound.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("useAddressGeocoding", () => {
  it("waits 700 ms after the last change and sends one structured request", async () => {
    expect(GEOCODE_DEBOUNCE_MS).toBe(700);
    render({ ...ADDRESS, houseNumber: "1" });
    await advance(300);
    render({ ...ADDRESS, houseNumber: "12" });
    await advance(300);
    render(ADDRESS);
    await advance(699);
    expect(fetchImpl).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/geocode");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual(ADDRESS);
    expect(latest.state.status).toBe("loading");

    await settle(0, found(48.1, 11.5));
    expect(latest.state).toEqual({ status: "found", key: latest.addressKey, location: { lat: 48.1, lng: 11.5 } });
    expect(onFound).toHaveBeenCalledTimes(1);
    expect(onFound).toHaveBeenCalledWith(latest.addressKey, { lat: 48.1, lng: 11.5 });
  });

  it("cancels the outdated request and never applies its late answer", async () => {
    render(ADDRESS);
    await advance(700);
    const first = pending[0];
    render({ ...ADDRESS, houseNumber: "14" });
    expect(first.init.signal?.aborted).toBe(true);
    // The previous answer is hidden at once while the new address waits.
    expect(latest.state.status).toBe("idle");

    await advance(700);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await settle(1, found(48.2, 11.6));
    // A late answer for the old address cannot overwrite the newer one.
    await act(async () => {
      first.resolve(found(1, 1));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(latest.state).toMatchObject({ status: "found", location: { lat: 48.2, lng: 11.6 } });
    expect(onFound).toHaveBeenCalledTimes(1);
    expect(onFound.mock.calls[0][1]).toEqual({ lat: 48.2, lng: 11.6 });
  });

  it("ignores an answer that arrives after lookups were disabled (marker dragged)", async () => {
    render(ADDRESS);
    await advance(700);
    render(ADDRESS, false);
    expect(pending[0].init.signal?.aborted).toBe(true);
    await act(async () => {
      pending[0].resolve(found(1, 1));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(latest.state.status).toBe("idle");
    expect(onFound).not.toHaveBeenCalled();
    await advance(5000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not send incomplete or invalid addresses", async () => {
    render({ ...ADDRESS, city: "" });
    await advance(2000);
    expect(latest.state.status).toBe("idle");
    render({ ...ADDRESS, postalCode: "8033" });
    await advance(700);
    expect(latest.state).toMatchObject({
      status: "invalid",
      field: "postalCode",
      message: "Bitte geben Sie eine gültige fünfstellige Postleitzahl ein.",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps rate limiting, unavailability, network errors and not-found answers", async () => {
    render(ADDRESS);
    await advance(700);
    await settle(0, reply(429, { status: "RATE_LIMITED", retryAfterSeconds: 42 }, { "Retry-After": "42" }));
    expect(latest.state).toMatchObject({ status: "rate_limited", message: GEOCODE_MESSAGES.RATE_LIMITED, retryAfterSeconds: 42 });

    act(() => latest.retry());
    await advance(700);
    await settle(1, reply(503, { status: "UNAVAILABLE" }, { "Retry-After": "3600" }));
    expect(latest.state).toMatchObject({ status: "unavailable", message: GEOCODE_MESSAGES.UNAVAILABLE, retryAfterSeconds: 3600 });

    act(() => latest.retry());
    await advance(700);
    await settle(2, new TypeError("Failed to fetch"));
    expect(latest.state).toMatchObject({ status: "unavailable", message: GEOCODE_MESSAGES.UNAVAILABLE });

    act(() => latest.retry());
    await advance(700);
    await settle(3, reply(404, { status: "NOT_FOUND" }));
    expect(latest.state).toMatchObject({ status: "not_found", message: GEOCODE_MESSAGES.NOT_FOUND });

    act(() => latest.retry());
    await advance(700);
    await settle(4, reply(403, { status: "FORBIDDEN" }));
    expect(latest.state).toMatchObject({ status: "unavailable", message: GEOCODE_MESSAGES.FORBIDDEN });

    act(() => latest.retry());
    await advance(700);
    await settle(5, new Response("<html>gateway</html>", { status: 502 }));
    expect(latest.state).toMatchObject({ status: "unavailable", message: GEOCODE_MESSAGES.UNAVAILABLE });
    expect(fetchImpl).toHaveBeenCalledTimes(6);
    expect(onFound).not.toHaveBeenCalled();
  });

  it("maps imprecise results and postal code mismatches", async () => {
    render(ADDRESS);
    await advance(700);
    await settle(0, reply(422, { status: "POSTAL_CODE_MISMATCH" }));
    expect(latest.state).toMatchObject({ status: "not_precise", message: GEOCODE_MESSAGES.POSTAL_CODE_MISMATCH });
    act(() => latest.retry());
    await advance(700);
    await settle(1, reply(422, { status: "NOT_PRECISE" }));
    expect(latest.state).toMatchObject({ status: "not_precise", message: GEOCODE_MESSAGES.NOT_PRECISE });
    expect(onFound).not.toHaveBeenCalled();
  });

  it("shows the server's field message for an address the server rejects", async () => {
    render(ADDRESS);
    await advance(700);
    await settle(0, reply(400, { status: "INVALID_ADDRESS", field: "houseNumber", message: "ignored" }));
    expect(latest.state).toMatchObject({ status: "invalid", field: "houseNumber" });
    expect((latest.state as { message: string }).message).not.toBe("ignored");
  });
});
