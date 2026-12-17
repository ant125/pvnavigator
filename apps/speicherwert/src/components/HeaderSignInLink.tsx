"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { headerSignInUrl } from "./headerSignIn";

/**
 * „Anmelden“ in the header. Reads the current URL (the root layout cannot),
 * so a saved evaluation returns to itself after Hub sign-in.
 */
export function HeaderSignInLink({ className }: { className: string }) {
  const href = headerSignInUrl(usePathname(), useSearchParams());
  return (
    <a href={href} className={className}>
      Anmelden
    </a>
  );
}
