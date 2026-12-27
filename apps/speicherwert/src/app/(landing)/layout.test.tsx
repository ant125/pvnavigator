import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Manrope: () => ({ variable: "manrope-var" }),
  DM_Mono: () => ({ variable: "dm-mono-var" }),
}));

import LandingLayout, { metadata, viewport } from "./layout";

describe("landing root layout", () => {
  it("is its own document with the landing fonts and none of the application frame", () => {
    const html = renderToStaticMarkup(<LandingLayout>INHALT</LandingLayout>);
    expect(html).toContain('<html lang="de" class="manrope-var dm-mono-var">');
    expect(html).toContain("<body>INHALT</body>");
    expect(html).not.toMatch(/<header|<footer|<main/);
  });

  it("keeps the site on noindex with the unchanged title and description", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.title).toBe("SPEICHERWERT | PVNAVIGATOR_");
    expect(metadata.description).toBe("Finanzieller Nutzen von Batteriespeichern.");
  });

  it("covers the whole screen on notched devices", () => {
    expect(viewport).toEqual({ viewportFit: "cover" });
  });
});
