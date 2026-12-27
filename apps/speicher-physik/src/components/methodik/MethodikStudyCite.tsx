import {
  studyAnchor,
  studyRefSite,
  type StudyRefId,
} from "@/lib/methodik/speichermodellValidation";

/** Stable anchor of an inline study reference (backlink target). */
export function studyRefAnchor(refId: StudyRefId): string {
  return `studyref-${refId}`;
}

/**
 * Inline reference to an internal study of the owner's numerical
 * investigations, written `[V1]`, `[V1, V2]` …. It links to the entry in
 * section 16 and exposes a stable id so that the entry can link back. These
 * are study identifiers, not numbers of the external bibliography.
 */
export function MethodikStudyCite({ refId }: { refId: StudyRefId }) {
  const site = studyRefSite(refId);
  return (
    <sup id={studyRefAnchor(refId)} className="methodik-cite">
      [
      {site.studies.map((study, index) => (
        <span key={study}>
          {index > 0 ? ", " : null}
          <a href={`#${studyAnchor(study)}`} className="methodik-cite-link">
            {study}
          </a>
        </span>
      ))}
      ]
    </sup>
  );
}
