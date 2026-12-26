export const AUTH_NEXT_SPEICHER_CALCULATE = "speicher-calculate";
export const AUTH_RETURN_SPEICHER = "speicher";
export const AUTH_NEXT_SPEICHER_RESULT_PREFIX = "speicher-result:";
/** Post-login alias for the financial storage benefit app (apps/speicherwert). */
export const AUTH_NEXT_SPEICHERWERT = "speicherwert";
/**
 * Post-login alias for the SPEICHERWERT calculation workspace (`/berechnung`).
 * `speicherwert` stays the public landing page at the app root.
 */
export const AUTH_NEXT_SPEICHERWERT_WORKSPACE = "speicherwert-berechnung";
/** Post-login alias for tariff entry of one calculation: prefix + calculation UUID. */
export const AUTH_NEXT_SPEICHERWERT_CALCULATION_PREFIX = "speicherwert-calculation:";
/**
 * Post-login alias for one saved SPEICHERWERT evaluation:
 * prefix + calculation UUID + ":" + job UUID + ":" + pricing UUID.
 */
export const AUTH_NEXT_SPEICHERWERT_EVALUATION_PREFIX = "speicherwert-evaluation:";
/** Post-logout alias for the financial storage benefit app. */
export const AUTH_RETURN_SPEICHERWERT = "speicherwert";
export const AUTH_SIGN_IN_PATH = "/auth/sign-in";
export const AUTH_SIGN_UP_PATH = "/auth/sign-up";
export const AUTH_SIGN_OUT_PATH = "/auth/sign-out";
export const AUTH_CALLBACK_PATH = "/auth/callback";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPvNavigatorUuid(raw: unknown): raw is string {
  return typeof raw === "string" && UUID_RE.test(raw.trim());
}

const DEFAULT_HUB_ORIGIN = "https://pvnavigator.de";
const DEFAULT_SPEICHER_ORIGIN = "https://speichergrenze.pvnavigator.de";
const LOCAL_HUB_ORIGIN = "http://localhost:3000";
const LOCAL_SPEICHER_ORIGIN = "http://localhost:3001";
const DEFAULT_SPEICHERWERT_ORIGIN = "https://speicherwert.pvnavigator.de";
const LOCAL_SPEICHERWERT_ORIGIN = "http://localhost:3002";

function originFromEnv(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  try {
    return new URL(trimmed).origin;
  } catch {
    return fallback;
  }
}

/** Canonical host since 2026-12-26; `speicher.pvnavigator.de` is the legacy host (permanent redirect). */
function isSpeicherGrenzeHost(hostname: string): boolean {
  const host = hostname.split(":")[0]?.toLowerCase() ?? "";
  return (
    host === "speichergrenze.pvnavigator.de" ||
    host.endsWith(".speichergrenze.pvnavigator.de") ||
    host === "speicher.pvnavigator.de" ||
    host.endsWith(".speicher.pvnavigator.de")
  );
}

function isSpeicherwertHost(hostname: string): boolean {
  const host = hostname.split(":")[0]?.toLowerCase() ?? "";
  return host === "speicherwert.pvnavigator.de" || host.endsWith(".speicherwert.pvnavigator.de");
}

