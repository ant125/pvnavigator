import {
  NUMERICAL_STUDIES,
  STUDY_REF_SITES,
} from "@/lib/methodik/speichermodellValidation";

import { studyRefAnchor } from "./MethodikStudyCite";

/**
 * Evidence entries V1 to V3 (own numerical investigations) of section 16,
 * in the style of the bibliography: identifier, period, model version,
 * content and backlinks to the places of the article that cite the study.
 * Internal study identifiers; no external publication, no DOI, no URL.
 */
export function MethodikStudyList() {
  return (
    <ol className="methodik-bibliography max-w-reading list-none space-y-6 p-0">
      {NUMERICAL_STUDIES.map((study) => {
        const sites = STUDY_REF_SITES.filter((site) => site.studies.includes(study.id));
        return (
          <li key={study.id} id={study.anchor} className="methodik-anchor-target">
            <p className="text-sm font-semibold text-ink">
              <span className="font-mono tabular-nums text-accent-text">[{study.id}]</span>{" "}
              {study.title}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              {study.periodLabel}: {study.period}.
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              {study.modelLabel}: {study.models}.
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Inhalt: {study.content}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Einordnung: Interne Untersuchungskennung. Eigene numerische
              Untersuchung von PVNAVIGATOR_, keine veröffentlichte
              wissenschaftliche Arbeit und keine Quelle der externen
              Literaturliste.
            </p>
            <p className="mt-2 text-xs text-ink-muted">
              Zitiert in:{" "}
              {sites.map((site, index) => (
                <span key={site.refId}>
                  {index > 0 ? ", " : null}
                  <a
                    href={`#${studyRefAnchor(site.refId)}`}
                    className="text-accent underline underline-offset-2 transition-colors hover:text-accent-hover"
                  >
                    {site.label}
                  </a>
                </span>
              ))}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
