/**
 * @vitest-environment jsdom
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MethodikMath } from "./MethodikMath";

describe("MethodikMath", () => {
  it("renders a display equation as KaTeX HTML inside the formula panel", () => {
    const html = renderToStaticMarkup(
      <MethodikMath
        display
        math={String.raw`\overline{E}=\frac{1}{15}\sum_{y=2006}^{2020}E_y`}
      />
    );
    expect(html).toContain("methodik-formula-math");
    expect(html).toContain("katex");
    expect(html).not.toContain("\\\\frac");
  });

  it("renders inline math without the formula panel class", () => {
    const html = renderToStaticMarkup(
      <MethodikMath math={String.raw`E_{\mathrm{PV}}`} />
    );
    expect(html).toContain("methodik-math-inline");
    expect(html).toContain("katex");
    expect(html).not.toContain("methodik-formula-math");
  });
});
