import Link from "next/link";

/** Footer of the account frame, as in the report apps. */
export function AccountFooter() {
  return (
    <footer className="ac-footer">
      <div>
        <Link href="/" className="ac-footer-mark">PVNAVIGATOR_</Link>
        <p>Ein unabhängiges PV-Projekt. © {new Date().getFullYear()}</p>
      </div>
      <nav aria-label="Rechtliches und Kontakt">
        <Link href="/feedback">Feedback geben</Link>
        <Link href="/kontakt">Kontakt</Link>
        <Link href="/impressum">Impressum</Link>
        <Link href="/datenschutz">Datenschutz</Link>
      </nav>
    </footer>
  );
}
