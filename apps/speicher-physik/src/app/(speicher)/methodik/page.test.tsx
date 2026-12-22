import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/methodik",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { METHODIK_ARTICLES } from "@/lib/methodik/catalog";
import { METHODIK_LANDING_SECTIONS, METHODIK_STEPS } from "@/lib/methodik/landing";

import MethodikIndexPage from "./page";
import ReferenzPage from "./referenz/page";

/** Public anchors of the landing page. Existing links depend on them. */
const PUBLIC_ANCHORS = [
  "historische-wetterdaten-statt-eines-pauschalen-jahresertrags",
  "simulation-in-15-minuten-schritten",
  "vergleich-unterschiedlicher-speichergroessen",
  "physikalische-simulation-des-batteriespeichers",
  "haushaltsverbrauch-waermepumpe-und-elektroauto",
  "haushaltsstrom",
  "waermepumpe",
  "elektroauto",
  "pv-ueberschussladen-mit-bedarfsabsicherung",
  "technische-speichergrenze-und-empfohlene-anfangskapazitaet",
  "robustheitsanalyse-mit-realen-haushaltsprofilen",
  "umfang-einer-berechnung",
  "transparenz-und-grenzen-des-modells",
  "dokumentierte-verfahren",
];

const count = (html: string, part: string) => html.split(part).length - 1;

describe("Methodik landing page", () => {
  let html = "";
  let referenz = "";

  beforeAll(() => {
    html = renderToStaticMarkup(<MethodikIndexPage />);
    referenz = renderToStaticMarkup(<ReferenzPage />);
  });

  it("keeps every public section anchor exactly once", () => {
    for (const id of PUBLIC_ANCHORS) {
      expect(count(html, ` id="${id}"`), id).toBe(1);
    }
  });

  it("names both results in the opening, before the steps and sections", () => {
    const opening = html.slice(html.indexOf("<h1"), html.indexOf('id="rechenweg"'));
    expect(opening).toContain("Wie SPEICHERGRENZE rechnet");
    expect(opening).toContain("technische Speichergrenze");
    expect(opening).toContain("empfohlene Anfangskapazität");
  });

  it("lists every section in the table of contents, in page order", () => {
    const h2Ids = [...html.matchAll(/<h2 id="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((id) => id !== "rechenweg");
    expect(METHODIK_LANDING_SECTIONS.map((section) => section.id)).toEqual(h2Ids);
    for (const { id } of METHODIK_LANDING_SECTIONS) {
      expect(html).toContain(`data-toc-id="${id}"`);
    }
  });

  it("links the steps to sections of this page and to existing documents", () => {
    for (const step of METHODIK_STEPS) {
      expect(html).toContain(`href="#${step.sectionId}"`);
      expect(html).toContain(`id="${step.sectionId}"`);
      for (const { href } of step.links) {
        expect(html).toContain(`href="${href}"`);
        const [path, anchor] = href.split("#");
        if (path === "/methodik/referenz") {
          expect(count(referenz, ` id="${anchor}"`), href).toBe(1);
        }
      }
    }
    expect(html).toContain('href="/methodik/referenz"');
    for (const { slug } of METHODIK_ARTICLES) {
      const intro = html.slice(0, html.indexOf("methodik-landing-body"));
      expect(intro.slice(intro.indexOf("methodik-intro"))).toContain(
        `href="/methodik/${slug}"`
      );
    }
  });

  it("shows the methodology figures with the step they belong to", () => {
    const figures = METHODIK_STEPS.map((step) => step.figure.value);
    expect(figures).toEqual(["15", "35.040", "29", "≥ 250", "27"]);
  });
});
