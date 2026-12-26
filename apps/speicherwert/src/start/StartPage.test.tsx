import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const links = vi.hoisted(() => [] as Array<{ href: string; prefetch: unknown }>);
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children }: { href: string; prefetch?: unknown; children: React.ReactNode }) => {
    links.push({ href, prefetch });
    return <a href={href}>{children}</a>;
  },
}));

import type { SourceEntry, SourceList } from "@/server/sourceList";

import { StartPage, type StartView } from "./StartPage";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
// Sign-in from the workspace returns to the workspace, not to the landing page.
const LOGIN = "https://pvnavigator.de/anmelden?next=speicherwert-berechnung";
const FORM = "https://speichergrenze.pvnavigator.de/calculate";

const entry = (id: string): SourceEntry => ({
  id,
  address: "Teststraße 1, 80331 München",
  createdAt: "2026-12-16T09:30:00Z",
  facts: [{ label: "PV-Anlage", value: "9,8 kWp" }],
});
const listOf = (over: Partial<SourceList>): StartView => ({
  kind: "list",
  list: { usable: [], unchecked: [], recalculation: [], invalid: [], hasMore: false, ...over },
});
const render = (view: StartView) => renderToStaticMarkup(<StartPage view={view} />);
const order = (html: string) => [...html.matchAll(/<h2 id="start-(existing|new)"/g)].map((m) => m[1]);
/** Classes of the link with this target: the filled accent button is the primary action. */
const isPrimary = (html: string, href: string) =>
  new RegExp(`href="${href.replace(/[?.]/g, "\\$&")}"[^>]*class="[^"]*bg-accent `).test(html);

beforeEach(() => {
  links.length = 0;
  vi.stubEnv("NODE_ENV", "production");
  for (const name of ["NEXT_PUBLIC_HUB_URL", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SPEICHER_GRENZE_URL"]) vi.stubEnv(name, "");
});
afterEach(() => vi.unstubAllEnvs());

describe("StartPage", () => {
  it("explains the workspace and offers both ways in every state", () => {
    for (const view of [{ kind: "signed-out" }, { kind: "unavailable" }, { kind: "load-failed" }, listOf({})] as StartView[]) {
      const html = render(view);
      expect(html).toContain("Berechnung wählen");
      expect(html).toContain("Die wirtschaftliche Bewertung baut auf einer SPEICHERGRENZE-Berechnung auf.");
      expect(html).toContain("Vorhandene Berechnung verwenden");
      expect(html).toContain("Neue Berechnung starten");
      expect(html).toContain(
        "Erfassen Sie zunächst Ihre PV-Anlage und Ihren Stromverbrauch in SPEICHERGRENZE. Danach können Sie den finanziellen Nutzen in SPEICHERWERT berechnen.",
      );
      expect(html).toContain(`href="${FORM}"`);
    }
  });

  it("guides signed-out visitors through the Hub sign-in", () => {
    const html = render({ kind: "signed-out" });
    expect(isPrimary(html, LOGIN)).toBe(true);
    expect(isPrimary(html, FORM)).toBe(false);
  });

  it("makes the new property primary for an empty account", () => {
    const html = render(listOf({}));
    expect(order(html)).toEqual(["new", "existing"]);
    expect(isPrimary(html, FORM)).toBe(true);
    expect(html).toContain("Sie haben noch keine SPEICHERGRENZE-Berechnung gespeichert.");
    expect(html).not.toContain("Neuberechnung nötig");
  });

  it("makes the new property primary when only older reports exist and opens those in SPEICHERGRENZE", () => {
    const html = render(listOf({ recalculation: [entry(A)] }));
    expect(order(html)).toEqual(["new", "existing"]);
    expect(isPrimary(html, FORM)).toBe(true);
    expect(html).toContain("Neuberechnung nötig");
    expect(html).toContain(`href="https://speichergrenze.pvnavigator.de/result/${A}"`);
    expect(html).toMatch(/<details[^>]* open=""/);
    expect(links).toEqual([]);
  });

  it("opens a usable report directly for tariff entry, without prefetching it", () => {
    const html = render(
      listOf({ usable: [{ key: "k", address: "Teststraße 1, 80331 München", entries: [entry(A), entry(B)] }], recalculation: [entry(B)] }),
    );
    expect(order(html)).toEqual(["existing", "new"]);
    expect(isPrimary(html, FORM)).toBe(false);
    expect(html).toContain("2 Berechnungen");
    expect(html).toContain("16.12.2026, 10:30 Uhr");
    expect(links).toEqual([
      { href: `/berechnung/${A}`, prefetch: false },
      { href: `/berechnung/${B}`, prefetch: false },
    ]);
    // Older reports stay closed behind their own label.
    expect(html).not.toMatch(/<details[^>]* open=""/);
  });

  it("offers a retry after a failed check and never calls it a recalculation", () => {
    const html = render(listOf({ unchecked: [entry(A)] }));
    expect(html).toContain("Prüfung gerade nicht möglich");
    expect(html).toContain("Erneut prüfen");
    expect(html).not.toContain("Neuberechnung nötig");
    expect(order(html)).toEqual(["existing", "new"]);
    expect(links).toEqual([]);
    for (const kind of ["unavailable", "load-failed"] as const) {
      const failed = render({ kind });
      expect(failed).toContain("Erneut versuchen");
      expect(failed).not.toContain("noch keine SPEICHERGRENZE-Berechnung");
      expect(failed).not.toContain("Neuberechnung nötig");
    }
  });

  it("says when not all calculations are listed", () => {
    const html = render(listOf({ usable: [{ key: "k", address: null, entries: [entry(A)] }], hasMore: true }));
    expect(html).toContain("Ihre 50 neuesten Berechnungen");
    expect(html).toContain('href="https://pvnavigator.de/konto/berechnungen"');
    expect(html).toContain("Adresse nicht gespeichert");
  });

  it("keeps the notice while the calculation is switched off", () => {
    const html = render({ kind: "disabled" });
    expect(html).toContain("befindet sich im Aufbau");
    expect(html).not.toContain(FORM);
  });
});
