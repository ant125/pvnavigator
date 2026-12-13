/**
 * Gzip JSON payloads for the Speicherwert tables.
 *
 * - Serialization keeps object insertion order (the writers build objects in
 *   a fixed order) and every Float64 bit: finite numbers use the shortest
 *   round-trip text of JSON.stringify; -0 is written as {"$f64":"-0"}.
 *   NaN/±Infinity and objects that already contain a "$f64" key are refused.
 * - `contentSha256` is the SHA-256 of the UTF-8 JSON text (identity used for
 *   idempotent writes; independent of the zlib build).
 * - `sha256` is the SHA-256 of the gzip bytes (recomputed by the database).
 */
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export class SpeicherwertPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpeicherwertPayloadError";
  }
}

const NEG_ZERO_TAG = "$f64";

function serialize(value: unknown, path: string): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "number":
      if (!Number.isFinite(value)) {
        throw new SpeicherwertPayloadError(`Non-finite number at ${path}`);
      }
      return Object.is(value, -0) ? `{"${NEG_ZERO_TAG}":"-0"}` : JSON.stringify(value);
    case "string":
    case "boolean":
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) {
        return `[${value.map((v, i) => serialize(v, `${path}[${i}]`)).join(",")}]`;
      }
      const record = value as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(record, NEG_ZERO_TAG)) {
        throw new SpeicherwertPayloadError(`Reserved key ${NEG_ZERO_TAG} at ${path}`);
      }
      const parts: string[] = [];
      for (const key of Object.keys(record)) {
        const v = record[key];
        if (v === undefined) continue;
        parts.push(`${JSON.stringify(key)}:${serialize(v, `${path}.${key}`)}`);
      }
      return `{${parts.join(",")}}`;
    }
    default:
      throw new SpeicherwertPayloadError(`Unsupported ${typeof value} at ${path}`);
  }
}

/** Canonical JSON text (see module comment). */
export function canonicalJson(value: unknown): string {
  return serialize(value, "$");
}

export function parseCanonicalJson(text: string): unknown {
  return JSON.parse(text, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const record = v as Record<string, unknown>;
      const keys = Object.keys(record);
      if (keys.length === 1 && keys[0] === NEG_ZERO_TAG && record[NEG_ZERO_TAG] === "-0") {
        return -0;
      }
      if (keys.includes(NEG_ZERO_TAG)) {
        throw new SpeicherwertPayloadError(`Malformed ${NEG_ZERO_TAG} tag`);
      }
    }
    return v;
  });
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export type EncodedPayload = {
  base64: string;
  sha256: string;
  contentSha256: string;
  uncompressedBytes: number;
  compressedBytes: number;
};

export function encodeJsonPayload(value: unknown, caps: { maxUncompressed: number; maxGzip: number }): EncodedPayload {
  const text = canonicalJson(value);
  const plain = Buffer.from(text, "utf8");
  if (plain.length > caps.maxUncompressed) {
    throw new SpeicherwertPayloadError(`Payload ${plain.length} B exceeds ${caps.maxUncompressed} B`);
  }
  const gz = gzipSync(plain, { level: 9 });
  if (gz.length > caps.maxGzip) {
    throw new SpeicherwertPayloadError(`Gzip payload ${gz.length} B exceeds ${caps.maxGzip} B`);
  }
  return {
    base64: gz.toString("base64"),
    sha256: sha256Hex(gz),
    contentSha256: sha256Hex(plain),
    uncompressedBytes: plain.length,
    compressedBytes: gz.length,
  };
}

export function decodeJsonPayload(
  base64: string,
  expected: { sha256: string; contentSha256: string; uncompressedBytes: number; maxUncompressed: number },
): unknown {
  const gz = Buffer.from(base64, "base64");
  if (gz.length < 2 || gz[0] !== 0x1f || gz[1] !== 0x8b) {
    throw new SpeicherwertPayloadError("Payload is not gzip");
  }
  if (sha256Hex(gz) !== expected.sha256) {
    throw new SpeicherwertPayloadError("Gzip checksum mismatch");
  }
  let plain: Buffer;
  try {
    plain = gunzipSync(gz, { maxOutputLength: expected.maxUncompressed });
  } catch {
    throw new SpeicherwertPayloadError("Gunzip failed or exceeded the size cap");
  }
  if (plain.length !== expected.uncompressedBytes) {
    throw new SpeicherwertPayloadError("Uncompressed size mismatch");
  }
  if (sha256Hex(plain) !== expected.contentSha256) {
    throw new SpeicherwertPayloadError("Content checksum mismatch");
  }
  return parseCanonicalJson(plain.toString("utf8"));
}

/** Caps mirrored from supabase/migrations/20261213120000_speicherwert_jobs.sql. */
export const PAYLOAD_CAPS = {
  header: { maxUncompressed: 1_048_576, maxGzip: 262_144 },
  year: { maxUncompressed: 4_194_304, maxGzip: 1_000_000 },
  pricing: { maxUncompressed: 4_194_304, maxGzip: 1_000_000 },
} as const;

/**
 * Key-order-independent JSON text for equality checks against values that
 * went through Postgres jsonb (which reorders object keys).
 */
export function sortedJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(sortedJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${sortedJson(record[k])}`)
      .join(",")}}`;
  }
  return canonicalJson(value);
}
