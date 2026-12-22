import Link from "next/link";

import { footerLinks } from "./footerLinks";

/** Footer of the account frame: same links in the same order as in the report apps. */
export function AccountFooter() {
  return (
    <footer className="ac-footer">
      <Link href="/" className="ac-footer-mark">PVNAVIGATOR_</Link>
      <nav aria-label="Rechtliches und Kontakt">
        {footerLinks().map((link) =>
          link.external ? (
            <a key={link.label} href={link.href}>{link.label}</a>
          ) : (
            <Link key={link.label} href={link.href}>{link.label}</Link>
          ),
        )}
      </nav>
    </footer>
  );
}
