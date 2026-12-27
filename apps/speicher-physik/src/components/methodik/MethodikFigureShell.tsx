import type { ReactNode } from "react";

/**
 * Shared frame of the figures of `/methodik/physikalisches-speichermodell`
 * (Abbildungen 11 to 15): `<figure id="abbildung-N">`, bordered panel with a
 * small kicker, caption with the figure label in bold (same markup as
 * Abbildung 6 and Abbildung 9).
 */
export function MethodikFigureShell({
  id,
  kicker,
  label,
  caption,
  children,
}: {
  id: string;
  kicker: string;
  label: string;
  caption: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure id={id} className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">{kicker}</p>
        {children}
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}

/** Colour tokens of the chart SVGs (CSS variables of the design system). */
export const CHART = {
  ink: "var(--color-ink)",
  inkSecondary: "var(--color-ink-secondary)",
  inkMuted: "var(--color-ink-muted)",
  line: "var(--color-line-strong)",
  lineSoft: "var(--color-line-soft)",
  surface: "var(--color-surface)",
  surfaceMuted: "var(--color-surface-muted)",
  accent: "var(--color-accent)",
  accentSoft: "var(--color-accent-soft)",
} as const;

/** White outline behind labels so that grid lines never cut through text. */
export const HALO = {
  stroke: CHART.surface,
  strokeWidth: 4,
  paintOrder: "stroke",
  strokeLinejoin: "round",
} as const;
