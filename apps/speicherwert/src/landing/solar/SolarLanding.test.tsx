import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const links = vi.hoisted(() => [] as Array<{ href: string; prefetch: unknown }>);
vi.mock("next/link", () => ({
  default: ({ href, prefetch, className, children }: { href: string; prefetch?: unknown; className?: string; children: React.ReactNode }) => {
    links.push({ href, prefetch });
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  },
}));
// The account block reads the session (async server component); it has its own test.
vi.mock("./AccountActions", () => ({ AccountActions: () => <span data-account-slot="" /> }));

import { getHubOrigin, getMethodikUrl } from "@pv-auth/session";

import { modelScope } from "../modelFacts";
import { PLANNING_KWH, headlineAmounts, signed } from "./reference";
import { SolarLanding } from "./SolarLanding";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/[  ]/g, " ");
const render = () => renderToStaticMarkup(<SolarLanding />);
const section = (html: string, id: string) => {
  const start = html.indexOf(`id="${id}"`);
  expect(start, id).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</section>", start));
};

beforeEach(() => {
  links.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("SolarLanding", () => {
  it("shows the approved headline, section anchors and model-bound statistics", () => {
    const html = render();
    const plain = text(html);
    const scope = modelScope();
    expect(text(html.match(/<h1[^>]*>.*?<\/h1>/)![0]).trim()).toBe("Was bringt Ihnen Ihr Batteriespeicher?");
    for (const id of ["demo", "ablauf", "methodik", "angebote", "fragen", "so-funktioniert-es"]) expect(html).toContain(`id="${id}"`);
    expect(plain).toContain(`${scope.sizeCount} Speichergrößen von ${scope.minKwh} bis ${scope.maxKwh} kWh`);
    expect(plain).toContain(`${scope.firstWeatherYear}–${scope.lastWeatherYear}`);
    expect(plain).toContain("Herstellerunabhängig · Individuell · Transparent");
  });

  it("leads every calculation entry to /berechnung without prefetch (the workspace reads the session)", () => {
    const html = render();
    expect(links.length).toBeGreaterThanOrEqual(4); // menu entry, header action, hero, final call to action
    expect(new Set(links.map((l) => `${l.href}|${l.prefetch}`))).toEqual(new Set(["/berechnung|false"]));
    expect(html).not.toMatch(/href="https?:\/\/speicherwert\./);
  });

  it("has no Methodik entry in the header (desktop and mobile); the Methodik stays in its section and the footer", () => {
    const html = render();
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(header).not.toContain("#methodik");
    expect(text(header)).not.toContain("Methodik");
    expect(["#demo", "#ablauf", "#angebote", "#fragen"].every((href) => header.includes(`href="${href}"`))).toBe(true);
    expect(html).toContain('id="methodik"');
    expect(html).toContain(`href="${getMethodikUrl()}"`);
  });

  it("uses the shared Hub and Methodik links in the footer, in the shared order", () => {
    const html = render();
    const footer = html.slice(html.indexOf("<footer"));
    const hub = getHubOrigin();
    expect([...footer.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]])).toEqual([
      ["PVNAVIGATOR_", hub],
      ["Methodik", getMethodikUrl()],
      ["Feedback geben", `${hub}/feedback`],
      ["Kontakt", `${hub}/kontakt`],
      ["Impressum", `${hub}/impressum`],
      ["Datenschutz", `${hub}/datenschutz`],
    ]);
    expect(html).toContain(`href="${getMethodikUrl()}"`);
  });

  it("takes the account block from the real session component (two slots: mobile menu and desktop dropdown)", () => {
    const html = render();
    expect(html.match(/data-account-slot/g)).toHaveLength(2);
    expect(html).not.toMatch(/Vorschau · Kontofunktionen inaktiv|konto=angemeldet/);
  });

  it("names the brand with the underscore for assistive technology", () => {
    expect(render()).toContain('aria-label="SPEICHERWERT, ein Produkt von PVNAVIGATOR_ – zum Seitenanfang"');
  });

  it("renders the hero as typography only: approved copy and actions, no image, poster or 3D scene", () => {
    const html = render();
    const hero = html.slice(html.indexOf('aria-labelledby="solar-title"'), html.indexOf('id="demo"'));
    expect(text(hero)).toContain("Wirtschaftliche Speicheranalyse");
    expect(text(hero)).toContain("Was bringt Ihnen Ihr Batteriespeicher?");
    expect(text(hero)).toContain("Wie viel Geld können Sie sparen? Und lohnt sich ein größerer Speicher?");
    expect(text(hero)).toContain("SPEICHERWERT berechnet den finanziellen Nutzen verschiedener Speichergrößen über 10 und 15 Jahre – individuell für Ihre PV-Anlage und Ihren Stromverbrauch.");
    expect(text(hero)).toContain("Produktdemo ausprobieren");
    expect(text(hero)).toContain("Berechnung starten");
    expect(text(hero)).toContain("Herstellerunabhängig · Individuell · Transparent");
    expect(hero).not.toMatch(/<img|<canvas|<video|<picture/);
    expect(hero.match(/<svg/g)).toHaveLength(2); // only the arrow icons of the two actions
    expect(html).not.toContain("spwert-zahle");
    expect(html).not.toContain("Batteriespeicher mit Wechselrichter");
  });

  it("labels the demo and the process values as a reference simulation of an anonymous example system", () => {
    const html = render();
    const demo = section(html, "demo");
    expect(text(demo)).toContain("Beispielanalyse mit Referenzdaten");
    expect(text(demo)).toContain("Referenzsimulation einer anonymen Beispielanlage.");
    expect(text(demo)).toContain("Keine individuelle Berechnung.");
    expect(html).not.toMatch(/Illustrative Beispiel|illustrativ|Originalwerte|Anonymisierte Beispielanalyse|aus der gezeigten Analyse/);
    expect(text(html)).toContain("Referenzsimulation einer anonymen Beispielanlage. Das Diagramm zeigt einen einzelnen simulierten Tag");
    expect(text(html)).toContain("Die Beträge rechts stammen nicht aus diesem Tag");
  });

  it("shows the same reference headline in the demo and in the process animation", () => {
    const html = render();
    const headline = headlineAmounts();
    const demo = text(section(html, "demo"));
    const k10 = signed(headline[10].benefit);
    const k15 = signed(headline[15].benefit);
    expect(demo).toContain(k10);
    expect(demo).toContain(k15);
    // The process panel is outside the demo section: count both values in the whole page.
    expect(text(html).split(k10).length - 1).toBeGreaterThanOrEqual(2);
    expect(text(html).split(k15).length - 1).toBeGreaterThanOrEqual(2);
    expect(demo).toContain(`${PLANNING_KWH} kWh`);
  });

  it("draws the process chart as inline SVG from the stored day, not as an image", () => {
    const html = render();
    expect(html).not.toContain("speichergrenze-ablauf.webp");
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Diagramm eines simulierten Tages/);
    expect((html.match(/<rect/g) ?? []).length).toBeGreaterThan(10);
  });

  it("shows the educational example (variant B) with the stored-solar amounts", () => {
    const plain = text(render());
    expect(plain).toContain("Beispiel: 1 kWh überschüssiger Solarstrom");
    expect(plain).toContain("28,8 ct");
    expect(plain).toContain("7,7 ct");
    expect(plain).toContain("+21,1 ct");
    expect(plain).toContain("Vereinfachtes Modellbeispiel. Keine individuelle Berechnung. Ohne Investitionskosten.");
    expect(plain).toContain("Beispielwert, Stand 26.12.2026");
  });

  it("presents the preliminary prices as planned and keeps every purchase control disabled", () => {
    const html = render();
    const offers = section(html, "angebote");
    const plain = text(offers);
    expect(plain).toContain("6,99 € Einmalzahlung · Endpreis");
    expect(plain).toContain("24,90 €");
    expect(plain).toContain("44,90 €");
    expect(plain).toContain("15 Kundenprojekte pro Monat");
    expect(plain).toContain("50 Kundenprojekte pro Monat");
    expect(plain.match(/pro Monat · netto/g)).toHaveLength(2);
    expect(plain).toContain("Vorläufiges Preiskonzept. Alle gezeigten Angebote sind geplant und noch nicht buchbar.");
    expect(plain).toContain("Geplanter Leistungsumfang");
    expect(plain).toContain("Individuelle Analyse inklusive geplantem PDF-Bericht.");
    expect(plain).toContain("Professioneller PDF-Bericht (geplant)");
    expect(plain).not.toContain("Das erhalten Sie");
    const buttons = [...offers.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(3);
    for (const button of buttons) expect(button).toContain("disabled");
    expect(plain.match(/Demnächst verfügbar/g)).toHaveLength(3);
    expect(offers).not.toMatch(/<form|<a [^>]*href="(?!#)/);
  });

  it("contains all eight FAQ entries, collapsed natively, and the final call to action", () => {
    const html = render();
    const faq = section(html, "fragen");
    expect(faq.match(/<details/g)).toHaveLength(8);
    expect(faq).not.toMatch(/<details[^>]*\bopen\b/);
    expect(text(html)).toContain("Finden Sie heraus, was Ihr Batteriespeicher wert ist.");
  });

  it("carries no development-only variant selector or archived concept", () => {
    const html = render();
    expect(html).not.toMatch(/konzept-0|data-view=|Preisband|Energiepfade|Energie wird zu Wert/);
  });
});
