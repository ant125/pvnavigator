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

  it("keeps footer clearance below the docs grid and sticky rails", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    const docsBlock = css.slice(
      css.indexOf(".methodik-docs {"),
      css.indexOf(".methodik-frame {")
    );

    expect(docsBlock).toContain("--methodik-content-bottom: 3rem");
    expect(docsBlock).toContain("--methodik-sticky-bottom-gap: 2rem");
    expect(docsBlock).toContain(
      "padding-bottom: var(--methodik-content-bottom)"
    );
    expect(docsBlock).toContain("--methodik-content-bottom: 5.5rem");
    expect(css).toContain(
      "100dvh - var(--methodik-sticky-top) - var(--methodik-sticky-bottom-gap)"
    );
  });

  it("aligns top inset for main and sticky rails under the Header", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    const docsBlock = css.slice(
      css.indexOf(".methodik-docs {"),
      css.indexOf(".methodik-frame {")
    );

    expect(docsBlock).toContain("--methodik-content-top: 2rem");
    expect(docsBlock).toContain("--methodik-anchor-gap: 0.75rem");
    expect(css).toContain("padding-top: var(--methodik-content-top)");
    expect(css).toContain(".methodik-version-box");
    expect(css).toContain("margin-bottom: 1.5rem");
    expect(css).toContain(
      ".methodik-article-body > .methodik-body:first-child + .methodik-body"
    );
    expect(css).toContain("var(--methodik-content-top) +");
  });
});


