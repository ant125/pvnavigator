import { cache } from "react";
import type { User } from "@supabase/supabase-js";

import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";

/**
 * Verified user of the shared session (Supabase Auth `getUser`), or null.
 * Cached per request: header and page share one verification.
 */
export const getServerUser = cache(async (): Promise<User | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});
