import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LOCAL_CLIENT_ADDRESS,
  MAX_GEOCODE_BODY_BYTES,
  hashClientAddress,
  isSameOriginRequest,
  normalizeClientAddress,
  readLimitedJsonBody,
  resolveClientAddress,
} from "./serverGuards";

const URL_ = "https://pvshadow.example/api/geocode";

function jsonRequest(body: BodyInit, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
    // Required by undici for stream bodies.
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as RequestInit);
}

function chunkedStream(chunks: Uint8Array[], onPull?: () => void): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      onPull?.();
      if (index < chunks.length) controller.enqueue(chunks[index++]);
      else controller.close();
    },
  });
}

describe("readLimitedJsonBody", () => {
  it("parses a small JSON body", async () => {
    await expect(readLimitedJsonBody(jsonRequest('{"a":"b"}'))).resolves.toEqual({ ok: true, value: { a: "b" } });
  });

  it("accepts a body of exactly the limit", async () => {
    const value = "x".repeat(MAX_GEOCODE_BODY_BYTES - 2);
    const result = await readLimitedJsonBody(jsonRequest(JSON.stringify(value)));
    expect(result).toEqual({ ok: true, value });
  });

  it("rejects a declared Content-Length above 1 KB before reading", async () => {
    const request = jsonRequest("{}", { "content-length": String(MAX_GEOCODE_BODY_BYTES + 1) });
    await expect(readLimitedJsonBody(request)).resolves.toEqual({ ok: false, reason: "too_large" });
  });

  it("stops reading a chunked body without Content-Length once it passes 1 KB", async () => {
    let pulls = 0;
    const chunk = new Uint8Array(400).fill(0x20);
    const chunks = Array.from({ length: 100 }, () => chunk);
    const request = jsonRequest(chunkedStream(chunks, () => pulls++));
    expect(request.headers.get("content-length")).toBeNull();
    await expect(readLimitedJsonBody(request)).resolves.toEqual({ ok: false, reason: "too_large" });
    // 3 chunks (1200 bytes) pass the limit; the rest of the 40 KB is never pulled.
    expect(pulls).toBeLessThan(6);
  });

  it("rejects a body larger than an understated Content-Length claims", async () => {
    const big = JSON.stringify("x".repeat(5000));
    const request = jsonRequest(chunkedStream([new TextEncoder().encode(big)]), { "content-length": "10" });
    await expect(readLimitedJsonBody(request)).resolves.toEqual({ ok: false, reason: "too_large" });
  });

  it.each(["text/plain", "application/x-www-form-urlencoded", "", "application/jsonp"])(
    "rejects content type %j",
    async (type) => {
      const request = new Request(URL_, { method: "POST", headers: type ? { "content-type": type } : {}, body: "{}" });
      if (!type) request.headers.delete("content-type");
      await expect(readLimitedJsonBody(request)).resolves.toEqual({ ok: false, reason: "unsupported_media_type" });
    }
  );

  it("accepts a charset parameter", async () => {
    const request = jsonRequest("{}", { "content-type": "application/json; charset=utf-8" });
    await expect(readLimitedJsonBody(request)).resolves.toEqual({ ok: true, value: {} });
  });

  it("rejects malformed JSON, invalid UTF-8 and a missing body", async () => {
    await expect(readLimitedJsonBody(jsonRequest("{"))).resolves.toEqual({ ok: false, reason: "invalid_json" });
    await expect(readLimitedJsonBody(jsonRequest(new Uint8Array([0x22, 0xff, 0x22])))).resolves.toEqual({
      ok: false,
      reason: "invalid_json",
    });
    const empty = new Request(URL_, { method: "POST", headers: { "content-type": "application/json" } });
    await expect(readLimitedJsonBody(empty)).resolves.toEqual({ ok: false, reason: "invalid_json" });
  });
});

