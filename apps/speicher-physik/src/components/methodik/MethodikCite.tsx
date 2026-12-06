import type { ReactNode } from "react";

import {
  referenzCiteAnchor,
  referenzSourceAnchor,
} from "@/lib/methodik/referenzSources";

/**
 * Numbered in-text citation. Links to the bibliography entry and exposes a
 * stable cite-site id so the bibliography can link back.
 */
export function MethodikCite({
  n,
  citeId,
  note,
}: {
  n: number | readonly number[];
  /** Stable id of this citation site (without the `cite-` prefix). */
  citeId: string;
  /** Optional locator, e.g. "Gl. 4.1" or "S. 49". */
  note?: string;
}) {
  const numbers = (Array.isArray(n) ? n : [n]).slice().sort((a, b) => a - b);
  return (
    <sup id={referenzCiteAnchor(citeId)} className="methodik-cite">
      [
      {numbers.map((number, index) => (
        <span key={number}>
          {index > 0 ? ", " : null}
          <a
            href={`#${referenzSourceAnchor(number)}`}
            className="methodik-cite-link"
          >
            {number}
          </a>
        </span>
      ))}
      {note ? <>, {note}</> : null}]
    </sup>
  );
}

export function MethodikMetric({
  id,
  title,
  unit,
  children,
}: {
  id: string;
  title: string;
  unit?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="methodik-metric-block scroll-mt-[calc(var(--methodik-sticky-top)+0.75rem)]"
    >
      <h4 id={`${id}-heading`} className="methodik-metric-title">
        {title}
      </h4>
      {unit ? (
        <p className="methodik-metric-unit">
          Einheit: <span className="font-mono tabular-nums">{unit}</span>
        </p>
      ) : null}
      <div className="mt-2.5 space-y-4">{children}</div>
    </section>
  );
}
