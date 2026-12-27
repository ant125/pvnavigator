import type { ReactNode } from "react";

import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import { collectMethodikHeadings } from "@/lib/methodik/headings";

import { MethodikPageFrame } from "./MethodikPageFrame";
import { MethodikToc } from "./MethodikToc";
import { MethodikVersionBox } from "./MethodikVersionBox";

export function MethodikArticle({
  article,
  kicker = "Methodik",
  lead,
  headerExtra,
  children,
}: {
  article: MethodikArticleMeta;
  /** Category line above the title. Default: "Methodik". */
  kicker?: string;
  /** Short description under the title (optional). */
  lead?: ReactNode;
  /** Extra block between the title and the version box (optional). */
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  const headings = collectMethodikHeadings(children);

  return (
    <MethodikPageFrame
      currentSlug={article.slug}
      toc={<MethodikToc headings={headings} variant="aside" />}
    >
      <article className="methodik-print-wide">
        <header>
          <p className="methodik-kicker">{kicker}</p>
          <h1 className="methodik-title mt-2">{article.title}</h1>
          {lead ? <div className="mt-3 max-w-reading">{lead}</div> : null}
        </header>

        {headerExtra ? <div className="mt-6">{headerExtra}</div> : null}

        <div className="mt-6">
          <MethodikVersionBox article={article} />
        </div>

        <MethodikToc headings={headings} variant="inline" />

        <div className="methodik-article-body">{children}</div>
      </article>
    </MethodikPageFrame>
  );
}
