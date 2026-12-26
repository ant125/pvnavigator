import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const links = vi.hoisted(() => [] as Array<{ href: string; prefetch: unknown }>);
vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch,
    className,
    children,
  }: {
    href: string;
    prefetch?: unknown;
    className?: string;
    children: React.ReactNode;
  }) => {
    links.push({ href, prefetch });
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  },
}));

import { EXAMPLE_LABEL, EXAMPLE_LIMITATION } from "./example";
import { HOW_IT_WORKS_ID, LandingPage, WORKSPACE_PATH } from "./LandingPage";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/[  ]/g, " ");
const render = () => renderToStaticMarkup(<LandingPage />);

beforeEach(() => {
  links.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("LandingPage", () => {
  it("introduces the product in the hero", () => {
    const html = render();
    const plain = text(html);
    expect(plain).toContain("Wirtschaftliche Speicheranalyse");
    expect(html).toMatch(/<h1[^>]*>Was bringt Ihnen Ihr Batteriespeicher\?<\/h1>/);
    expect(plain).toContain("Wie viel Geld können Sie sparen? Und lohnt sich ein größerer Speicher?");
    expect(plain).toContain(
      "SPEICHERWERT berechnet den finanziellen Nutzen verschiedener Speichergrößen über 10 und 15 Jahre – individuell für Ihre PV-Anlage und Ihren Stromverbrauch.",
    );
    expect(plain).toContain("Herstellerunabhängig · Individuell · Transparent");
    // The former price-limit headline now only appears as the approved SPEICHERWERT panel question.
    expect(html.match(/Was darf Ihr Batteriespeicher kosten\?/g)).toHaveLength(1);
  });

  it("leads the primary action to the calculation workspace and the secondary one to the explanation", () => {
    const html = render();
    expect(WORKSPACE_PATH).toBe("/berechnung");
    // Hero and final call to action: the same entry, never prefetched (the workspace reads the session).
    expect(links).toEqual([
      { href: "/berechnung", prefetch: false },
      { href: "/berechnung", prefetch: false },
    ]);
    expect(html).toMatch(/<a href="\/berechnung" class="[^"]*bg-accent [^"]*">Berechnung starten<\/a>/);
    expect(html).toContain(`href="#${HOW_IT_WORKS_ID}"`);
    expect(html).toContain(`<section id="${HOW_IT_WORKS_ID}"`);
    expect(html).toContain("So funktioniert es");
  });

  it("shows the interactive example with its default selection, disclosure and limitation", () => {
    const html = render();
    const plain = text(html);
    expect(plain).toContain("Beispiel einer Auswertung");
    expect(plain).toContain("Nutzbare Kapazität");
    expect(plain).toContain("8 kWh");
    expect(plain).toContain("In 10 Jahren 4 800 €");
    expect(plain).toContain("In 15 Jahren 7 500 €");
    expect(plain).toContain("Was bringt 1 kWh mehr?");
    expect(plain).toContain("+300 €");
    expect(plain).toContain("+450 €");
    expect(plain).toContain(EXAMPLE_LABEL);
    expect(EXAMPLE_LABEL).toBe("Illustrative Beispielwerte. Keine individuelle Berechnung.");
    expect(plain).toContain(EXAMPLE_LIMITATION);
    expect(EXAMPLE_LIMITATION).toBe(
      "Ohne Abzinsung und ohne Abzug der Anschaffungs-, Installations- und Wartungskosten.",
    );
    // The previous offer-price comparison is gone.
    // Stale wording of the former hero concept; the FAQ below legitimately uses some of these words.
    const aboveFaq = plain.slice(0, plain.indexOf("Häufig gestellte Fragen"));
    for (const old of ["Beispielpreis", "Differenz", "Angebot"]) expect(aboveFaq).not.toContain(old);
  });

  it("uses the implemented terminology only", () => {
    const plain = text(render());
    expect(plain).toContain("Kumulierter Speichernutzen");
    // The model has no discounting and no purchase costs, so no break-even or guarantee terms.
    for (const term of ["Preisgrenze", "Barwert", "Break-even", "Amortisation", "Rendite", "garantiert", "Gewinn"]) {
      expect(plain).not.toContain(term);
    }
  });

  it("explains how SPEICHERGRENZE and SPEICHERWERT work together", () => {
    const html = render();
    const plain = text(html);
    expect(plain).toContain("Zwei Analysen. Eine Entscheidung.");
    expect(plain).toContain("Von der Energie zur Wirtschaftlichkeit.");
    // The product name is the panel heading, not a small label.
    expect(html).toMatch(/<h3 id="landing-panel-physics"[^>]*>.*SPEICHERGRENZE<\/span><\/h3>/);
    expect(html).toMatch(/<h3 id="landing-panel-economics"[^>]*>.*SPEICHERWERT<\/span><\/h3>/);
    expect(plain).toContain("01 / SPEICHERGRENZE");
    expect(plain).toContain("02 / SPEICHERWERT");
    expect(plain).toContain("Physikalische Analyse");
    expect(plain).toContain("Wirtschaftliche Analyse");
    expect(plain).toContain("Wie groß sollte Ihr Batteriespeicher sein?");
    expect(plain).toContain("Was darf Ihr Batteriespeicher kosten?");
    const panels = plain.slice(plain.indexOf("01 / SPEICHERGRENZE"));
    expect(panels.indexOf("SPEICHERGRENZE")).toBeLessThan(panels.indexOf("kWh"));
    expect(panels.indexOf("02 / SPEICHERWERT")).toBeLessThan(panels.indexOf("EUR"));
    // One connector label, one explanatory sentence, no repeated flow strip.
    expect(html.match(/Berechnungsgrundlage/g)).toHaveLength(1);
    expect(html).not.toContain("Simulationsergebnisse");
    expect(plain).toContain(
      "SPEICHERWERT nutzt die Anlagen- und Verbrauchsdaten Ihrer SPEICHERGRENZE-Berechnung als Grundlage für die langfristige wirtschaftliche Bewertung.",
    );
    expect(plain).toContain(
      "Eine gemeinsame Datengrundlage. Keine doppelte Dateneingabe bei Verwendung einer gespeicherten Berechnung.",
    );
  });

  it("is public: static content without session, account or saved-calculation data", () => {
    const html = render();
    // No link out of the page except the workspace (hero and final call to action) and the in-page anchor.
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]).sort()).toEqual([`#${HOW_IT_WORKS_ID}`, "/berechnung", "/berechnung"]);
    expect(html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    expect(text(html)).not.toMatch(/Mein Konto|Abmelden|Teststraße/);
  });

  it("adds the stored-solar value section directly after the relationship section", () => {
    const html = render();
    const plain = text(html);
    const relationship = plain.indexOf("Von der Energie zur Wirtschaftlichkeit.");
    const value = plain.indexOf("Die Wirtschaftlichkeit Ihres Speichers");
    expect(relationship).toBeGreaterThan(0);
    expect(value).toBeGreaterThan(plain.indexOf("Eine gemeinsame Datengrundlage."));
    expect(html).toMatch(/<h2 id="landing-value-title"[^>]*>Was ist gespeicherter Solarstrom wert\?<\/h2>/);
    expect(plain).toContain("Überschüssigen Solarstrom können Sie ins Netz einspeisen oder speichern und später selbst verbrauchen.");
    expect(plain).toContain("Weniger Strom kaufen. Mehr Solarstrom selbst nutzen.");
    expect(plain).toContain("Gespeicherter Solarstrom ersetzt Strom, den Sie sonst aus dem Netz beziehen müssten.");
    expect(plain).toContain("Der finanzielle Nutzen ergibt sich aus den eingesparten Stromkosten abzüglich der entgangenen Einspeisevergütung.");
    expect(plain).not.toContain("Der finanzielle Nutzen ist der vermiedene Strombezug");
    expect(plain).toContain("für jede untersuchte Speichergröße über 10 und 15 Jahre – mit Strompreisentwicklung und Batteriealterung.");
    expect(plain).toContain("Verglichen wird stets dieselbe PV-Anlage mit und ohne Speicher.");
    expect(plain).toContain("wird dem Speicher nicht zugerechnet");
    // Exactly one interactive example per concept; hero example untouched.
    expect(html.match(/<figure/g)).toHaveLength(2);
  });

  it("explains how the physical results become the 10- and 15-year benefit, matching the implementation", () => {
    const html = render();
    const plain = text(html);
    const block = plain.slice(plain.indexOf("So entsteht Ihr Speicherwert."));
    expect(html).toMatch(/<h3[^>]*>So entsteht Ihr Speicherwert\.<\/h3>/);
    expect(plain.indexOf("So entsteht Ihr Speicherwert.")).toBeGreaterThan(plain.indexOf("Weniger Strom kaufen."));
    // Data taken over: the saved calculation's inputs, 28 sizes 3–30 kWh in 1 kWh steps (DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH).
    expect(block).toContain("übernimmt die Angaben Ihrer gespeicherten SPEICHERGRENZE-Berechnung");
    expect(block).toContain("jede Speichergröße über 15 Betriebsjahre – jeweils im Vergleich zur Anlage ohne Batteriespeicher");
    // Scope metrics, read from the simulation's own constants: 28 capacities 3–30 kWh (1 kWh steps), 15 weather years 2006–2020, 10/15 operating years.
    expect(block).toMatch(/3–30 kWh Speichergrößen in 1-kWh-Schritten/);
    expect(block).toMatch(/28 Speichergrößen untersucht, dazu die Referenz ohne Speicher/);
    expect(block).toMatch(/15 Wetterjahre historische Wetterdaten 2006–2020/);
    expect(block).toMatch(/10 und 15 Betriebsjahre Auswertung des kumulierten Nutzens/);
    expect(block).toContain("Jedes Betriebsjahr wird mit allen 15 Wetterjahren simuliert; der Jahresnutzen ist deren Mittelwert.");
    // Only two flows enter the economics (BenefitLedger: avoidedImportKwh, lostExportKwh); self-consumption is not a separate input.
    expect(block).toContain("SPEICHERGRENZE zeigt unter anderem den Eigenverbrauch; für den Nutzen zählen nur diese zwei Größen.");
    expect(block).toContain("Netzbezug: vermiedener Strombezug aus dem Netz");
    expect(block).toContain("Netzeinspeisung: entgangene Einspeisung ins Netz");
    expect(block).toContain("nicht noch einmal abgezogen");
    // User inputs versus model assumptions.
    expect(block).toMatch(/Ihre Angaben.*Strompreis im 1\. Jahr \(brutto, ohne Grundpreis\).*Einspeisevergütung \(über 15 Jahre konstant\).*Modellannahmen/);
    expect(block).toContain("Strompreissteigerung: 2 % pro Jahr (Standard); 1 % und 3 % zum Vergleich");
    expect(block).toContain("sinkt linear auf 80 % nach 10 und 70 % nach 15 Jahren");
    expect(block).toContain("Szenarien, keine Prognosen.");
    expect(block).toContain(
      "Die angenommene Restkapazität von 70 % nach 15 Jahren ist eine Extrapolation, keine Herstellergarantie.",
    );
    // Calculation and accumulation.
    expect(block).toContain("Vermiedener Netzbezug × Strompreis − entgangene Einspeisung × Einspeisevergütung");
    expect(block).toContain("kumulierten Nutzen nach 10 und 15 Jahren addiert");
    expect(block).toContain("Ohne Anschaffungs-, Installations- und Wartungskosten, ohne Abzinsung.");
    // No second relationship panel, no second calculator, no hero figures repeated.
    expect(html.match(/landing-panel-physics/g)).toHaveLength(2);
    expect(html.match(/<figure/g)).toHaveLength(2);
    expect(block).not.toMatch(/\d[\d  ]*€/);
  });

  it("distributes the economic section into two connected columns: today on the left, explanation and time development on the right", () => {
    const html = render();
    const plain = text(html);
    const today = plain.indexOf("Beispiel: 1 kWh überschüssiger Solarstrom");
    const headline = plain.indexOf("Weniger Strom kaufen. Mehr Solarstrom selbst nutzen.");
    const timeline = plain.indexOf("Derselbe Nutzen im Zeitverlauf");
    const how = plain.indexOf("So entsteht Ihr Speicherwert.");
    // Reading order (also the mobile order): today's card, explanation, time development, then the method block.
    expect(today).toBeGreaterThan(0);
    expect(headline).toBeGreaterThan(today);
    expect(timeline).toBeGreaterThan(headline);
    expect(how).toBeGreaterThan(timeline);
    const left = plain.slice(today, headline);
    const right = plain.slice(headline, how);
    // Left: both prices, the two paths and today's equation; no growth control, no timeline.
    for (const term of ["Strompreis", "Einspeisevergütung", "Speicherverluste", "Vermiedene Stromkosten", "Entgangene Einspeisevergütung", "Zusätzlicher finanzieller Nutzen"]) {
      expect(left).toContain(term);
    }
    expect(left).not.toContain("Strompreissteigerung pro Jahr");
    expect(left).not.toContain("Jahr 15");
    // Right: explanation, growth control and the four time points.
    expect(right).toContain("Strompreissteigerung pro Jahr");
    for (const label of ["Heute", "Jahr 5", "Jahr 10", "Jahr 15"]) expect(right).toContain(label);
    expect(right).toContain("Steigt der Strompreis, ersetzt dieselbe gespeicherte kWh teureren Netzstrom.");
    expect(right).toContain("Das sind keine Gesamtersparnisse über 10 oder 15 Jahre.");
    // Limitations sit with the content they qualify.
    expect(left).toContain("Vereinfachtes Modellbeispiel. Keine individuelle Berechnung. Ohne Investitionskosten.");
    expect(left).toContain("7,70 ct/kWh ist ein Beispielwert");
    expect(right).toContain("Ohne Batteriealterung und Investitionskosten.");
    // One input state: each price field exists exactly once, in the left card.
    expect(html.match(/id="stored-solar-purchase"/g)).toHaveLength(1);
    expect(html.match(/id="stored-solar-feedin"/g)).toHaveLength(1);
    expect(html.match(/name="stored-solar-growth"/g)).toHaveLength(3);
  });

  it("ends with the FAQ and the final call to action, in that order, after the method block", () => {
    const html = render();
    const plain = text(html);
    const how = plain.indexOf("So entsteht Ihr Speicherwert.");
    const faqEyebrow = plain.indexOf("Häufig gestellte Fragen");
    const faqTitle = plain.indexOf("Was Sie vor dem Speicherkauf wissen sollten.");
    const faqLast = plain.indexOf("Was passiert mit der Wirtschaftlichkeit, wenn mein Speicher altert?");
    const ctaEyebrow = plain.indexOf("Ihre Anlage. Ihre Entscheidung.");
    expect(how).toBeGreaterThan(0);
    expect(faqEyebrow).toBeGreaterThan(plain.indexOf("ohne Abzinsung.", how));
    expect(faqTitle).toBeGreaterThan(faqEyebrow);
    expect(faqLast).toBeGreaterThan(faqTitle);
    expect(ctaEyebrow).toBeGreaterThan(faqLast);
    // Nothing follows the call to action but its own content.
    expect(plain.slice(ctaEyebrow)).toMatch(
      /^Ihre Anlage\. Ihre Entscheidung\. Finden Sie heraus, was Ihr Batteriespeicher wert ist\. Vergleichen Sie verschiedene Speichergrößen und treffen Sie Ihre Kaufentscheidung auf Grundlage einer individuellen technischen und wirtschaftlichen Analyse\. Berechnung starten Herstellerunabhängig · Individuell · Transparent $/,
    );
    // Top-level sections in page order: hero, relationship, value, FAQ, call to action.
    expect([...html.matchAll(/<section [^>]*aria-labelledby="(landing-[a-z-]+)"/g)].map((m) => m[1])).toEqual([
      "landing-title",
      "landing-flow-title",
      "landing-value-title",
      "landing-faq-title",
      "landing-cta-title",
    ]);
  });

  it("final call to action starts the calculation like the hero and offers no methodology link yet", () => {
    const html = render();
    const cta = html.slice(html.indexOf('<section aria-labelledby="landing-cta-title"'));
    expect(cta).toMatch(/<h2 id="landing-cta-title"[^>]*>Finden Sie heraus, was Ihr Batteriespeicher wert ist\.<\/h2>/);
    // Same destination and primary button design as the hero; no prefetch (the workspace reads the session).
    expect([...cta.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([WORKSPACE_PATH]);
    expect(cta).toMatch(/<a href="\/berechnung" class="[^"]*bg-accent [^"]*">Berechnung starten<\/a>/);
    expect(links.at(-1)).toEqual({ href: "/berechnung", prefetch: false });
    expect(text(cta)).toContain("Herstellerunabhängig · Individuell · Transparent");
    // The public SPEICHERWERT methodology does not exist yet; the Methodik page is physical only.
    expect(text(cta)).not.toContain("Methodik");
    expect(html).not.toContain("Zur Methodik");
  });
});
