import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getServerUser, location } = vi.hoisted(() => ({
  getServerUser: vi.fn(),
  location: { pathname: "/", search: "" },
}));
vi.mock("@/lib/auth", () => ({ getServerUser }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}));

import { SessionBar } from "./SessionBar";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  location.pathname = "/";
  location.search = "";
});

describe("SessionBar", () => {
  it("sends signed-out visitors to the Hub login with the app alias", async () => {
    getServerUser.mockResolvedValue(null);
    const html = renderToStaticMarkup(await SessionBar());
    expect(html).toContain('href="https://pvnavigator.de/anmelden?next=speicherwert"');
    expect(html).toContain("Anmelden");
    expect(html).not.toContain("Abmelden");
  });

  it("returns a signed-out visitor of a saved evaluation to exactly that evaluation", async () => {
    const calc = "1a6bfa8c-80e6-45a8-bec6-79353c7d9c5b";
    const job = "f535b6d0-0105-4983-8735-042263e67dfa";
    const pricing = "fa707c12-e75e-422f-8c8e-58fe12dfa547";
    getServerUser.mockResolvedValue(null);
    location.pathname = `/berechnung/${calc}`;
    location.search = `auftrag=${job}&bewertung=${pricing}`;
    const html = renderToStaticMarkup(await SessionBar());
    expect(html).toContain(
      `href="https://pvnavigator.de/anmelden?next=${encodeURIComponent(`speicherwert-evaluation:${calc}:${job}:${pricing}`)}"`,
    );
    // Tariff entry without a saved evaluation keeps the start page, as before.
    location.search = "";
    const plain = renderToStaticMarkup(await SessionBar());
    expect(plain).toContain('href="https://pvnavigator.de/anmelden?next=speicherwert"');
  });

  it("shows the account link and a Hub sign-out that returns to the app; no personal data", async () => {
    getServerUser.mockResolvedValue({ id: "u1", email: "person@example.com" });
    const html = renderToStaticMarkup(await SessionBar());
    expect(html).toContain('action="https://pvnavigator.de/auth/sign-out?returnTo=speicherwert"');
    expect(html).toContain('method="post"');
    expect(html).toContain('href="https://pvnavigator.de/konto"');
    expect(html).not.toContain("person@example.com");
    expect(html).not.toContain("Anmelden<");
  });
});
