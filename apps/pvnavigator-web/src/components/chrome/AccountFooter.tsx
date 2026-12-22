import Link from "next/link";
import { getMethodikUrl } from "@pv-auth/session";

/** Footer of the account frame: same links in the same order as in the report apps. */
export function AccountFooter() {
  return (
    <footer className="ac-footer">
      <Link href="/" className="ac-footer-mark">PVNAVIGATOR_</Link>
      <nav aria-label="Rechtliches und Kontakt">
        <a href={getMethodikUrl()}>Methodik</a>
        <Link href="/feedback">Feedback geben</Link>
        <Link href="/kontakt">Kontakt</Link>
        <Link href="/impressum">Impressum</Link>
        <Link href="/datenschutz">Datenschutz</Link>
      </nav>
    </footer>
  );
}
