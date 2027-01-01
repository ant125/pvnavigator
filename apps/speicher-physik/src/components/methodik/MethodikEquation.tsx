import { MethodikMath } from "./MethodikMath";

/**
 * Numbered display equation: same panel as `MethodikMath display`, number at
 * the right edge. The number stays outside the scrolling formula, so that it
 * never covers a long equation on narrow screens.
 */
export function MethodikEquation({ n, math }: { n: number; math: string }) {
  return (
    <div
      id={`gleichung-${n}`}
      role="group"
      aria-label={`Gleichung ${n}`}
      className="methodik-formula methodik-anchor-target flex items-center gap-3 [&_.methodik-formula-math]:border-0! [&_.methodik-formula-math]:bg-transparent! [&_.methodik-formula-math]:p-0!"
    >
      <div className="min-w-0 flex-1">
        <MethodikMath display math={math} />
      </div>
      <span className="shrink-0 font-sans text-sm font-normal text-ink-secondary">
        ({n})
      </span>
    </div>
  );
}
