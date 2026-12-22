"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import {
  getMethodikArticlesByGroup,
  type MethodikArticleMeta,
} from "@/lib/methodik/catalog";

function navLinkClass(active: boolean): string {
  return active
    ? "methodik-nav-link methodik-nav-link-active"
    : "methodik-nav-link";
}

export function MethodikSideNav({
  currentSlug,
}: {
  currentSlug?: string;
}) {
  const pathname = usePathname();
  const groups = getMethodikArticlesByGroup();
  const overviewActive = pathname === "/methodik";
  const referenzActive = pathname === "/methodik/referenz";

  return (
    <nav aria-label="Dokumentation" className="methodik-nav">
      <p className="methodik-kicker-muted mb-2.5">Dokumentation</p>
      <ul className="space-y-0.5">
        <li>
          <Link href="/methodik" className={navLinkClass(overviewActive)}>
            Übersicht
          </Link>
        </li>
        <li>
          <Link href="/methodik/referenz" className={navLinkClass(referenzActive)}>
            Referenz
          </Link>
        </li>
      </ul>
      {groups.map(({ group, articles }) => (
        <div key={group.id} className="mt-5">
          <p className="methodik-kicker-muted mb-1.5">{group.title}</p>
          <ul className="space-y-0.5">
            {articles.map((article) => (
              <li key={article.slug}>
                <Link
                  href={`/methodik/${article.slug}`}
                  className={navLinkClass(currentSlug === article.slug)}
                >
                  {article.navTitle}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function MethodikMobileNav({
  currentArticle,
}: {
  currentArticle?: MethodikArticleMeta;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const currentLabel =
    currentArticle?.navTitle ??
    (pathname === "/methodik/referenz" ? "Referenz" : "Methodik");

  return (
    <div className="methodik-mobile-nav lg:hidden">
      <button
        type="button"
        className="flex w-full items-center justify-between border-b border-line bg-surface px-layout-gap py-3 text-left text-sm font-medium text-ink"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="min-w-0 truncate">{currentLabel}</span>
        <span className="methodik-kicker-muted shrink-0">
          {open ? "Schließen" : "Menü"}
        </span>
      </button>
      {open ? (
        <div className="border-b border-line bg-surface px-layout-gap py-4">
          <MethodikSideNav currentSlug={currentArticle?.slug} />
        </div>
      ) : null}
    </div>
  );
}
