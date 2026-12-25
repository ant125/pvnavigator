import "server-only";

import postgres from "postgres";

export type AdmissionResult =
  | { outcome: "admitted" }
  | { outcome: "client_limited"; retryAfterSeconds: number }
  | { outcome: "budget_exhausted"; retryAfterSeconds: number }
  | { outcome: "unavailable" };

export const GUARD_DATABASE_URL_ENV = "PVSHADOW_GUARD_DATABASE_URL";
/**
 * PEM certificate(s) of the CA that signs the database server certificate
 * (for Supabase: the project's CA certificate from the database settings).
 * Required for every non-local database; public data, not a secret.
 */
export const GUARD_DATABASE_CA_ENV = "PVSHADOW_GUARD_DATABASE_CA";
const CLIENT_ROLE = "pvshadow_guard_client";

type Sql = ReturnType<typeof postgres>;

let client: { url: string; sql: Sql } | null = null;

export type GuardTls = false | { ca: string; rejectUnauthorized: true };

/**
 * The connection must use the dedicated least-privilege role. Supabase's
 * pooler spells it `pvshadow_guard_client.<project-ref>`. Any other user
 * (postgres, service role, ...) is refused so a misconfiguration cannot run
 * the limiter with broader privileges.
 *
 * TLS: a local database (127.0.0.1/localhost) is used without TLS. Any other
 * host needs a CA certificate; the server certificate chain and host name are
 * then verified. Without a CA the limiter is not configured (fail closed):
 * postgres.js `ssl: "require"` would encrypt without verifying the server.
 * Query parameters (sslmode, sslrootcert, ...) are refused so the URL cannot
 * weaken these settings.
 */
export function guardConnectionSettings(url: string, ca: string | undefined): { ssl: GuardTls } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return null;
  if (parsed.search !== "" || parsed.hash !== "") return null;
  const user = decodeURIComponent(parsed.username);
  if (user !== CLIENT_ROLE && !user.startsWith(`${CLIENT_ROLE}.`)) return null;
  const local = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (local) return { ssl: false };
  // Environment UIs may store the PEM with escaped line breaks.
  const pem = (ca ?? "").replace(/\\n/g, "\n").trim();
  if (!/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/.test(pem)) return null;
  return { ssl: { ca: pem, rejectUnauthorized: true } };
}

function getSql(): Sql | null {
  const url = process.env[GUARD_DATABASE_URL_ENV]?.trim() ?? "";
  if (!url) return null;
  const ca = process.env[GUARD_DATABASE_CA_ENV];
  const identity = `${url}\n${ca ?? ""}`;
  if (client && client.url === identity) return client.sql;
  const settings = guardConnectionSettings(url, ca);
  if (!settings) return null;
  if (client) void client.sql.end({ timeout: 1 }).catch(() => undefined);
  const sql = postgres(url, {
    ssl: settings.ssl,
    max: 1,
    idle_timeout: 20,
    max_lifetime: 60 * 10,
    connect_timeout: 3,
    query_timeout: 4,
    // Supabase's transaction pooler does not keep prepared statements.
    prepare: false,
    fetch_types: false,
    onnotice: () => undefined,
    connection: { application_name: "pvshadow-geocode-guard" },
  });
  client = { url: identity, sql };
  return sql;
}

export type AdmissionFailure = "not_configured" | "query_failed" | "unexpected_result";

/**
 * Asks the guard database whether one external geocoding request may run.
 * Fails closed: any configuration, connection or query problem yields
 * `unavailable`, never an admission.
 */
export async function admitGeocodeRequest(
  clientHash: Buffer,
  onFailure?: (failure: AdmissionFailure, sqlState?: string) => void
): Promise<AdmissionResult> {
  if (clientHash.length !== 32) {
    onFailure?.("unexpected_result");
    return { outcome: "unavailable" };
  }
  const sql = getSql();
  if (!sql) {
    onFailure?.("not_configured");
    return { outcome: "unavailable" };
  }

  let rows: Array<{ outcome: unknown; retry_after_seconds: unknown }>;
  try {
    rows = await sql<Array<{ outcome: unknown; retry_after_seconds: unknown }>>`
      select outcome, retry_after_seconds
        from pvshadow_guard.admit_request(decode(${clientHash.toString("hex")}::text, 'hex'))
    `;
  } catch (error) {
    const sqlState =
      error && typeof error === "object" && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    onFailure?.("query_failed", sqlState);
    return { outcome: "unavailable" };
  }

  const row = rows[0];
  const retry = Number(row?.retry_after_seconds);
  if (row?.outcome === "admitted") return { outcome: "admitted" };
  if ((row?.outcome === "client_limited" || row?.outcome === "budget_exhausted") && Number.isInteger(retry) && retry > 0) {
    return { outcome: row.outcome, retryAfterSeconds: retry };
  }
  onFailure?.("unexpected_result");
  return { outcome: "unavailable" };
}

/** Test hook: closes the pooled connection. */
export async function closeGuardConnection(): Promise<void> {
  const current = client;
  client = null;
  if (current) await current.sql.end({ timeout: 1 });
}
