import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/konto" as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));

import { getMethodikUrl } from "@pv-auth/session";

import { AccountFooter } from "./AccountFooter";
import { AccountHeader } from "./AccountHeader";
import { isAccountChromePath } from "./accountChromePath";
import { SiteChrome } from "./SiteChrome";

const render = (path: string, profilePrompt = false) => {
  nav.path = path;
  return renderToStaticMarkup(
    <SiteChrome
      siteHeader={<header>SITE-HEADER</header>}
      siteFooter={<footer>SITE-FOOTER</footer>}
      accountHeader={<AccountHeader userEmail="demo@example.de" />}
      accountFooter={<AccountFooter />}
      profilePrompt={profilePrompt}
    >
      <p>CONTENT</p>
    </SiteChrome>,
  );
};

describe("account chrome scope", () => {
  it("frames the signed-in account and feedback pages only", () => {
    for (const path of ["/konto", "/konto/berechnungen", "/konto/profil", "/feedback", "/feedback/123"]) {
      expect(isAccountChromePath(path)).toBe(true);
    }
    for (const path of ["/", "/admin", "/admin/feedback", "/anmelden", "/konto-erstellen", "/kontakt", "/feedbacks", null]) {
      expect(isAccountChromePath(path)).toBe(false);
    }
  });

  it("renders the account header and footer with sign-out, legal links and support", () => {
    const html = render("/konto/berechnungen", true);
    expect(html).toContain('data-chrome="account"');
    expect(html).not.toContain("SITE-HEADER");
    expect(html).toContain("PVNAVIGATOR_");
    expect(html).toContain("Mein Konto");
    expect(html).toContain("demo@example.de");
    expect(html).toContain('action="/auth/sign-out"');
    expect(html).toContain('href="/konto/berechnungen"');
    expect(html).toContain("Neue Berechnung");
    for (const href of ["/feedback", "/kontakt", "/impressum", "/datenschutz"]) expect(html).toContain(`href="${href}"`);
    expect(html).toContain("Bitte ergänzen Sie Ihr Profil");
    expect(html).toContain("CONTENT");
  });

  it("lists the footer links in the order shared with the report apps, Methodik first", () => {
    const footer = renderToStaticMarkup(<AccountFooter />);
    const nav = footer.slice(footer.indexOf("<nav"));
    expect([...nav.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((match) => [match[2], match[1]])).toEqual([
      ["Methodik", getMethodikUrl()],
      ["Feedback geben", "/feedback"],
      ["Kontakt", "/kontakt"],
      ["Impressum", "/impressum"],
      ["Datenschutz", "/datenschutz"],
    ]);
  });

  it("keeps the site chrome for the public Hub and administration", () => {
    for (const path of ["/", "/admin"]) {
      const html = render(path);
      expect(html).toContain('data-chrome="site"');
      expect(html).toContain("SITE-HEADER");
      expect(html).toContain("SITE-FOOTER");
      expect(html).not.toContain("ac-header");
    }
  });
});
