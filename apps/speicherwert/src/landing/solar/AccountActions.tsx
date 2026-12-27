import {
  AUTH_RETURN_SPEICHERWERT,
  getHubKontoUrl,
  getHubLoginUrlForSpeicherwert,
  getHubSignOutUrl,
  getHubSignupUrl,
} from "@pv-auth/session";
import { Suspense } from "react";

import { getServerUser } from "@/lib/auth";

/*
 * Account entries of the landing header, from the shared PVNAVIGATOR_ session.
 * Credentials are handled on the Hub only; this page just links there. No
 * personal data is rendered. Same sources as the application's SessionBar
 * (`getServerUser`, `@pv-auth/session` URLs), in the landing page's styling.
 */
const item =
  "flex min-h-11 w-full cursor-pointer items-center px-1 text-left text-sm font-bold text-[#222d35] hover:text-[#a33b19] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#a33b19]";

export async function AccountActionsContent() {
  const user = await getServerUser();
  return (
    <ul>
      {user ? (
        <>
          <li>
            <a href={getHubKontoUrl()} className={item}>
              Mein Konto
            </a>
          </li>
          <li>
            <form method="post" action={getHubSignOutUrl({ returnTo: AUTH_RETURN_SPEICHERWERT })}>
              <button type="submit" className={item}>
                Abmelden
              </button>
            </form>
          </li>
        </>
      ) : (
        <>
          <li>
            <a href={getHubLoginUrlForSpeicherwert()} className={item}>
              Anmelden
            </a>
          </li>
          <li>
            <a href={getHubSignupUrl()} className={item}>
              Konto erstellen
            </a>
          </li>
        </>
      )}
    </ul>
  );
}

/**
 * Neutral while the session is read: the visitor's state is unknown, so neither
 * a sign-in nor an account link is shown. Reserves one row of height.
 */
export function AccountActionsFallback() {
  return <div aria-hidden="true" className="min-h-11" />;
}

export function AccountActions() {
  return (
    <Suspense fallback={<AccountActionsFallback />}>
      <AccountActionsContent />
    </Suspense>
  );
}
