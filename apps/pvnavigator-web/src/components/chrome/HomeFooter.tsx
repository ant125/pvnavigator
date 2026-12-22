import Link from "next/link";

import { footerLinks } from "./footerLinks";

/** Footer of the homepage: the account footer's links, with the project line. */
export function HomeFooter() {
  return (
    <footer className="hm-footer">
      <div className="hm-wrap">
        <div className="hm-footer-row">
          <p className="hm-footer-brand">
            <Link href="/" className="hm-footer-mark">PVNAVIGATOR_</Link>
            <span>Ein unabhängiges PV-Projekt.</span>
          </p>
          <nav aria-label="Rechtliches und Kontakt">
            {footerLinks().map((link) =>
              link.external ? (
                <a key={link.label} href={link.href}>{link.label}</a>
              ) : (
                <Link key={link.label} href={link.href}>{link.label}</Link>
              ),
            )}
          </nav>
        </div>
      </div>
    </footer>
  );
}
