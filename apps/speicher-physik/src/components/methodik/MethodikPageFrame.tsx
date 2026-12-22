import type { ReactNode } from "react";

import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import { METHODIK_ARTICLES } from "@/lib/methodik/catalog";

import { MethodikMobileNav, MethodikSideNav } from "./MethodikNav";
import { MethodikStickyChrome } from "./MethodikStickyChrome";

export function MethodikPageFrame({
  currentSlug,
  intro,
  toc,
  children,
}: {
  currentSlug?: string;
  /** Opening across the content and contents columns, above both. */
  intro?: ReactNode;
  toc?: ReactNode;
  children: ReactNode;
}) {
  const currentArticle = METHODIK_ARTICLES.find(
    (article) => article.slug === currentSlug
  );

  return (
    <MethodikStickyChrome>
      <MethodikMobileNav currentArticle={currentArticle} />
      <div
        className={
          toc
            ? "methodik-layout methodik-layout-with-toc"
            : "methodik-layout"
        }
      >
        <aside className="methodik-side hidden lg:block print:hidden">
          <div className="methodik-side-sticky">
            <MethodikSideNav currentSlug={currentSlug} />
          </div>
        </aside>
        {intro ? <div className="methodik-intro">{intro}</div> : null}
        <div className="methodik-main">{children}</div>
        {toc ? (
          <aside className="methodik-toc-rail hidden xl:block print:hidden">
            <div className="methodik-toc-sticky">{toc}</div>
          </aside>
        ) : null}
      </div>
    </MethodikStickyChrome>
  );
}
