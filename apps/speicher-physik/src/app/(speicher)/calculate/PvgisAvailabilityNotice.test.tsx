import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getServerUser, redirect } = vi.hoisted(() => ({
  getServerUser: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({ getServerUser }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import CalculateLayout from "./layout";
import { PvgisAvailabilityNotice } from "./PvgisAvailabilityNotice";

const FORM = <div data-testid="calculate-form">Berechnungsformular</div>;
const render = async () => renderToStaticMarkup(await CalculateLayout({ children: FORM }));

const DURING = "2026-12-26T10:00:00Z";
const LAST_INSTANT = "2027-01-03T22:59:59.999Z";
const EXPIRED = "2027-01-03T23:00:00.000Z";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  getServerUser.mockReset().mockResolvedValue(null);
  redirect.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("PvgisAvailabilityNotice content", () => {
  let html = "";
  beforeEach(() => {
    html = renderToStaticMarkup(<PvgisAvailabilityNotice />);
  });

  it("shows the approved German copy", () => {
    for (const text of [
      "Hinweis zur Verfügbarkeit",
      "Neue Berechnungen vorübergehend nicht verfügbar.",
      "Aufgrund geplanter Wartungsarbeiten am europäischen PVGIS-Dienst können derzeit keine neuen Berechnungen durchgeführt werden.",
      "Für unsere Simulation benötigen wir die standortbezogenen Solarstrahlungs- und PV-Erzeugungsdaten dieses Dienstes.",
      "Voraussichtlich wieder verfügbar ab",
      "4. Januar 2027",
      "Ihre bereits gespeicherten Berechnungen bleiben weiterhin verfügbar.",
      "Vielen Dank für Ihr Verständnis.",
      "Zur Startseite",
      "Meine Berechnungen",
      "Quelle: Europäische Kommission – Joint Research Centre (JRC)",
      "Offizielle Mitteilung zu PVGIS",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("links the official JRC notice from the registry, in a new tab without opener", () => {
    expect(html).toMatch(
      /<a href="https:\/\/joint-research-centre\.ec\.europa\.eu\/photovoltaic-geographical-information-system-pvgis_en" target="_blank" rel="noopener noreferrer"/,
    );
  });

  it("uses the existing navigation: start page and the Hub account list", () => {
    expect(html).toContain('href="/"');
    expect(html).toContain('href="https://pvnavigator.de/konto/berechnungen"');
  });

  it("is an informational notice: one h1, no alert role, no red error styling", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toMatch(/danger|text-red|bg-red/);
    expect(html).not.toContain("animate-");
  });

  it("uses touch-sized links and the SPEICHERGRENZE tokens", () => {
    expect(html).toContain("min-h-11");
    expect(html).toContain("bg-accent");
    expect(html).toContain("bg-surface");
  });
});

describe("calculate layout during the scheduled PVGIS interruption", () => {
  it("replaces the form with the notice for a signed-in user", async () => {
    vi.setSystemTime(new Date(DURING));
    getServerUser.mockResolvedValue({ id: "u1" });
    const html = await render();
    expect(html).toContain("Neue Berechnungen vorübergehend nicht verfügbar.");
    expect(html).not.toContain("calculate-form");
  });

  it("shows the notice to a signed-out visitor instead of sending them to sign-in first", async () => {
    vi.setSystemTime(new Date(DURING));
    const html = await render();
    expect(html).toContain("Neue Berechnungen vorübergehend nicht verfügbar.");
    expect(redirect).not.toHaveBeenCalled();
    expect(getServerUser).not.toHaveBeenCalled();
  });

  it("still shows the notice at the last instant before 4 January 2027 00:00 Berlin time", async () => {
    vi.setSystemTime(new Date(LAST_INSTANT));
    expect(await render()).toContain("vorübergehend nicht verfügbar");
  });
});

describe("calculate layout outside the interruption", () => {
  it("shows the form again exactly at 4 January 2027 00:00 Berlin time", async () => {
    vi.setSystemTime(new Date(EXPIRED));
    getServerUser.mockResolvedValue({ id: "u1" });
    const html = await render();
    expect(html).toContain("calculate-form");
    expect(html).not.toContain("vorübergehend nicht verfügbar");
  });

  it("shows the form before the interruption starts", async () => {
    vi.setSystemTime(new Date("2026-12-22T22:59:59.999Z"));
    getServerUser.mockResolvedValue({ id: "u1" });
    const html = await render();
    expect(html).toContain("calculate-form");
    expect(html).not.toContain("vorübergehend nicht verfügbar");
  });

  it("keeps the existing sign-in redirect for signed-out visitors", async () => {
    vi.setSystemTime(new Date(EXPIRED));
    await expect(render()).rejects.toThrow("REDIRECT:https://pvnavigator.de/anmelden?next=speicher-calculate");
  });

  it("re-evaluates the clock on every request (no frozen result)", async () => {
    getServerUser.mockResolvedValue({ id: "u1" });
    vi.setSystemTime(new Date(DURING));
    expect(await render()).toContain("vorübergehend nicht verfügbar");
    vi.setSystemTime(new Date(EXPIRED));
    expect(await render()).toContain("calculate-form");
    vi.setSystemTime(new Date(DURING));
    expect(await render()).toContain("vorübergehend nicht verfügbar");
  });
});

describe("scope and caching", () => {
  const dir = path.join(__dirname, "..");
  const read = (...p: string[]) => readFileSync(path.join(dir, ...p), "utf8");

  it("renders the calculate segment dynamically so the notice can expire without a deployment", () => {
    expect(read("calculate", "layout.tsx")).toContain('export const dynamic = "force-dynamic"');
    expect(readFileSync(path.join(dir, "..", "layout.tsx"), "utf8")).toContain('export const dynamic = "force-dynamic"');
  });

  it("limits the interruption check to the new-calculation layout and the middleware", () => {
    const hits: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) {
          if (readFileSync(p, "utf8").includes("isPvgisInterruptionActive")) hits.push(path.relative(path.join(dir, "..", ".."), p));
        }
      }
    };
    walk(path.join(dir, "..", ".."));
    expect(hits.sort()).toEqual([
      "app/(speicher)/calculate/layout.tsx",
      "lib/pvgisInterruption.ts",
      "middleware.ts",
    ]);
  });
});
