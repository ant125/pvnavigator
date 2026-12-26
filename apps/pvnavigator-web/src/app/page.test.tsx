import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HomePage from "./page";

/** Production settings without URL overrides: the links a visitor of pvnavigator.de gets. */
function useProductionUrls() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SPEICHER_GRENZE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
}

const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

/** The markup of one tool door, from its opening tag to the next door or the end of the hero. */
function door(html: string, product: "speichergrenze" | "speicherwert"): string {
  const start = html.indexOf(`data-product="${product}"`);
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</article>", start));
}

describe("homepage", () => {
  beforeEach(useProductionUrls);
  afterEach(() => vi.unstubAllEnvs());

  it("opens both live tools from their question, with equal doors", () => {
    const html = renderToStaticMarkup(<HomePage />);
    const sg = door(html, "speichergrenze");
    const sw = door(html, "speicherwert");

    expect(sg).toContain("„Welche Speichergröße ist für meine PV-Anlage sinnvoll?“");
    expect(sg).toContain('href="https://speichergrenze.pvnavigator.de"');
    expect(sg).toContain("SPEICHERGRENZE öffnen");
    expect(sg).toContain("speichergrenze.pvnavigator.de</span>");

    expect(sw).toContain("„Wie viel Geld kann ich mit einem Batteriespeicher sparen?“");
    expect(sw).toContain('href="https://speicherwert.pvnavigator.de"');
    expect(sw).toContain("SPEICHERWERT öffnen");
    expect(sw).toContain("speicherwert.pvnavigator.de</span>");

    // Same structure and status for both: neither tool is ranked below the other.
    for (const markup of [sg, sw]) {
      expect(markup).toContain('class="hm-live">Verfügbar<');
      expect(markup.match(/<h2 /g)?.length).toBe(1);
      expect(markup.match(/class="hm-door-cta"/g)?.length).toBe(1);
    }
    expect(html.match(/<article class="hm-door"/g)?.length).toBe(2);
  });

  it("explains each tool as implemented, including what it leaves out", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(door(html, "speichergrenze")).toContain("wie viel nutzbare Kapazität der Speicher beim Kauf haben sollte");
    const sw = door(html, "speicherwert");
    expect(sw).toContain("kompatible SPEICHERGRENZE-Berechnung");
    expect(sw).toContain("Strompreis");
    expect(sw).toContain("Einspeisevergütung");
    expect(sw).toContain("über 10 und 15 Jahre");
    expect(sw).toContain("verglichen mit derselben PV-Anlage ohne Speicher");

    expect(html).toContain("Technische Speichergrenze und empfohlene Anfangskapazität");
    expect(html).toContain("Finanzieller Nutzen je Speichergröße nach 10 und 15 Jahren");
    expect(html).toContain("Anschaffungs- und Installationskosten");
    expect(html).toContain("Strompreise und Wirtschaftlichkeit");
  });

  it("lists SPEICHERWERT instead of RENDITEGUIDE and introduces Shadow as planned, without a link", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).not.toContain("RENDITEGUIDE");
    expect(html).not.toContain("PVShadow");

    const shadow = html.slice(html.indexOf('aria-labelledby="hm-shadow-title"'));
    expect(shadow).toContain(">Shadow</h3>");
    expect(shadow).toContain("Geplant");
    expect(shadow).toContain("Dachgeometrie und Verschattung");
    expect(shadow.slice(0, shadow.indexOf("</section>"))).not.toContain("href=");
    expect(hrefs(html).some((href) => /shadow/i.test(href))).toBe(false);
    // Shadow comes after both live tools.
    expect(html.indexOf("hm-shadow-title")).toBeGreaterThan(html.indexOf('data-product="speicherwert"'));
  });

  it("links the Methodik and the account", () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(hrefs(html)).toEqual(
      expect.arrayContaining(["https://speichergrenze.pvnavigator.de/methodik", "/konto"]),
    );
  });

  it("follows the configured tool origins outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "http://localhost:3002/");
    const html = renderToStaticMarkup(<HomePage />);
    expect(door(html, "speicherwert")).toContain('href="http://localhost:3002"');
    expect(door(html, "speicherwert")).toContain("localhost:3002</span>");
    expect(door(html, "speichergrenze")).toContain('href="http://localhost:3001"');
  });
});
