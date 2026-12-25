import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export const MAX_GEOCODE_BODY_BYTES = 1024;

export type BodyReadResult =
  | { ok: true; value: unknown }
  | { ok: false; reason: "unsupported_media_type" | "too_large" | "invalid_json" };

/**
 * Reads a JSON body of at most `maxBytes`. The limit is enforced on the bytes
 * actually received, not only on a declared Content-Length, so a chunked or
 * mislabelled request cannot exceed it.
 */
export async function readLimitedJsonBody(
  request: Request,
  maxBytes: number = MAX_GEOCODE_BODY_BYTES
): Promise<BodyReadResult> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;.*)?$/i.test(contentType.trim())) {
    return { ok: false, reason: "unsupported_media_type" };
  }

  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isInteger(length) || length < 0) return { ok: false, reason: "invalid_json" };
    if (length > maxBytes) return { ok: false, reason: "too_large" };
  }

  if (!request.body) return { ok: false, reason: "invalid_json" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false, reason: "too_large" };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

/**
 * Defense in depth, not authentication: the request must come from a page of
 * the same origin. Browsers send Origin on every POST fetch and
 * Sec-Fetch-Site on current versions; scripts can forge both.
 */
export function isSameOriginRequest(request: Request, onVercel: boolean = isVercelRuntime()): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite !== null && fetchSite !== "same-origin") return false;

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (onVercel && parsed.protocol !== "https:") return false;
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  return parsed.host.toLowerCase() === host.toLowerCase();
}

export function isVercelRuntime(): boolean {
  return process.env.VERCEL === "1";
}

/** Fixed identity outside Vercel: local requests share one bucket. */
export const LOCAL_CLIENT_ADDRESS = "local-development";

/**
 * Client address for rate limiting.
 *
 * On Vercel, `x-real-ip` is set by the Vercel edge from the connecting client
 * and cannot be supplied by the caller; `x-forwarded-for` is not used.
 * Outside Vercel no forwarding header is trusted at all.
 * IPv6 addresses are reduced to their /64 prefix (one customer network);
 * IPv4-mapped IPv6 addresses are treated as IPv4.
 * Returns null when the trusted header is missing or malformed.
 */
export function resolveClientAddress(request: Request, onVercel: boolean = isVercelRuntime()): string | null {
  if (!onVercel) return LOCAL_CLIENT_ADDRESS;
  const raw = request.headers.get("x-real-ip")?.trim() ?? "";
  return normalizeClientAddress(raw);
}

export function normalizeClientAddress(raw: string): string | null {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(raw);
  const candidate = mapped ? mapped[1] : raw;
  const family = isIP(candidate);
  if (family === 4) return `v4:${candidate}`;
  if (family === 6) {
    const groups = expandIpv6(candidate);
    if (!groups) return null;
    return `v6:${groups.slice(0, 4).join(":")}::/64`;
  }
  return null;
}

function expandIpv6(address: string): string[] | null {
  let withoutZone = address.split("%")[0].toLowerCase();
  // Embedded IPv4 tail (e.g. NAT64 64:ff9b::192.0.2.1) → two hex groups.
  const dotted = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(withoutZone);
  if (dotted) {
    const octets = dotted.slice(2, 6).map(Number);
    if (octets.some((octet) => octet > 255)) return null;
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    withoutZone = `${dotted[1]}${high}:${low}`;
  }
  const halves = withoutZone.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (tail.some((part) => part.includes("."))) return null;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 && head.length !== 8) return null;
  if (missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => group.padStart(4, "0"));
}

export const MIN_CLIENT_HASH_SECRET_LENGTH = 32;

/**
 * HMAC-SHA-256 of the client address under a server secret. The result is
 * pseudonymous personal data: it is stored only for the rate-limit windows.
 */
export function hashClientAddress(clientAddress: string, secret: string): Buffer {
  if (secret.length < MIN_CLIENT_HASH_SECRET_LENGTH) {
    throw new Error("client hash secret too short");
  }
  return createHmac("sha256", secret).update(clientAddress, "utf8").digest();
}
