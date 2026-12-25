import { describe, expect, it } from "vitest";

import { MAX_GEOCODE_BODY_BYTES, isSameOriginRequest, readLimitedJsonBody } from "./serverGuards";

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
