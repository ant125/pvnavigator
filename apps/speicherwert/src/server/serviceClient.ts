import "server-only";

import { createClient } from "@supabase/supabase-js";

export const SERVICE_ROLE_KEY_ENV = "SUPABASE_SERVICE_ROLE_KEY";

/**
 * Service-role client for the Speicherwert write RPCs. Server-only; the key
 * is never sent to a browser and never logged. Returns null when the key is
 * not configured (readiness reports `service-role-key-missing`).
 */
export function createServiceRoleClient(env: Record<string, string | undefined> = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env[SERVICE_ROLE_KEY_ENV]?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
