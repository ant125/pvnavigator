import {
  AUTH_RETURN_SPEICHERWERT,
  getHubKontoUrl,
  getHubLoginUrlForSpeicherwert,
  getHubOrigin,
  getHubSignOutUrl,
  getHubSignupUrl,
} from "@pv-auth/session";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { getServerUser } from "@/lib/auth";

import { HeaderSignInLink } from "./HeaderSignInLink";

const wordmarkLink =
  "inline-block rounded-sm px-1 -mx-1 text-ink no-underline transition-colors duration-150 hover:bg-accent/[0.06] hover:text-accent";

const authLink =
  "inline-flex min-h-11 items-center whitespace-nowrap text-sm text-ink-secondary transition-colors hover:text-ink sm:min-h-0";

const accountLink =
  "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold text-ink transition-colors hover:text-ink-secondary sm:min-h-0";

const signOutButton =
  "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-sm px-1 py-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink sm:min-h-0 sm:border sm:border-line-strong sm:px-3 sm:hover:bg-surface-muted";

/**
 * Header chrome shared by the session bar and its loading fallback. Wordmark,
 * height and border are identical in both, so nothing moves when the session
 * state replaces the fallback.
 */
function SessionBarFrame({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-50 flex min-h-sw-header flex-col border-b border-line bg-canvas">
      <div className="flex min-w-0 flex-1 items-center justify-between gap-3 px-layout-gap py-2">
        <span className="flex min-w-0 items-baseline whitespace-nowrap font-mono text-[11px] font-semibold leading-[1.1] tracking-[0.06em] text-ink sm:text-xs sm:tracking-[0.16em]">
          <a href={getHubOrigin()} className={wordmarkLink}>
            PVNAVIGATOR_
          </a>
          <span className="mx-0.5 font-normal tracking-normal text-ink-muted sm:mx-[0.3125rem]" aria-hidden>
            /
          </span>
          {/* No prefetch: "/" is rendered per request and checks the session. */}
          <Link href="/" prefetch={false} className={wordmarkLink}>
            SPEICHERWERT
          </Link>
        </span>

        {children}
      </div>
    </header>
  );
}

/**
 * Session-dependent part of the header. Reads the shared session; credentials
 * are handled on the Hub only. No personal data is rendered.
 */
export async function SessionBarContent() {
  const user = await getServerUser();
  return (
    <SessionBarFrame>
    {user ? (
      <div className="flex min-w-0 shrink-0 items-center justify-end gap-3">
        <a href={getHubKontoUrl()} className={accountLink}>
          Mein Konto
        </a>
        {/* Narrow screens: account link only, as in the SPEICHERGRENZE workspace. */}
        <form
          method="post"
          action={getHubSignOutUrl({ returnTo: AUTH_RETURN_SPEICHERWERT })}
          className="max-sm:hidden"
        >
          <button type="submit" className={signOutButton}>
            Abmelden
          </button>
        </form>
      </div>
    ) : (
      <div className="flex min-w-0 shrink-0 items-center gap-3">
        {/* Fallback while the URL is unknown (prerendered pages): the landing page. */}
        <Suspense
          fallback={
            <a href={getHubLoginUrlForSpeicherwert()} className={authLink}>
              Anmelden
            </a>
          }
        >
          <HeaderSignInLink className={authLink} />
        </Suspense>
        <a href={getHubSignupUrl()} className={`${authLink} max-sm:hidden`}>
          Konto erstellen
        </a>
      </div>
    )}
    </SessionBarFrame>
  );
}

/**
 * Shown while the session is read. Neutral on purpose: no sign-in or account
 * link, because the visitor's state is not known yet. The placeholder reserves
 * the height of the tallest control (44 px touch target on narrow screens).
 */
export function SessionBarFallback() {
  return (
    <SessionBarFrame>
      <div aria-hidden className="min-h-11 shrink-0 sm:min-h-0" />
    </SessionBarFrame>
  );
}

/**
 * Workspace header in the SPEICHERGRENZE layout. The session lookup is async;
 * it streams in its own Suspense boundary instead of being the last, late row of
 * the page payload (that late row triggered an intermittent dev hydration mismatch).
 */
export function SessionBar() {
  return (
    <Suspense fallback={<SessionBarFallback />}>
      <SessionBarContent />
    </Suspense>
  );
}
