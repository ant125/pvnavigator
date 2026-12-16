"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { SECONDARY_BUTTON } from "./ui";

/** Renders the current page again on the server (repeats a check that failed). */
export function RetryButton({ label = "Erneut prüfen" }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className={SECONDARY_BUTTON}
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? "Wird geprüft …" : label}
    </button>
  );
}
