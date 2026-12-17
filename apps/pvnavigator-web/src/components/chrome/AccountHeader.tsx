import Link from "next/link";

/**
 * Header of the account frame: wordmark like the report apps
 * (PVNAVIGATOR_ / SPEICHERGRENZE), e-mail and sign-out.
 */
export function AccountHeader({ userEmail }: { userEmail: string | null }) {
  return (
    <header className="ac-header">
      <p className="ac-wordmark">
        <Link href="/" aria-label="PVNAVIGATOR_ Startseite">PVNAVIGATOR_</Link>
        <span className="ac-wordmark-sep" aria-hidden="true">/</span>
        <Link href="/konto" className="ac-wordmark-area">Mein Konto</Link>
      </p>
      {userEmail ? (
        <div className="ac-header-user">
          <span className="ac-header-email" title={userEmail}>{userEmail}</span>
          <form action="/auth/sign-out" method="post">
            <button type="submit" className="ac-btn ac-btn--quiet">Abmelden</button>
          </form>
        </div>
      ) : (
        <Link href="/anmelden" className="ac-btn ac-btn--quiet">Anmelden</Link>
      )}
    </header>
  );
}