describe("isSameOriginRequest", () => {
  const make = (headers: Record<string, string>) => new Request(URL_, { method: "POST", headers });

  it("accepts a same-origin browser request", () => {
    const request = make({ host: "pvshadow.example", origin: "https://pvshadow.example", "sec-fetch-site": "same-origin" });
    expect(isSameOriginRequest(request, true)).toBe(true);
  });

  it("rejects cross-site and same-site Sec-Fetch-Site values", () => {
    for (const site of ["cross-site", "same-site", "none"]) {
      const request = make({ host: "pvshadow.example", origin: "https://pvshadow.example", "sec-fetch-site": site });
      expect(isSameOriginRequest(request, true)).toBe(false);
    }
  });

  it("rejects a foreign or missing Origin", () => {
    expect(isSameOriginRequest(make({ host: "pvshadow.example", origin: "https://evil.example" }), true)).toBe(false);
    expect(isSameOriginRequest(make({ host: "pvshadow.example" }), true)).toBe(false);
    expect(isSameOriginRequest(make({ host: "pvshadow.example", origin: "null" }), true)).toBe(false);
  });

  it("requires https on Vercel and allows http locally", () => {
    const request = make({ host: "localhost:3003", origin: "http://localhost:3003" });
    expect(isSameOriginRequest(request, true)).toBe(false);
    expect(isSameOriginRequest(request, false)).toBe(true);
  });
});

describe("client address", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses x-real-ip only on Vercel and never x-forwarded-for", () => {
    const request = new Request(URL_, {
      headers: { "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1, 203.0.113.7" },
    });
    expect(resolveClientAddress(request, true)).toBe("v4:203.0.113.7");
    expect(resolveClientAddress(request, false)).toBe(LOCAL_CLIENT_ADDRESS);

    const spoofOnly = new Request(URL_, { headers: { "x-forwarded-for": "198.51.100.1" } });
    expect(resolveClientAddress(spoofOnly, true)).toBeNull();
    expect(resolveClientAddress(spoofOnly, false)).toBe(LOCAL_CLIENT_ADDRESS);
  });

  it("follows VERCEL=1 for the default", () => {
    const request = new Request(URL_, { headers: { "x-real-ip": "203.0.113.7" } });
    vi.stubEnv("VERCEL", "1");
    expect(resolveClientAddress(request)).toBe("v4:203.0.113.7");
    vi.stubEnv("VERCEL", "");
    expect(resolveClientAddress(request)).toBe(LOCAL_CLIENT_ADDRESS);
  });

  it("reduces IPv6 to its /64 network", () => {
    expect(normalizeClientAddress("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("v6:2001:0db8:0001:0002::/64");
    expect(normalizeClientAddress("2001:db8:1:2::1")).toBe("v6:2001:0db8:0001:0002::/64");
    expect(normalizeClientAddress("2001:DB8:1:2::FFFF")).toBe("v6:2001:0db8:0001:0002::/64");
    expect(normalizeClientAddress("::1")).toBe("v6:0000:0000:0000:0000::/64");
  });

  it("treats IPv4-mapped addresses as IPv4 and converts embedded IPv4 tails", () => {
    expect(normalizeClientAddress("::ffff:203.0.113.7")).toBe("v4:203.0.113.7");
    expect(normalizeClientAddress("64:ff9b::192.0.2.1")).toBe("v6:0064:ff9b:0000:0000::/64");
  });

  it("rejects malformed values", () => {
    for (const raw of ["", "unknown", "203.0.113.7, 198.51.100.1", "300.1.1.1", "2001:db8:::1", "1.2.3"]) {
      expect(normalizeClientAddress(raw)).toBeNull();
    }
  });

  it("hashes with HMAC-SHA-256 and refuses short secrets", () => {
    const secret = "s".repeat(32);
    const hash = hashClientAddress("v4:203.0.113.7", secret);
    expect(hash).toHaveLength(32);
    expect(hash.equals(createHmac("sha256", secret).update("v4:203.0.113.7").digest())).toBe(true);
    expect(hash.equals(hashClientAddress("v4:203.0.113.7", "t".repeat(32)))).toBe(false);
    expect(() => hashClientAddress("v4:203.0.113.7", "short")).toThrow();
  });
});
