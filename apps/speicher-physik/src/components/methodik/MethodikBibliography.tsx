import {
  REFERENZ_SOURCES,
  referenzCiteAnchor,
  referenzSourceAnchor,
  resolveReferenzSourceLinks,
  type ReferenzSource,
} from "@/lib/methodik/referenzSources";

export type MethodikBacklink = {
  sourceNumber: number;
  citeId: string;
  label: string;
};

const linkClass =
  "font-medium text-accent underline underline-offset-4 transition-colors hover:text-accent-hover";

/**
 * Numbered bibliography with registry URLs, verified deep links, and backlinks.
 */
export function MethodikBibliography({
  backlinks,
  sources = REFERENZ_SOURCES,
}: {
  backlinks: readonly MethodikBacklink[];
  sources?: readonly ReferenzSource[];
}) {
  return (
    <ol className="methodik-bibliography max-w-reading list-none space-y-6 p-0">
      {sources.map((source) => {
        const resourceLinks = resolveReferenzSourceLinks(
          source.registryId,
          source.pageRefIds
        );
        const sites = backlinks.filter(
          (link) => link.sourceNumber === source.number
        );
        return (
          <li
            key={source.number}
            id={referenzSourceAnchor(source.number)}
            className="methodik-anchor-target"
          >
            <p className="text-sm font-semibold text-ink">
              <span className="font-mono tabular-nums text-accent-text">
                [{source.number}]
              </span>{" "}
              {source.bibliographic.heading}
            </p>
            {source.bibliographic.lines.map((line) => (
              <p
                key={line}
                className="mt-1.5 text-sm leading-relaxed text-ink-secondary"
              >
                {line}
              </p>
            ))}
            {resourceLinks.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {resourceLinks.map((link) => (
                  <li
                    key={`${link.kind}-${link.url}`}
                    className="text-sm leading-relaxed text-ink-secondary"
                  >
                    <span className="font-medium text-ink">{link.label}:</span>{" "}
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={linkClass}
                    >
                      {link.detail && link.kind === "doi"
                        ? link.detail
                        : link.url}
                    </a>
                    {link.detail && link.kind !== "doi" ? (
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {link.detail}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {source.bibliographic.classification ? (
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                Einordnung: {source.bibliographic.classification}
              </p>
            ) : null}
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Verwendung: {source.bibliographic.usage}
            </p>
            {sites.length > 0 ? (
              <p className="mt-2 text-xs text-ink-muted">
                Zitiert in:{" "}
                {sites.map((site, index) => (
                  <span key={site.citeId}>
                    {index > 0 ? ", " : null}
                    <a
                      href={`#${referenzCiteAnchor(site.citeId)}`}
                      className="text-accent underline underline-offset-2 transition-colors hover:text-accent-hover"
                    >
                      {site.label}
                    </a>
                  </span>
                ))}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
