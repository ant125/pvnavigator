import type { ReactNode } from "react";

import {
  VALIDATION_SCOPE_CARDS,
  studyAnchor,
} from "@/lib/methodik/speichermodellValidation";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

import { MethodikFigureShell } from "./MethodikFigureShell";

/**
 * Abbildung 11 of `/methodik/physikalisches-speichermodell`: scope of the
 * owner's selected numerical investigations as scientific metric cards.
 *
 * Each card carries one count, what was counted, the battery model version
 * and the study (V1 to V3). The counts describe different kinds of
 * investigation and may overlap; they are deliberately not added up.
 */
export function MethodikValidationScopeFigure({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  return (
    <MethodikFigureShell
      id="abbildung-11"
      kicker="Eigene numerische Untersuchungen nach Batteriemodellversion"
      label={label}
      caption={caption}
    >
      <ul
        aria-label="Umfang ausgewählter eigener numerischer Untersuchungen"
        className="mt-3 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3"
      >
        {VALIDATION_SCOPE_CARDS.map((card) => (
          <li
            key={card.label}
            className="flex min-w-0 flex-col border border-line-soft bg-surface-muted/40 px-3.5 py-3"
          >
            <span className="methodik-metric text-3xl tracking-tight">
              {formatDeNumber(card.count, 0)}
            </span>
            <span className="mt-1 text-sm leading-snug text-ink">{card.label}</span>
            <span className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-2.5 text-xs text-ink-secondary">
              <span className="font-mono tabular-nums">{card.model}</span>
              <a
                href={`#${studyAnchor(card.study)}`}
                className="font-mono tabular-nums text-accent underline underline-offset-2"
              >
                [{card.study}]
              </a>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
        Die Kennzahlen beschreiben verschiedene Untersuchungsarten, einzelne
        Fälle können sich überschneiden. Sie werden nicht zu einer
        Gesamtzahl addiert.
      </p>
    </MethodikFigureShell>
  );
}
