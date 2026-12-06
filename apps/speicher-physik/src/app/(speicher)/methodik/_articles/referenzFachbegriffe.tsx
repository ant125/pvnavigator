import Link from "next/link";

import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikGlossaryControls } from "@/components/methodik/MethodikGlossaryControls";
import {
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import {
  getReferenzGlossaryLetterGroups,
  type ReferenzGlossaryTerm,
} from "@/lib/methodik/referenzGlossary";

export const REFERENZ_FACHBEGRIFFE_BACKLINKS: readonly MethodikBacklink[] = [
  { sourceNumber: 6, citeId: "fb-wpuq-quelle", label: "WPuQ" },
  { sourceNumber: 10, citeId: "fb-stc-quellen", label: "STC" },
  { sourceNumber: 11, citeId: "fb-stc-quellen", label: "STC" },
] as const;

function GlossarySee({ term }: { term: ReferenzGlossaryTerm }) {
  if (!term.see || term.see.length === 0) return null;
  return (
    <MethodikP>
      Siehe:{" "}
      {term.see.map((link, index) => (
        <span key={`${term.id}-${link.href}`}>
          {index > 0 ? "; " : null}
          <Link
            href={link.href}
            className="font-semibold text-accent underline underline-offset-4 transition-colors hover:text-accent-hover"
          >
            {link.label}
          </Link>
        </span>
      ))}
      .
    </MethodikP>
  );
}

function GlossaryTerm({ term }: { term: ReferenzGlossaryTerm }) {
  return (
    <article
      id={term.id}
      data-glossary-term={term.id}
      className="methodik-metric-block scroll-mt-[calc(var(--methodik-sticky-top)+0.75rem)]"
    >
      <h4 className="methodik-metric-title">{term.title}</h4>
      <div className="mt-2.5 space-y-4">
        {term.paragraphs.map((paragraph, index) => {
          const isLast = index === term.paragraphs.length - 1;
          return (
            <MethodikP key={`${term.id}-p-${index}`}>
              {paragraph}
              {isLast && term.cites
                ? term.cites.map((cite) => (
                    <MethodikCite
                      key={cite.citeId}
                      n={cite.n}
                      citeId={cite.citeId}
                      note={cite.note}
                    />
                  ))
                : null}
            </MethodikP>
          );
        })}
        <GlossarySee term={term} />
      </div>
    </article>
  );
}

export function ReferenzFachbegriffeSections() {
  const groups = getReferenzGlossaryLetterGroups().filter(
    (group) => group.active
  );

  return (
    <MethodikSection id="fachbegriffe" title="Fachbegriffe">
      <MethodikP>
        Dieses Glossar erläutert die wichtigsten technischen und
        wissenschaftlichen Begriffe, die in SPEICHERGRENZE, den
        Berechnungsergebnissen und der weiterführenden Methodik verwendet werden.
      </MethodikP>
      <MethodikP>
        Die Definitionen berücksichtigen insbesondere die Systemgrenzen und
        Modellannahmen von SPEICHERGRENZE.
      </MethodikP>

      <MethodikGlossaryControls />

      {groups.map((group) => (
        <MethodikSubSection
          key={group.letter}
          id={`glossar-${group.letter.toLowerCase()}`}
          title={group.letter}
        >
          {group.terms.map((term) => (
            <GlossaryTerm key={term.id} term={term} />
          ))}
        </MethodikSubSection>
      ))}
    </MethodikSection>
  );
}
