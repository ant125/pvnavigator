import Link from "next/link";
import { getSpeicherGrenzeCalculateUrl } from "@pv-auth/session";

import { ACCOUNT_HOME_PATH } from "@/lib/kontoRedirect";

/**
 * Header of the account frame, with the proportions of the SPEICHERGRENZE
 * workspace header: wordmark left, session and „Neue Berechnung“ right.
 */
export function AccountHeader({ userEmail }: { userEmail: string | null }) {
  return (
    <header className="ac-header">
      <p className="ac-wordmark">
        <Link href="/" aria-label="PVNAVIGATOR_ Startseite">PVNAVIGATOR_</Link>
        <span aria-hidden="true">/</span>
        <Link href={ACCOUNT_HOME_PATH}>Mein Konto</Link>
      </p>
      <div className="ac-header-actions">
        {userEmail ? (
          <>
            <span className="ac-header-email" title={userEmail}>{userEmail}</span>
            <form action="/auth/sign-out" method="post">
              <button type="submit" className="ac-signout">Abmelden</button>
            </form>
          </>
        ) : (
          <Link href="/anmelden" className="ac-signout">Anmelden</Link>
        )}
        {/* Hidden below 768px, as in SPEICHERGRENZE; the page shows it in the flow there. */}
        <a href={getSpeicherGrenzeCalculateUrl()} className="ac-cta ac-header-cta">Neue Berechnung</a>
      </div>
    </header>
  );
}
