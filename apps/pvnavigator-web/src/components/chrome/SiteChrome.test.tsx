import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/konto" as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));

import { getMethodikUrl } from "@pv-auth/session";

import { AccountFooter } from "./AccountFooter";
import { AccountHeader } from "./AccountHeader";
import { isAccountChromePath, isHomeChromePath } from "./accountChromePath";
import { HomeFooter } from "./HomeFooter";
import { HomeHeader } from "./HomeHeader";
import { SiteChrome } from "./SiteChrome";

const render = (path: string, profilePrompt = false, userEmail: string | null = "demo@example.de") => {
  nav.path = path;
  return renderToStaticMarkup(
    <SiteChrome
      siteHeader={<header>SITE-HEADER</header>}
      siteFooter={<footer>SITE-FOOTER</footer>}
      accountHeader={<AccountHeader userEmail={userEmail} />}
      accountFooter={<AccountFooter />}
      homeHeader={<HomeHeader userEmail={userEmail} />}
      homeFooter={<HomeFooter />}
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

  it("keeps the site chrome for the other public pages and administration", () => {
    for (const path of ["/admin", "/anmelden", "/konto-erstellen", "/kontakt", "/impressum", "/datenschutz", "/tarife"]) {
      const html = render(path);
      expect(html).toContain('data-chrome="site"');
      expect(html).toContain("SITE-HEADER");
      expect(html).toContain("SITE-FOOTER");
      expect(html).not.toContain("ac-header");
      expect(html).not.toContain("hm-header");
    }
  });
});

const headerActions = (html: string) => {
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  return {
    header,
    links: [...header.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)</g)].map((match) => [match[2], match[1]]),
  };
};

describe("home chrome", () => {
  it("frames only the homepage", () => {
    expect(isHomeChromePath("/")).toBe(true);
    for (const path of ["/konto", "/admin", "/anmelden", "/impressum", "", null]) {
      expect(isHomeChromePath(path)).toBe(false);
    }
    const html = render("/");
    expect(html).toContain('data-chrome="home"');
    expect(html).toContain("hm-header");
    expect(html).toContain("hm-footer");
    expect(html).not.toContain("SITE-HEADER");
    expect(html).not.toContain("ac-header");
    expect(html).toContain("CONTENT");
  });

  it("offers sign-in and sign-up to signed-out visitors, next to the Methodik", () => {
    const { header, links } = headerActions(render("/", false, null));
    expect(links).toEqual([
      ["PVNAVIGATOR_", "/"],
      ["Methodik", getMethodikUrl()],
      ["Anmelden", "/anmelden"],
      ["Konto erstellen", "/konto-erstellen"],
    ]);
    expect(header).not.toContain("/auth/sign-out");
    expect(header).not.toContain("Mein Konto");
  });

  it("offers the account and sign-out to signed-in visitors", () => {
    const { header, links } = headerActions(render("/"));
    expect(links).toEqual([
      ["PVNAVIGATOR_", "/"],
      ["Methodik", getMethodikUrl()],
      ["Mein Konto", "/konto"],
    ]);
    expect(header).toContain("demo@example.de");
    expect(header).toContain('<form action="/auth/sign-out" method="post"><button type="submit" class="hm-outline">Abmelden</button></form>');
    expect(header).not.toContain("/anmelden");
    expect(header).not.toContain("/konto-erstellen");
  });

  it("shows the profile notice on the homepage when the profile is incomplete", () => {
    expect(render("/", true)).toContain("Bitte ergänzen Sie Ihr Profil");
    expect(render("/", false)).not.toContain("Bitte ergänzen Sie Ihr Profil");
  });

  it("uses the account footer's links in the same order", () => {
    const linksOf = (html: string) => {
      const nav = html.slice(html.indexOf("<nav"));
      return [...nav.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((match) => [match[2], match[1]]);
    };
    const home = linksOf(renderToStaticMarkup(<HomeFooter />));
    expect(home).toEqual(linksOf(renderToStaticMarkup(<AccountFooter />)));
    expect(home.map(([label]) => label)).toEqual(["Methodik", "Feedback geben", "Kontakt", "Impressum", "Datenschutz"]);
  });
});
