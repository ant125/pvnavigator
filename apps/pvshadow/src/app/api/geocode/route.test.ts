import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const botCheck = vi.hoisted(() => ({ verdict: vi.fn<() => Promise<"human" | "bot" | "error">>() }));
const admission = vi.hoisted(() => ({ admit: vi.fn() }));

vi.mock("@/lib/geocode/botCheck", () => ({ verifyHumanRequest: botCheck.verdict }));
vi.mock("@/lib/geocode/admission", () => ({ admitGeocodeRequest: admission.admit }));

import { POST } from "./route";
import { GEOCODE_MESSAGES } from "@/lib/geocode/messages";

// Fake values only; the tests assert that none of them reach logs or answers.
const FAKE_SERVER_KEY = "FAKE-google-server-key-for-tests-0001";
const FAKE_SECRET = "FAKE-client-hash-secret-0123456789abcdef";
const CLIENT_IP = "203.0.113.77";
const ADDRESS = { street: "Musterstraße", houseNumber: "12a", postalCode: "80331", city: "München" };

const googleFetch = vi.fn<typeof fetch>();
let logs: string[] = [];

function googleAnswer(body: unknown, init: ResponseInit = { status: 200 }) {
  return new Response(JSON.stringify(body), { ...init, headers: { "content-type": "application/json" } });
}

