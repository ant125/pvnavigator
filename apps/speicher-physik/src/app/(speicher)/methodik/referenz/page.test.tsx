import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/methodik/referenz",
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

import ReferenzPage from "./page";

describe("Referenz page", () => {
  it("publishes Kennzahlen, Formeln, Fachbegriffe, Einheiten and Quellen", () => {
    const html = renderToStaticMarkup(<ReferenzPage />);

    expect(html).toContain('id="kennzahlen"');
    expect(html).toContain('id="pv-jahresertrag"');
    expect(html).toContain('id="technische-speichergrenze"');
    expect(html).toContain('id="empfohlene-anfangskapazitaet"');
    expect(html).toContain('id="formeln"');
    expect(html).toContain('id="f-01"');
    expect(html).toContain('id="f-09"');
    expect(html).toContain('id="f-12"');
    expect(html).toContain('id="f-05-2"');
    expect(html).toContain('id="batterie-intervall-demo"');
    expect(html).toContain("730 Stunden");
    expect(html).toContain("Ausgangswerte zurücksetzen");
    expect(html).toContain('id="fachbegriffe"');
    expect(html).toContain('id="glossar-a"');
    expect(html).toContain('id="fb-soc"');
    expect(html).toContain('id="fb-c250"');
    expect(html).toContain("Glossarsuche");
    expect(html).toContain('id="einheiten"');
    expect(html).toContain('id="einheiten-kw-kwp-kwh"');
    expect(html).toContain("Prozentpunkte");
    expect(html).toContain('id="quellen-und-literatur"');

    expect(html).toContain('href="#quelle-1"');
    expect(html).toContain('id="quelle-1"');
    expect(html).toContain('id="quelle-7"');
    expect(html).toContain('id="quelle-8"');
    expect(html).toContain('id="quelle-9"');
    expect(html).toContain('id="quelle-12"');
    expect(html).toContain('id="cite-pv-jahresertrag"');
    expect(html).toContain('href="#cite-pv-jahresertrag"');
    expect(html).toContain('id="cite-f-10-bdew"');
    expect(html).toContain('id="cite-einheiten-bipm"');

    expect(html).toContain("/methodik/haushaltslastprofil-h25");
    expect(html).toContain("/methodik/elektroauto-ladeprofil");
    expect(html).toContain("Batteriemodell");
    expect(html).toContain("1.2.0");
    expect(html).toContain("katex");
    expect(html).not.toContain("(Inhalt folgt.)");
    expect(html).toContain("F-01 — Zeitdiskretisierung");
    expect(html).toContain("F-12 — Statistische Auswertung");

    expect(html).toContain(
      "wird keine technische Speichergrenze ausgewiesen"
    );
    expect(html).toContain(
      "In der Ergebnisdarstellung für Anwender wird die beobachtete Spannweite"
    );
    expect(html).toContain("PV-Überschussladestrategie");
    expect(html).toContain("Zeitdiskretisierung");
    expect(html).toContain("Speicherdimensionierung");
    expect(html).toContain("Originalpublikation");
    expect(html).toContain("Volltext (PDF)");
    expect(html).toContain("Relevante Seite");
    expect(html).toContain("#page=49");
    expect(html).toContain("#page=4");
    expect(html).toContain("10.1038/s41560-024-01620-9");
    expect(html).toContain("Datensatz");
    expect(html).toContain("Wallbox-Inspektion 2025");
    expect(html).toContain("SI Brochure");
  });
});
