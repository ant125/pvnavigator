import { PassThrough } from "node:stream";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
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

import { SessionBar, SessionBarContent, SessionBarFallback } from "./SessionBar";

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

describe("SessionBarContent", () => {
  it("sends signed-out visitors to the Hub login with the app alias", async () => {
    getServerUser.mockResolvedValue(null);
    const html = renderToStaticMarkup(await SessionBarContent());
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
    const html = renderToStaticMarkup(await SessionBarContent());
    expect(html).toContain(
      `href="https://pvnavigator.de/anmelden?next=${encodeURIComponent(`speicherwert-evaluation:${calc}:${job}:${pricing}`)}"`,
    );
    // Tariff entry without a saved evaluation keeps the start page, as before.
    location.search = "";
    const plain = renderToStaticMarkup(await SessionBarContent());
    expect(plain).toContain('href="https://pvnavigator.de/anmelden?next=speicherwert"');
  });

  it("shows the account link and a Hub sign-out that returns to the app; no personal data", async () => {
    getServerUser.mockResolvedValue({ id: "u1", email: "person@example.com" });
    const html = renderToStaticMarkup(await SessionBarContent());
    expect(html).toContain('action="https://pvnavigator.de/auth/sign-out?returnTo=speicherwert"');
    expect(html).toContain('method="post"');
    expect(html).toContain('href="https://pvnavigator.de/konto"');
    expect(html).not.toContain("person@example.com");
    expect(html).not.toContain("Anmelden<");
  });
});

const headerOpenTag = (html: string) => html.slice(html.indexOf("<header"), html.indexOf(">", html.indexOf("<header")) + 1);
const wordmark = (html: string) => html.slice(html.indexOf("<span"), html.indexOf("</span>", html.indexOf("PVNAVIGATOR_")));

/** Renders to completion like a streaming server response and returns the whole document text. */
function renderStreamed(element: React.ReactElement): Promise<string> {
  return new Promise((resolve, reject) => {
    const sink = new PassThrough();
    let out = "";
    sink.on("data", (chunk) => (out += chunk.toString()));
    sink.on("end", () => resolve(out));
    const stream = renderToPipeableStream(element, {
      onAllReady: () => stream.pipe(sink),
      onError: reject,
    });
  });
}

describe("SessionBarFallback", () => {
  it("is neutral: no sign-in, sign-up, account or sign-out control while the session is unknown", () => {
    const html = renderToStaticMarkup(<SessionBarFallback />);
    for (const text of ["Anmelden", "Abmelden", "Konto erstellen", "Mein Konto", "<form", "<button"]) {
      expect(html).not.toContain(text);
    }
    expect(html).toContain("PVNAVIGATOR_");
    expect(html).toContain("SPEICHERWERT");
  });

  it("shares the header frame with the real bar, so nothing shifts when the session state arrives", async () => {
    getServerUser.mockResolvedValue(null);
    const fallback = renderToStaticMarkup(<SessionBarFallback />);
    const real = renderToStaticMarkup(await SessionBarContent());
    expect(headerOpenTag(fallback)).toBe(headerOpenTag(real));
    expect(wordmark(fallback)).toBe(wordmark(real));
    // The placeholder keeps the 44 px row height of the tallest control on narrow screens.
    expect(fallback).toContain("min-h-11");
  });
});

describe("SessionBar", () => {
  it("renders the neutral fallback first and does not block the shell on the session lookup", () => {
    getServerUser.mockReturnValue(new Promise(() => {}));
    const html = renderToStaticMarkup(<SessionBar />);
    expect(html).toContain("PVNAVIGATOR_");
    expect(html).not.toContain("Anmelden");
    expect(html).not.toContain("Mein Konto");
  });

  it("streams the signed-out state after the lookup resolves", async () => {
    getServerUser.mockResolvedValue(null);
    const html = await renderStreamed(<SessionBar />);
    expect(html).toContain('href="https://pvnavigator.de/anmelden?next=speicherwert"');
    expect(html).not.toContain("Mein Konto");
  });

  it("streams the signed-in state after the lookup resolves", async () => {
    getServerUser.mockResolvedValue({ id: "u1", email: "person@example.com" });
    const html = await renderStreamed(<SessionBar />);
    expect(html).toContain('href="https://pvnavigator.de/konto"');
    expect(html).toContain("Abmelden");
    expect(html).not.toContain("person@example.com");
  });
});
