import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/methodik",
}));

import { MethodikPageFrame } from "./MethodikPageFrame";

describe("MethodikPageFrame", () => {
  it("shares the Header/Footer content frame and reserves sticky side rails", () => {
    const html = renderToStaticMarkup(
      <MethodikPageFrame toc={<nav aria-label="Auf dieser Seite">TOC</nav>}>
        <p>Inhalt</p>
      </MethodikPageFrame>
    );

    expect(html).toContain("methodik-docs");
    expect(html).toContain("methodik-frame");
    expect(html).toContain("methodik-layout-with-toc");
    expect(html).toContain("methodik-side-sticky");
    expect(html).toContain("methodik-toc-sticky");
    expect(html).toContain("--methodik-sticky-top");
    expect(html).not.toContain("max-w-docs");
  });

  it("keeps stretched grid tracks so sticky rails have travel distance", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    const layoutBlock = css.slice(
      css.indexOf(".methodik-layout {"),
      css.indexOf(".methodik-side-sticky")
    );

    expect(layoutBlock).toContain("align-items: stretch");
    expect(layoutBlock).not.toMatch(/align-items:\s*start/);
    expect(layoutBlock).not.toMatch(/align-self:\s*start/);
    expect(css).toContain("position: sticky");
    expect(css).toContain("top: var(--methodik-sticky-top)");
  });
});
