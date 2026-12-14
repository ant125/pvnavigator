import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getServerUser } = vi.hoisted(() => ({ getServerUser: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getServerUser }));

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
});

describe("SessionBar", () => {
  it("sends signed-out visitors to the Hub login with the app alias", async () => {
    getServerUser.mockResolvedValue(null);
    const html = renderToStaticMarkup(await SessionBar());
    expect(html).toContain('href="https://pvnavigator.de/anmelden?next=speicherwert"');
    expect(html).toContain("Anmelden");
    expect(html).not.toContain("Abmelden");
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
