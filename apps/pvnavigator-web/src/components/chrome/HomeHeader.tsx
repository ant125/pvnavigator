import Link from "next/link";
import { getMethodikUrl } from "@pv-auth/session";

/**
 * Header of the homepage, in the proportions of the SPEICHERGRENZE start page
 * and the account frame: mono wordmark left, Methodik and the account actions
 * right. One row on every width, so no menu is needed; Methodik moves to the
 * page and the footer below 640px.
 */
export function HomeHeader({ userEmail }: { userEmail: string | null }) {
  return (
    <header className="hm-header">
      <div className="hm-wrap">
        <div className="hm-header-row">
          <Link href="/" className="hm-wordmark" aria-label="PVNAVIGATOR_ Startseite">
            PVNAVIGATOR_
          </Link>
          <nav className="hm-nav" aria-label="Konto und Methodik">
            <a href={getMethodikUrl()} className="hm-nav-link hm-nav-methodik">Methodik</a>
            <span className="hm-nav-sep" aria-hidden="true" />
            {userEmail ? (
              <>
                <Link href="/konto" className="hm-nav-link hm-nav-account">Mein Konto</Link>
                <span className="hm-email" title={userEmail}>{userEmail}</span>
                <form action="/auth/sign-out" method="post">
                  <button type="submit" className="hm-outline">Abmelden</button>
                </form>
              </>
            ) : (
              <>
                <Link href="/anmelden" className="hm-nav-link">Anmelden</Link>
                <Link href="/konto-erstellen" className="hm-outline">Konto erstellen</Link>
              </>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