export function getHubOrigin(): string {
  const fallback =
    process.env.NODE_ENV === "production" ? DEFAULT_HUB_ORIGIN : LOCAL_HUB_ORIGIN;
  const fromHub = originFromEnv(process.env.NEXT_PUBLIC_HUB_URL, "");
  if (fromHub) return fromHub;

  const fromSite = originFromEnv(process.env.NEXT_PUBLIC_SITE_URL, fallback);
  try {
    const siteHost = new URL(fromSite).hostname;
    if (isSpeicherGrenzeHost(siteHost) || isSpeicherwertHost(siteHost)) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return fromSite;
}

export function getSpeicherGrenzeOrigin(): string {
  const fallback =
    process.env.NODE_ENV === "production"
      ? DEFAULT_SPEICHER_ORIGIN
      : LOCAL_SPEICHER_ORIGIN;
  return originFromEnv(process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL, fallback);
}

export function getSpeicherwertOrigin(): string {
  const fallback =
    process.env.NODE_ENV === "production"
      ? DEFAULT_SPEICHERWERT_ORIGIN
      : LOCAL_SPEICHERWERT_ORIGIN;
  return originFromEnv(process.env.NEXT_PUBLIC_SPEICHERWERT_URL, fallback);
}

export function getHubLoginUrlForSpeicherwert(): string {
  const url = new URL("/anmelden", getHubOrigin());
  url.searchParams.set("next", AUTH_NEXT_SPEICHERWERT);
  return url.toString();
}

/** Hub login that returns to the SPEICHERWERT calculation workspace (`/berechnung`). */
export function getHubLoginUrlForSpeicherwertWorkspace(): string {
  const url = new URL("/anmelden", getHubOrigin());
  url.searchParams.set("next", AUTH_NEXT_SPEICHERWERT_WORKSPACE);
  return url.toString();
}

/**
 * Tariff entry in SPEICHERWERT for exactly this SPEICHERGRENZE calculation.
 * Carries the id only; ownership and compatibility are checked there.
 */
export function getSpeicherwertCalculationUrl(id: string): string | null {
  const uuid = id.trim();
  if (!isPvNavigatorUuid(uuid)) return null;
  return `${getSpeicherwertOrigin()}/berechnung/${uuid.toLowerCase()}`;
}

/** Query parameters of a saved evaluation on /berechnung/<calculation id>. */
export const SPEICHERWERT_EVALUATION_QUERY = { jobId: "auftrag", pricingId: "bewertung" } as const;

export type SpeicherwertEvaluationRef = { calculationId: string; jobId: string; pricingId: string };

/** The three ids in canonical form, or null unless each one is a UUID. */
export function canonicalSpeicherwertEvaluationRef(ref: SpeicherwertEvaluationRef): SpeicherwertEvaluationRef | null {
  const ids = [ref.calculationId, ref.jobId, ref.pricingId].map((id) => (typeof id === "string" ? id.trim() : ""));
  if (!ids.every(isPvNavigatorUuid)) return null;
  const [calculationId, jobId, pricingId] = ids.map((id) => id.toLowerCase());
  return { calculationId, jobId, pricingId };
}

/**
 * One saved SPEICHERWERT evaluation (source calculation, job, pricing). Opens
 * the stored result without simulation or pricing; SPEICHERWERT checks that
 * the ids belong to the signed-in user and to each other.
 */
export function getSpeicherwertEvaluationUrl(ref: SpeicherwertEvaluationRef): string | null {
  const ids = canonicalSpeicherwertEvaluationRef(ref);
  if (!ids) return null;
  const url = new URL(`/berechnung/${ids.calculationId}`, getSpeicherwertOrigin());
  url.searchParams.set(SPEICHERWERT_EVALUATION_QUERY.jobId, ids.jobId);
  url.searchParams.set(SPEICHERWERT_EVALUATION_QUERY.pricingId, ids.pricingId);
  return url.toString();
}

/** Hub login that returns to the same saved SPEICHERWERT evaluation. */
export function getHubLoginUrlForSpeicherwertEvaluation(ref: SpeicherwertEvaluationRef): string {
  const ids = canonicalSpeicherwertEvaluationRef(ref);
  if (!ids) return getHubLoginUrlForSpeicherwertCalculation(ref.calculationId);
  const url = new URL("/anmelden", getHubOrigin());
  url.searchParams.set(
    "next",
    `${AUTH_NEXT_SPEICHERWERT_EVALUATION_PREFIX}${ids.calculationId}:${ids.jobId}:${ids.pricingId}`,
  );
  return url.toString();
}

/** Hub login that returns to the same SPEICHERWERT calculation. */
export function getHubLoginUrlForSpeicherwertCalculation(id: string): string {
  const uuid = id.trim();
  if (!isPvNavigatorUuid(uuid)) return getHubLoginUrlForSpeicherwert();
  const url = new URL("/anmelden", getHubOrigin());
  url.searchParams.set(
    "next",
    `${AUTH_NEXT_SPEICHERWERT_CALCULATION_PREFIX}${uuid.toLowerCase()}`,
  );
  return url.toString();
}

export function getSpeicherGrenzeCalculateUrl(): string {
  return `${getSpeicherGrenzeOrigin()}/calculate`;
}

/** Public methodology of the platform (served by SPEICHERGRENZE). */
export function getMethodikUrl(): string {
  return `${getSpeicherGrenzeOrigin()}/methodik`;
}

export function getSpeicherGrenzeResultUrl(id: string): string | null {
  const uuid = id.trim();
  if (!isPvNavigatorUuid(uuid)) return null;
  return `${getSpeicherGrenzeOrigin()}/result/${uuid.toLowerCase()}`;
}

export function getHubLoginUrlForSpeicherCalculate(): string {
  const url = new URL("/anmelden", getHubOrigin());
  url.searchParams.set("next", AUTH_NEXT_SPEICHER_CALCULATE);
  return url.toString();
}

export function getHubLoginUrlForSpeicherResult(id: string): string {
  const uuid = id.trim();
  if (!isPvNavigatorUuid(uuid)) {
    return getHubLoginUrlForSpeicherCalculate();
  }
  const url = new URL("/anmelden", getHubOrigin());
  url.searchParams.set(
    "next",
    `${AUTH_NEXT_SPEICHER_RESULT_PREFIX}${uuid.toLowerCase()}`,
  );
  return url.toString();
}

/** `<prefix><uuid>` in canonical form, or null when the rest is not a UUID. */
function parseIdNext(raw: unknown, prefix: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(prefix)) return null;
  const id = trimmed.slice(prefix.length);
  if (!isPvNavigatorUuid(id)) return null;
  return `${prefix}${id.trim().toLowerCase()}`;
}

