import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  decodeJsonPayload,
  encodeJsonPayload,
  parseCanonicalJson,
  sha256Hex,
  sortedJson,
  SpeicherwertPayloadError,
} from "../src/payloadCodec";

const CAPS = { maxUncompressed: 1 << 20, maxGzip: 1 << 20 };

describe("payload codec", () => {
  it("round-trips every Float64 bit including -0", () => {
    const value = { a: -0, b: [0, -0, 1e-300, 0.1 + 0.2, -1.7976931348623157e308], c: "x", d: null, e: true };
    const back = parseCanonicalJson(canonicalJson(value)) as typeof value;
    expect(Object.is(back.a, -0)).toBe(true);
    expect(Object.is(back.b[1], -0)).toBe(true);
    expect(Object.is(back.b[0], 0)).toBe(true);
    back.b.forEach((v, i) => expect(Object.is(v, value.b[i])).toBe(true));
    expect(back.c).toBe("x");
  });

  it("refuses non-finite numbers and the reserved tag", () => {
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(SpeicherwertPayloadError);
    expect(() => canonicalJson({ a: Infinity })).toThrow(SpeicherwertPayloadError);
    expect(() => canonicalJson({ $f64: "-0" })).toThrow(SpeicherwertPayloadError);
    expect(() => parseCanonicalJson('{"$f64":"0"}')).toThrow(SpeicherwertPayloadError);
  });

  it("content checksum is the SHA-256 of the canonical text and survives gzip", () => {
    const value = { z: 1, a: [-0, 2] };
    const encoded = encodeJsonPayload(value, CAPS);
    expect(encoded.contentSha256).toBe(sha256Hex(canonicalJson(value)));
    const decoded = decodeJsonPayload(encoded.base64, { ...encoded, maxUncompressed: CAPS.maxUncompressed });
    expect(canonicalJson(decoded)).toBe(canonicalJson(value));
  });

  it("detects tampering of gzip bytes, content checksum and size", () => {
    const encoded = encodeJsonPayload({ a: 1 }, CAPS);
    const expected = { ...encoded, maxUncompressed: CAPS.maxUncompressed };
    expect(() => decodeJsonPayload(encoded.base64, { ...expected, sha256: "0".repeat(64) })).toThrow(/Gzip checksum/);
    expect(() => decodeJsonPayload(encoded.base64, { ...expected, contentSha256: "0".repeat(64) })).toThrow(/Content checksum/);
    expect(() => decodeJsonPayload(encoded.base64, { ...expected, uncompressedBytes: 1 })).toThrow(/size/);
    expect(() => encodeJsonPayload({ a: "x".repeat(100) }, { maxUncompressed: 10, maxGzip: 100 })).toThrow(/exceeds/);
  });

  it("sortedJson ignores key order (jsonb reorders keys)", () => {
    expect(sortedJson({ b: 1, a: { d: 2, c: 3 } })).toBe(sortedJson({ a: { c: 3, d: 2 }, b: 1 }));
    expect(sortedJson({ a: 1 })).not.toBe(sortedJson({ a: 2 }));
  });
});
