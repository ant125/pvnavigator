import type { ReactNode } from "react";

export function MethodikDownloadBox({
  title,
  description,
  href,
  fileLabel,
  children,
}: {
  title: string;
  description: string;
  href: string;
  fileLabel: string;
  children?: ReactNode;
}) {
  return (
    <aside className="methodik-panel my-6 px-4 py-4 sm:px-5">
      <p className="methodik-kicker-muted">CSV-Datei</p>
      <p className="mt-1.5 text-base font-semibold text-ink">{title}</p>
      <p className="mt-2 max-w-reading text-sm leading-relaxed text-ink-secondary">
        {description}
      </p>
      <p className="mt-3">
        <a
          href={href}
          download
          className="text-sm font-medium text-accent transition-colors hover:text-accent-hover"
        >
          {fileLabel} herunterladen
        </a>
      </p>
      {children ? <div className="mt-4">{children}</div> : null}
    </aside>
  );
}
