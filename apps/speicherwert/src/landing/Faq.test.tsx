import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Faq } from "./Faq";
import { FAQ_EYEBROW, FAQ_TITLE, faqItems } from "./faqContent";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/[  ]/g, " ");
const html = renderToStaticMarkup(<Faq />);
const plain = text(html);
const items = faqItems();
const answerOf = (id: string) => items.find((i) => i.id === id)!.answer.join(" ");

const QUESTIONS = [
  "Lohnt sich ein Batteriespeicher für meine PV-Anlage überhaupt?",
  "Wie viel Geld kann ich mit einem Batteriespeicher sparen?",
  "5, 10 oder 15 kWh – welche Speichergröße lohnt sich finanziell?",
  "Was darf mein Batteriespeicher kosten, damit er sich lohnt?",
  "Lohnt es sich, meinen vorhandenen Batteriespeicher zu erweitern?",
  "Lohnt sich ein Batteriespeicher mit Wärmepumpe und Elektroauto?",
  "Ist es günstiger, Solarstrom einzuspeisen oder selbst zu speichern?",
  "Was passiert mit der Wirtschaftlichkeit, wenn mein Speicher altert?",
];

describe("FAQ", () => {
  it("has the specified eyebrow, headline and exactly the eight questions in order", () => {
    expect(FAQ_EYEBROW).toBe("Häufig gestellte Fragen");
    expect(html).toMatch(/<h2 id="landing-faq-title"[^>]*>Was Sie vor dem Speicherkauf wissen sollten\.<\/h2>/);
    expect(FAQ_TITLE).toBe("Was Sie vor dem Speicherkauf wissen sollten.");
    expect(items.map((i) => i.question)).toEqual(QUESTIONS);
    const summaries = [...html.matchAll(/<summary[^>]*>(.*?)<\/summary>/g)].map((m) => text(m[1]).trim());
    expect(summaries).toEqual(QUESTIONS);
    expect(new Set(items.map((i) => i.id)).size).toBe(8);
  });

  it("is an accessible accordion of native disclosure elements, all collapsed", () => {
    expect(html.match(/<details/g)).toHaveLength(8);
    expect(html).not.toMatch(/<details[^>]*\bopen\b/);
    // Native <details>/<summary>: Enter/Space, the expanded state for assistive technology and find-in-page come from the browser.
    expect(html.match(/<summary/g)).toHaveLength(8);
    expect(html).toContain('aria-labelledby="landing-faq-title"');
    // The plus/minus indicator is decorative; the question text is the accessible name.
    expect(html.match(/<span aria-hidden="true" class="relative/g)).toHaveLength(8);
    expect(html).toContain("group-open:hidden");
    // Thin separators between the questions.
    expect(html.match(/<details[^>]*class="[^"]*border-b border-line/g)).toHaveLength(8);
    // No scripted disclosure: no buttons, no aria-expanded/aria-controls to keep in sync, nothing hidden.
    expect(html).not.toMatch(/<button|aria-expanded|aria-controls|(?<![-\w])hidden=|display:\s*none/);
  });

  it("serves every answer completely in the server-rendered HTML, collapsed or not", () => {
    for (const item of items) {
      expect(item.answer.length).toBeGreaterThan(0);
      for (const paragraph of item.answer) expect(plain).toContain(paragraph);
    }
    // Answers sit inside their <details>, after their question, and are not marked hidden.
    for (const item of items) {
      const block = html.match(new RegExp(`<details id="faq-${item.id}"[\\s\\S]*?</details>`))?.[0] ?? "";
      expect(block).toContain(item.question);
      expect(text(block)).toContain(item.answer[0]);
    }
  });

  it("answers match the verified model and product capabilities", () => {
    // Q1/Q2: benefit against the same system without storage, before investment costs, 10 and 15 years.
    expect(answerOf("lohnt-sich-ein-speicher")).toContain("gegenüber derselben PV-Anlage ohne Speicher");
    expect(answerOf("wie-viel-sparen")).toContain("kumulierten finanziellen Nutzen über 10 und 15 Jahre vor Investitionskosten");
    expect(answerOf("wie-viel-sparen")).toContain("von den eingesparten Stromkosten muss jedoch die entgangene Einspeisevergütung abgezogen werden".replace(/^v/, "V"));
    // Q3: 28 usable capacities, 3–30 kWh, 1 kWh steps (DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH).
    expect(answerOf("welche-speichergroesse")).toContain("28 Speichergrößen von 3 bis 30 kWh in 1-kWh-Schritten");
    expect(answerOf("welche-speichergroesse")).toContain("nicht automatisch einen entsprechend höheren finanziellen Nutzen");
    // Q4: orientation only; investment, installation, maintenance and discounting are not included.
    expect(answerOf("was-darf-er-kosten")).toContain("dient Ihnen dabei als Orientierung");
    expect(answerOf("was-darf-er-kosten")).toContain(
      "Anschaffungs-, Installations- und Wartungskosten sowie eine Abzinsung sind im berechneten Nutzen nicht berücksichtigt.",
    );
    // Q5: capacity comparison of new batteries, not a retrofit simulation.
    const retrofit = answerOf("speicher-erweitern");
    expect(retrofit).toContain("Die Differenz dient als Orientierung");
    expect(retrofit).toContain("rechnet jede Speichergröße als neuen Speicher");
    expect(retrofit).toContain("Zustand und das Alter Ihres vorhandenen Batteriespeichers werden bei diesem Kapazitätsvergleich nicht individuell berücksichtigt");
    expect(retrofit).toContain("technische Machbarkeit einer Erweiterung wird nicht geprüft");
    // Q6: measured heat-pump reference profiles, modelled EV home charging, scaled; not the user's own devices.
    const hpEv = answerOf("waermepumpe-und-elektroauto");
    expect(hpEv).toContain("Nicht automatisch.");
    expect(hpEv).toContain("gemessene Referenzprofile");
    expect(hpEv).toContain("modelliertes Heimladeprofil");
    expect(hpEv).toContain("keine Messwerte Ihrer eigenen Geräte");
    // Q7: storing versus the purchase decision.
    const choice = answerOf("einspeisen-oder-speichern");
    expect(choice).toContain("vermiedenen Stromkosten, die entgangene Einspeisevergütung und die Speicherverluste");
    expect(choice).toContain("Ob sich die Anschaffung eines Batteriespeichers insgesamt lohnt, hängt außerdem von seinen Kosten und seiner tatsächlichen Nutzung ab.");
    // Q8: linear ageing 80 % / 70 %, price growth scenarios 1/2/3 %, model assumptions, extrapolation.
    const ageing = answerOf("alterung");
    expect(ageing).toContain("linear sinkenden Kapazität auf 80 % nach 10 Jahren und 70 % nach 15 Jahren");
    expect(ageing).toContain("1 %, 2 % oder 3 % pro Jahr, als Szenarien und nicht als Prognose");
    expect(ageing).toContain("Modellannahmen, keine Herstellergarantie");
    expect(ageing).toContain("Die angenommene Restkapazität von 70 % nach 15 Jahren ist eine Extrapolation.");
  });

  it("does not claim capabilities the model does not have", () => {
    const all = items.flatMap((i) => [i.question, ...i.answer]).join(" ");
    for (const claim of [
      "Rendite",
      "Gewinn",
      "Amortisation",
      "Preisgrenze",
      "Höchstpreis",
      "Barwert",
      "dynamisch",
      "Arbitrage",
      "Netzladung",
      "Notstrom",
      "Ersatzstrom",
      "Hersteller-spezifisch",
      "kompatibel",
      "garantiert",
      "Prognose für",
      "amortisier",
    ]) {
      expect(all, claim).not.toContain(claim);
    }
    // Guarantees only appear negated.
    for (const match of all.matchAll(/[^.]*Garantie[^.]*\./g)) expect(match[0]).toMatch(/keine Herstellergarantie/);
    // The benefit is never called a profit or a purchase price limit.
    expect(all).not.toMatch(/\bverdien|Einnahmen|Nettonutzen|lohnt sich garantiert/);
  });

  it("is written in the formal Sie form", () => {
    const all = items.flatMap((i) => [i.question, ...i.answer]).join(" ");
    expect(all).toMatch(/\bSie\b|\bIhr/);
    expect(all).not.toMatch(/\b(du|dich|dir|dein\w*|euch|euer\w*)\b/i);
  });
});
