import { getMethodikUrl } from "@pv-auth/session";

export type FooterLink = { label: string; href: string; external: boolean };

/**
 * Footer links of the Hub frames (account and homepage), in the order shared
 * with the report apps: Methodik first, then support and the legal pages.
 */
export function footerLinks(): FooterLink[] {
  return [
    { label: "Methodik", href: getMethodikUrl(), external: true },
    { label: "Feedback geben", href: "/feedback", external: false },
    { label: "Kontakt", href: "/kontakt", external: false },
    { label: "Impressum", href: "/impressum", external: false },
    { label: "Datenschutz", href: "/datenschutz", external: false },
  ];
}
