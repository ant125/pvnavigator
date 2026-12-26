import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/actions/trustpilot", () => ({
  recordTrustpilotClick: vi.fn(async () => "saved"),
  recordTrustpilotShown: vi.fn(async () => {}),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/konto/berechnungen",
  useRouter: () => ({ replace: () => undefined, refresh: () => undefined }),
}));

import { AccountCalculations } from "./AccountCalculations";
import { AccountShell } from "./AccountShell";
import { ProfilePanel } from "./ProfilePanel";

const calculateUrl = "https://speichergrenze.pvnavigator.de/calculate";
const savedCalculation = {
  id: "00000000-0000-4000-8000-000000000001",
  product_key: "speicher_grenze",
  name: "Beispiel",
  summary_address: null,
  summary_pv_kwp: 8,
  summary_consumption_kwh: 4000,
  created_at: "2026-11-01",
  updated_at: "2026-11-01",
};
describe("account navigation", () => {
  const render = (isAdmin: boolean, unread: number | null = 0) =>
    renderToStaticMarkup(<AccountShell title="Meine Berechnungen" nav={{ unread, isAdmin }}><p>INHALT</p></AccountShell>);
  const labels = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((match) => match[1]);

  it("has calculations first, then support and profile with invoices, and no overview", () => {
    const html = render(false);
    expect(labels(html)).toEqual(["/konto/berechnungen", "/feedback", "/konto/profil"]);
    expect(html).toContain("Meine Berechnungen");
    expect(html).toContain("Feedback &amp; Support");
    expect(html).toContain("Profil &amp; Rechnungen");
    expect(html).not.toContain("Übersicht");
    expect(html).toMatch(/href="\/konto\/berechnungen"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/konto\/berechnungen"/);
    expect(html.split('aria-current="page"')).toHaveLength(2);
  });

  it("shows Administration only to an administrator", () => {
    expect(render(false)).not.toContain("/admin");
    expect(labels(render(true))).toEqual(["/konto/berechnungen", "/feedback", "/konto/profil", "/admin"]);
    expect(render(true)).toContain("Administration");
  });

  it("announces unread answers", () => {
    expect(render(false, 2)).toContain('aria-label="Feedback &amp; Support, 2 ungelesene Antworten"');
    for (const none of [0, null]) expect(render(false, none)).not.toContain("ungelesene");
  });
});

describe("saved calculations", () => {
  it("keeps the report list, the empty state and the Trustpilot invitation", () => {
    const empty = renderToStaticMarkup(<AccountCalculations calculations={[]} calculateUrl={calculateUrl} />);
    expect(empty).toContain("Noch keine Berechnungen");
    expect(empty).toContain(calculateUrl);
    expect(empty).not.toContain("Ihre Meinung ist uns wichtig!");

    const html = renderToStaticMarkup(
      <AccountCalculations calculations={[savedCalculation]} calculateUrl={calculateUrl} trustpilotShow trustpilotRecordShown />,
    );
    expect(html.indexOf("Speichergrenze-Bericht öffnen")).toBeLessThan(html.indexOf("Ihre Meinung ist uns wichtig!"));
    expect(html).toContain("Hat Ihnen SPEICHERGRENZE bei Ihrer Planung geholfen?");
    expect(html).toContain('href="https://www.trustpilot.com/review/pvnavigator.de"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Auf Trustpilot bewerten");
    expect(html).toContain("00000000-0000-4000-8000-000000000001");
    expect(html).not.toContain("widget.trustpilot.com");

    const failed = renderToStaticMarkup(<AccountCalculations calculations={[]} calculateUrl={calculateUrl} loadError trustpilotShow />);
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain("Noch keine Berechnungen");
    expect(failed).not.toContain("Ihre Meinung ist uns wichtig!");
  });
});

describe("profile panel", () => {
  it("asks for the missing profile instead of treating an empty row as complete", () => {
    const html = renderToStaticMarkup(<ProfilePanel email="demo@example.de" profile={{ accountKind: null, givenName: "", familyName: "", companyName: "" }} />);
    expect(html).toContain("Bitte ergänzen Sie Ihr Profil");
    expect(html).toContain('action="/konto/profil/speichern"');
    expect(html).toContain("Privatperson");
    expect(html).toContain("Unternehmen");
    expect(html).toContain("demo@example.de");
    expect(html).not.toContain("Profil bearbeiten");
  });

  it("shows a saved profile and returns to that card after saving", () => {
    const html = renderToStaticMarkup(<ProfilePanel email="demo@example.de" profile={{ accountKind: "unternehmen", givenName: "Grace", familyName: "Hopper", companyName: "Analytical Engines GmbH" }} status="saved" />);
    expect(html).toContain("Grace Hopper");
    expect(html).toContain("Analytical Engines GmbH");
    expect(html).toContain("Unternehmen");
    expect(html).toContain("demo@example.de");
    expect(html).toContain("Profil gespeichert.");
    expect(html).toContain("Profil bearbeiten");
    expect(html).not.toContain("Bitte ergänzen Sie Ihr Profil");
    expect(html).not.toContain("Profil speichern");
  });

  it("keeps the saved values available when a save is rejected", () => {
    const html = renderToStaticMarkup(<ProfilePanel email="demo@example.de" profile={{ accountKind: "privat", givenName: "Ada", familyName: "Lovelace", companyName: "" }} status="invalid" />);
    expect(html).toContain("Bitte füllen Sie alle Pflichtfelder aus.");
    expect(html).toContain('value="Ada"');
    expect(html).toContain('value="Lovelace"');
    expect(html).toContain("checked");
  });
});
