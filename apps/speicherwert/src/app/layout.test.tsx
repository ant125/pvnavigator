import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "font" }) }));
vi.mock("@/components/SessionBar", () => ({ SessionBar: () => <header /> }));

import RootLayout from "./layout";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SPEICHER_GRENZE_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("page footer", () => {
  it("lists the links in the order shared with the account and SPEICHERGRENZE, Methodik first", () => {
    const html = renderToStaticMarkup(<RootLayout>INHALT</RootLayout>);
    const nav = html.slice(html.indexOf("<nav", html.indexOf("<footer")));
    expect([...nav.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((match) => [match[2], match[1]])).toEqual([
      ["Methodik", "https://speichergrenze.pvnavigator.de/methodik"],
      ["Feedback geben", "https://pvnavigator.de/feedback"],
      ["Kontakt", "https://pvnavigator.de/kontakt"],
      ["Impressum", "https://pvnavigator.de/impressum"],
      ["Datenschutz", "https://pvnavigator.de/datenschutz"],
    ]);
  });

  it("links the local methodology in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(renderToStaticMarkup(<RootLayout>INHALT</RootLayout>)).toContain('href="http://localhost:3001/methodik"');
  });
});