function okGoogle(lat = 48.137, lng = 11.575) {
  return googleAnswer({
    status: "OK",
    results: [
      {
        formatted_address: "Musterstraße 12a, 80331 München, Deutschland",
        address_components: [
          { long_name: "12a", short_name: "12a", types: ["street_number"] },
          { long_name: "Musterstraße", short_name: "Musterstraße", types: ["route"] },
          { long_name: "München", short_name: "München", types: ["locality", "political"] },
          { long_name: "80331", short_name: "80331", types: ["postal_code"] },
          { long_name: "Deutschland", short_name: "DE", types: ["country", "political"] },
        ],
        geometry: { location: { lat, lng }, location_type: "ROOFTOP" },
        types: ["street_address"],
      },
    ],
  });
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://pvshadow.example/api/geocode", {
    method: "POST",
    headers: {
      host: "pvshadow.example",
      origin: "https://pvshadow.example",
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
      "x-real-ip": CLIENT_IP,
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function json(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("GOOGLE_SERVER_GEOCODE_KEY", FAKE_SERVER_KEY);
  vi.stubEnv("PVSHADOW_CLIENT_HASH_SECRET", FAKE_SECRET);
  vi.stubGlobal("fetch", googleFetch);
  googleFetch.mockReset();
  googleFetch.mockImplementation(async () => okGoogle());
  botCheck.verdict.mockReset();
  botCheck.verdict.mockResolvedValue("human");
  admission.admit.mockReset();
  admission.admit.mockResolvedValue({ outcome: "admitted" });
  logs = [];
  const capture = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
  vi.spyOn(console, "warn").mockImplementation(capture);
  vi.spyOn(console, "error").mockImplementation(capture);
  vi.spyOn(console, "log").mockImplementation(capture);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function expectNoLeaks(extra: string[] = []) {
  const text = logs.join("\n");
  for (const secret of [FAKE_SERVER_KEY, FAKE_SECRET, CLIENT_IP, "Musterstraße", "80331", "München", ...extra]) {
    expect(text).not.toContain(secret);
  }
}

describe("POST /api/geocode", () => {
  it("geocodes a valid structured address in the legacy-compatible shape", async () => {
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await json(response)).toEqual({
      status: "OK",
      results: [{ geometry: { location: { lat: 48.137, lng: 11.575 } } }],
    });
    expect(googleFetch).toHaveBeenCalledTimes(1);
    const [url, init] = googleFetch.mock.calls[0];
    const sent = new URL(String(url));
    expect(sent.searchParams.get("address")).toBe("Musterstraße 12a, 80331 München, Deutschland");
    // The 5 s timeout is passed as an abort signal.
    expect((init as RequestInit | undefined)?.signal).toBeInstanceOf(AbortSignal);
    expect(admission.admit).toHaveBeenCalledTimes(1);
    expect(Buffer.isBuffer(admission.admit.mock.calls[0][0])).toBe(true);
    expect(admission.admit.mock.calls[0][0]).toHaveLength(32);
    expectNoLeaks();
  });

  it("still accepts the previous single-string body in its exact format", async () => {
    const response = await POST(post({ address: "Musterstraße 12a, 80331 München, Deutschland" }));
    expect(response.status).toBe(200);
    const free = await POST(post({ address: "Eiffelturm Paris" }));
    expect(free.status).toBe(400);
    expect(googleFetch).toHaveBeenCalledTimes(1);
  });

  it("aborts the Google request after 5 seconds", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    googleFetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        })
    );
    const pending = POST(post(ADDRESS));
    await vi.waitFor(() => expect(googleFetch).toHaveBeenCalledTimes(1));
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(googleFetch.mock.calls[0][1]?.signal).toBe(controller.signal);
    controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const response = await pending;
    expect(response.status).toBe(503);
    expect((await json(response)).message).toBe(GEOCODE_MESSAGES.UNAVAILABLE);
    expect(logs.join("\n")).toContain('"googleStatus":"TIMEOUT"');
  });

  describe("rejects before any admission or Google request", () => {
    afterEach(() => {
      expect(googleFetch).not.toHaveBeenCalled();
      expect(admission.admit).not.toHaveBeenCalled();
    });

    it("invalid address fields with a field-specific German message", async () => {
      const response = await POST(post({ ...ADDRESS, postalCode: "8033" }));
      expect(response.status).toBe(400);
      expect(await json(response)).toEqual({
        status: "INVALID_ADDRESS",
        field: "postalCode",
        message: "Bitte geben Sie eine gültige fünfstellige Postleitzahl ein.",
      });
    });

    it.each([
      ["extra key", { ...ADDRESS, components: "country:FR" }],
      ["missing key", { street: "Musterstraße", houseNumber: "1", postalCode: "80331" }],
      ["non-string value", { ...ADDRESS, houseNumber: 12 }],
      ["array", [ADDRESS]],
      ["null", null],
    ])("wrong body shape: %s", async (_name, body) => {
      const response = await POST(post(body));
      expect(response.status).toBe(400);
      expect((await json(response)).status).toBe("INVALID_REQUEST");
    });

    it("oversized body (declared and streamed)", async () => {
      const huge = { ...ADDRESS, street: "x".repeat(2000) };
      const response = await POST(post(huge));
      expect(response.status).toBe(413);
      expect(botCheck.verdict).not.toHaveBeenCalled();
    });

    it("wrong content type and malformed JSON", async () => {
      expect((await POST(post(JSON.stringify(ADDRESS), { "content-type": "text/plain" }))).status).toBe(415);
      expect((await POST(post("{not json"))).status).toBe(400);
    });

    it("cross-origin requests", async () => {
      const response = await POST(post(ADDRESS, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }));
      expect(response.status).toBe(403);
      expect(botCheck.verdict).not.toHaveBeenCalled();
    });

    it("requests BotID classifies as a bot (missing or invalid challenge)", async () => {
      botCheck.verdict.mockResolvedValue("bot");
      const response = await POST(post(ADDRESS));
      expect(response.status).toBe(403);
      expect((await json(response)).message).toBe(GEOCODE_MESSAGES.FORBIDDEN);
    });

    it("a failing bot check (fail closed)", async () => {
      botCheck.verdict.mockResolvedValue("error");
      expect((await POST(post(ADDRESS))).status).toBe(503);
    });

    it("a missing trusted client IP on Vercel, even with x-forwarded-for", async () => {
      const request = post(ADDRESS, { "x-forwarded-for": "198.51.100.1" });
      request.headers.delete("x-real-ip");
      expect((await POST(request)).status).toBe(503);
    });

    it("a missing or short client-hash secret", async () => {
      vi.stubEnv("PVSHADOW_CLIENT_HASH_SECRET", "short");
      expect((await POST(post(ADDRESS))).status).toBe(503);
      expect(logs.join("\n")).not.toContain("short\"");
    });
  });

  it("answers 429 with Retry-After when the client limit is reached", async () => {
    admission.admit.mockResolvedValue({ outcome: "client_limited", retryAfterSeconds: 42 });
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(await json(response)).toEqual({
      status: "RATE_LIMITED",
      message: GEOCODE_MESSAGES.RATE_LIMITED,
      retryAfterSeconds: 42,
    });
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("answers 503 with Retry-After when the global budget is exhausted", async () => {
    admission.admit.mockResolvedValue({ outcome: "budget_exhausted", retryAfterSeconds: 3600 });
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect((await json(response)).status).toBe("UNAVAILABLE");
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("fails closed when the limiter database is unavailable", async () => {
    admission.admit.mockResolvedValue({ outcome: "unavailable" });
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(503);
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it("uses the same client hash for the same IP and a different one for another IP", async () => {
    await POST(post(ADDRESS));
    await POST(post(ADDRESS));
    await POST(post(ADDRESS, { "x-real-ip": "203.0.113.78" }));
    const [a, b, c] = admission.admit.mock.calls.map((call) => (call[0] as Buffer).toString("hex"));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("maps ZERO_RESULTS to 404 and never forwards Google error text", async () => {
    googleFetch.mockResolvedValue(googleAnswer({ status: "ZERO_RESULTS", results: [] }));
    const notFound = await POST(post(ADDRESS));
    expect(notFound.status).toBe(404);
    expect((await json(notFound)).message).toBe(GEOCODE_MESSAGES.NOT_FOUND);

    const googleText = "The provided API key is invalid. FAKE-detail-xyz";
    googleFetch.mockResolvedValue(googleAnswer({ status: "REQUEST_DENIED", error_message: googleText }));
    const denied = await POST(post(ADDRESS));
    expect(denied.status).toBe(503);
    const body = JSON.stringify(await json(denied));
    expect(body).not.toContain("FAKE-detail-xyz");
    expect(body).not.toContain("REQUEST_DENIED");
    expect(logs.join("\n")).toContain('"googleStatus":"REQUEST_DENIED"');
    expectNoLeaks(["FAKE-detail-xyz", "API key"]);
  });

  it("maps HTTP errors, network errors and invalid coordinates to 503", async () => {
    googleFetch.mockResolvedValueOnce(new Response("oops", { status: 500 }));
    expect((await POST(post(ADDRESS))).status).toBe(503);
    googleFetch.mockRejectedValueOnce(new TypeError("fetch failed to maps.googleapis.com"));
    expect((await POST(post(ADDRESS))).status).toBe(503);
    googleFetch.mockResolvedValueOnce(okGoogle(123, 11));
    expect((await POST(post(ADDRESS))).status).toBe(503);
    expect(logs.join("\n")).toContain('"googleStatus":"OTHER"');
    expectNoLeaks(["maps.googleapis.com"]);
  });

  it("each admitted request is reserved once; a retry needs a new admission", async () => {
    googleFetch.mockResolvedValueOnce(new Response("oops", { status: 500 }));
    await POST(post(ADDRESS));
    await POST(post(ADDRESS));
    expect(admission.admit).toHaveBeenCalledTimes(2);
    expect(googleFetch).toHaveBeenCalledTimes(2);
  });

  it("uses one local identity outside Vercel and ignores forwarding headers", async () => {
    vi.stubEnv("VERCEL", "");
    await POST(post(ADDRESS, { origin: "http://localhost:3003", host: "localhost:3003", "x-real-ip": "198.51.100.9" }));
    await POST(post(ADDRESS, { origin: "http://localhost:3003", host: "localhost:3003", "x-forwarded-for": "198.51.100.10" }));
    const [a, b] = admission.admit.mock.calls.map((call) => (call[0] as Buffer).toString("hex"));
    expect(a).toBe(b);
  });
});

describe("POST /api/geocode Google request restrictions", () => {
  function preciseResult(postalCode = "80331", country = "DE") {
    return {
      formatted_address: "Musterstraße 12a, 80331 München, Deutschland",
      address_components: [
        { long_name: "12a", short_name: "12a", types: ["street_number"] },
        { long_name: "Musterstraße", short_name: "Musterstraße", types: ["route"] },
        { long_name: "München", short_name: "München", types: ["locality", "political"] },
        { long_name: postalCode, short_name: postalCode, types: ["postal_code"] },
        { long_name: "Deutschland", short_name: country, types: ["country", "political"] },
      ],
      geometry: { location: { lat: 48.137, lng: 11.575 }, location_type: "ROOFTOP" },
      types: ["street_address"],
    };
  }

  it("sends a Germany-only, German-language request", async () => {
    googleFetch.mockResolvedValue(googleAnswer({ status: "OK", results: [preciseResult()] }));
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(200);
    const params = new URL(String(googleFetch.mock.calls[0][0])).searchParams;
    expect(params.get("components")).toBe("country:DE");
    expect(params.get("language")).toBe("de");
    expect(params.get("region")).toBe("de");
  });

  it("rejects a foreign result even if Google returns one", async () => {
    googleFetch.mockResolvedValue(googleAnswer({ status: "OK", results: [preciseResult("80331", "AT")] }));
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(422);
    expect((await json(response)).status).toBe("NOT_PRECISE");
  });

  it("rejects an imprecise (city-level or partial) result", async () => {
    const cityOnly = {
      ...preciseResult(),
      address_components: preciseResult().address_components.filter((c) => !c.types.includes("street_number")),
      geometry: { location: { lat: 48.1, lng: 11.5 }, location_type: "APPROXIMATE" },
      types: ["locality", "political"],
    };
    googleFetch.mockResolvedValue(googleAnswer({ status: "OK", results: [cityOnly] }));
    expect((await POST(post(ADDRESS))).status).toBe(422);
    googleFetch.mockResolvedValue(googleAnswer({ status: "OK", results: [{ ...preciseResult(), partial_match: true }] }));
    expect((await POST(post(ADDRESS))).status).toBe(422);
  });

  it("rejects a result whose postal code differs from the entered one", async () => {
    googleFetch.mockResolvedValue(googleAnswer({ status: "OK", results: [preciseResult("80333")] }));
    const response = await POST(post(ADDRESS));
    expect(response.status).toBe(422);
    expect(await json(response)).toEqual({
      status: "POSTAL_CODE_MISMATCH",
      message: GEOCODE_MESSAGES.POSTAL_CODE_MISMATCH,
    });
    expectNoLeaks(["80333"]);
  });
});