function parseSpeicherResultNext(raw: unknown): string | null {
  return parseIdNext(raw, AUTH_NEXT_SPEICHER_RESULT_PREFIX);
}

function parseSpeicherwertCalculationNext(raw: unknown): string | null {
  return parseIdNext(raw, AUTH_NEXT_SPEICHERWERT_CALCULATION_PREFIX);
}

/** `speicherwert-evaluation:<calc>:<job>:<pricing>` (three UUIDs, nothing else), or null. */
function parseSpeicherwertEvaluationNext(raw: unknown): SpeicherwertEvaluationRef | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(AUTH_NEXT_SPEICHERWERT_EVALUATION_PREFIX)) return null;
  const parts = trimmed.slice(AUTH_NEXT_SPEICHERWERT_EVALUATION_PREFIX.length).split(":");
  if (parts.length !== 3 || parts.some((part) => part !== part.trim())) return null;
  const [calculationId, jobId, pricingId] = parts;
  return canonicalSpeicherwertEvaluationRef({ calculationId, jobId, pricingId });
}

function speicherwertEvaluationNext(ref: SpeicherwertEvaluationRef): string {
  return `${AUTH_NEXT_SPEICHERWERT_EVALUATION_PREFIX}${ref.calculationId}:${ref.jobId}:${ref.pricingId}`;
}

export function getHubKontoUrl(): string {
  return `${getHubOrigin()}/konto`;
}

export function getHubSignupUrl(): string {
  return `${getHubOrigin()}/konto-erstellen`;
}

export function getHubSignOutUrl(options?: { returnTo?: string }): string {
  const url = new URL(AUTH_SIGN_OUT_PATH, `${getHubOrigin()}/`);
  if (options?.returnTo === AUTH_RETURN_SPEICHER) {
    url.searchParams.set("returnTo", AUTH_RETURN_SPEICHER);
  } else if (options?.returnTo === AUTH_RETURN_SPEICHERWERT) {
    url.searchParams.set("returnTo", AUTH_RETURN_SPEICHERWERT);
  }
  return url.toString();
}

function hostFromHeader(raw: string | null | undefined): string | undefined {
  const host = raw?.split(",")[0]?.trim().split(":")[0]?.toLowerCase();
  return host || undefined;
}

export function isHubAuthMutationPath(pathname: string): boolean {
  return (
    pathname === AUTH_SIGN_IN_PATH ||
    pathname === AUTH_SIGN_UP_PATH ||
    pathname === AUTH_SIGN_OUT_PATH ||
    pathname === AUTH_CALLBACK_PATH
  );
}

