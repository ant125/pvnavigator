import katex from "katex";

type MethodikMathProps = {
  math: string;
  /** Block display equation. Default false = inline. */
  display?: boolean;
};

/**
 * Server-rendered KaTeX. Prefer this over monospace formula strings for
 * definitions and examples on Methodik pages.
 */
export function MethodikMath({ math, display = false }: MethodikMathProps) {
  const html = katex.renderToString(math, {
    displayMode: display,
    throwOnError: true,
    strict: "warn",
    output: "htmlAndMathml",
  });

  if (display) {
    return (
      <div
        className="methodik-formula methodik-formula-math"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className="methodik-math-inline"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
