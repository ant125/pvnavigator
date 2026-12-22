"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Older profile links point at `/konto#profil`. The server never sees the
 * fragment and the browser keeps it through the redirect from `/konto`.
 */
export function LegacyKontoRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (window.location.hash === "#profil") router.replace("/konto/profil");
  }, [router]);
  return null;
}