function hostnameFromOriginHeader(originHeader: string): string | undefined {
  try {
    return new URL(originHeader).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function isPvNavigatorFamilyHost(hostname: string): boolean {
  const host = hostname.split(":")[0]?.toLowerCase() ?? "";
  return host === "pvnavigator.de" || host.endsWith(".pvnavigator.de");
}

/**
 * CSRF check for document POSTs: Origin host must match the public Host
 * (X-Forwarded-Host on Vercel, otherwise Host).
 */
export function isAllowedHubFormOrigin(
  originHeader: string | null,
  hostHeader?: string | null,
  forwardedHost?: string | null,
  requestOrigin?: string,
): boolean {
  if (!originHeader) return false;
  try {
    const originHost = new URL(originHeader).hostname.toLowerCase();
    const requestHost =
      hostFromHeader(forwardedHost) ??
      hostFromHeader(hostHeader) ??
      (requestOrigin ? new URL(requestOrigin).hostname.toLowerCase() : undefined);
    return Boolean(requestHost) && originHost === requestHost;
  } catch {
    return false;
  }
}

/**
 * Sign-out may be posted from Hub or from a product on a sibling
 * `*.pvnavigator.de` host. Same-host Hub forms (including preview) stay allowed.
 * Arbitrary external origins are rejected.
 */
export function isAllowedHubSignOutOrigin(
  originHeader: string | null,
  hostHeader?: string | null,
  forwardedHost?: string | null,
  requestOrigin?: string,
): boolean {
  if (
    isAllowedHubFormOrigin(originHeader, hostHeader, forwardedHost, requestOrigin)
  ) {
    return true;
  }
  if (!originHeader) return false;
  const originHost = hostnameFromOriginHeader(originHeader);
  if (!originHost) return false;
  return isPvNavigatorFamilyHost(originHost);
}

/**
 * Same-origin relative paths only; blocks protocol-relative and absolute URLs.
 */
export function sanitizeNextPath(raw: unknown, fallback = "/konto"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  // Control characters (tab, CR, LF, ...) are stripped by URL parsers, so
  // "/\t/evil.example" would become "//evil.example". Backslashes are treated
  // as slashes by browsers. Reject both anywhere in the value.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F-\u009F\\]/.test(trimmed)) return fallback;
  if (trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("://")) return fallback;
  // Final check: the value must resolve to the same origin as a base URL.
  const probeBase = "https://same-origin.invalid";
  try {
    if (new URL(trimmed, probeBase).origin !== probeBase) return fallback;
  } catch {
    return fallback;
  }
  return trimmed;
}

/**
 * Resolves the post-login destination.
 * Approved aliases map to a fixed URL. Anything else must be a same-origin path.
 */
export function resolvePostLoginRedirect(raw: unknown, fallback = "/"): string {
  if (typeof raw === "string" && raw.trim() === AUTH_NEXT_SPEICHER_CALCULATE) {
    return getSpeicherGrenzeCalculateUrl();
  }
  if (typeof raw === "string" && raw.trim() === AUTH_NEXT_SPEICHERWERT) {
    return `${getSpeicherwertOrigin()}/`;
  }
  if (typeof raw === "string" && raw.trim() === AUTH_NEXT_SPEICHERWERT_WORKSPACE) {
    return `${getSpeicherwertOrigin()}/berechnung`;
  }
  const resultNext = parseSpeicherResultNext(raw);
  if (resultNext) {
    const id = resultNext.slice(AUTH_NEXT_SPEICHER_RESULT_PREFIX.length);
    return getSpeicherGrenzeResultUrl(id) ?? getSpeicherGrenzeCalculateUrl();
  }
  const calculationNext = parseSpeicherwertCalculationNext(raw);
  if (calculationNext) {
    const id = calculationNext.slice(AUTH_NEXT_SPEICHERWERT_CALCULATION_PREFIX.length);
    return getSpeicherwertCalculationUrl(id) ?? `${getSpeicherwertOrigin()}/`;
  }
  const evaluationNext = parseSpeicherwertEvaluationNext(raw);
  if (evaluationNext) {
    return getSpeicherwertEvaluationUrl(evaluationNext) ?? `${getSpeicherwertOrigin()}/`;
  }
  return sanitizeNextPath(raw, fallback);
}

/**
 * Resolves the post-logout destination.
 * Approved aliases map to a fixed product origin. Anything else is Hub /.
 */
export function resolvePostLogoutLocation(raw: unknown): string {
  if (typeof raw === "string" && raw.trim() === AUTH_RETURN_SPEICHER) {
    return `${getSpeicherGrenzeOrigin()}/`;
  }
  if (typeof raw === "string" && raw.trim() === AUTH_RETURN_SPEICHERWERT) {
    return `${getSpeicherwertOrigin()}/`;
  }
  return new URL("/", `${getHubOrigin()}/`).toString();
}

export function resolvePostLoginLocation(nextRaw: unknown, fallback = "/konto"): string {
  const dest = resolvePostLoginRedirect(nextRaw, fallback);
  if (dest.startsWith("http")) return dest;
  const hubOrigin = getHubOrigin();
  const resolved = new URL(dest, `${hubOrigin}/`);
  if (resolved.origin !== new URL(`${hubOrigin}/`).origin) {
    return new URL(fallback, `${hubOrigin}/`).toString();
  }
  return resolved.toString();
}

/**
 * Value stored on the login form. Aliases stay symbolic; paths are sanitized.
 */
export function parseAuthNextParam(raw: unknown, fallback = "/"): string {
  if (typeof raw === "string" && raw.trim() === AUTH_NEXT_SPEICHER_CALCULATE) {
    return AUTH_NEXT_SPEICHER_CALCULATE;
  }
  if (typeof raw === "string" && raw.trim() === AUTH_NEXT_SPEICHERWERT) {
    return AUTH_NEXT_SPEICHERWERT;
  }
  if (typeof raw === "string" && raw.trim() === AUTH_NEXT_SPEICHERWERT_WORKSPACE) {
    return AUTH_NEXT_SPEICHERWERT_WORKSPACE;
  }
  const resultNext = parseSpeicherResultNext(raw);
  if (resultNext) return resultNext;
  const calculationNext = parseSpeicherwertCalculationNext(raw);
  if (calculationNext) return calculationNext;
  const evaluationNext = parseSpeicherwertEvaluationNext(raw);
  if (evaluationNext) return speicherwertEvaluationNext(evaluationNext);
  return sanitizeNextPath(raw, fallback);
}
