import "server-only";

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
