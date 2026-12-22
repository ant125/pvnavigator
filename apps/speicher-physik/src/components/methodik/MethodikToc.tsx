"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";

import type { MethodikTocItem } from "@/lib/methodik/headings";

type TocGroup = {
  heading: MethodikTocItem;
  children: MethodikTocItem[];
};

function groupHeadings(headings: readonly MethodikTocItem[]): TocGroup[] {
  const groups: TocGroup[] = [];
  for (const heading of headings) {
    if (heading.level === 2 || groups.length === 0) {
      groups.push({ heading, children: [] });
      continue;
    }
    groups[groups.length - 1].children.push(heading);
  }
  return groups;
}

function readCssLengthPx(
  element: HTMLElement,
  property: string,
  fallbackPx: number
): number {
  const raw = getComputedStyle(element).getPropertyValue(property).trim();
  if (raw.endsWith("px")) return Number.parseFloat(raw);
  if (raw.endsWith("rem")) return Number.parseFloat(raw) * 16;
  return fallbackPx;
}

/** Viewport probe matching heading scroll-margin (header + top inset + gap). */
function readScrollSpyProbe(): number {
  const docs = document.querySelector(".methodik-docs");
  if (docs instanceof HTMLElement) {
    return (
      readCssLengthPx(docs, "--methodik-sticky-top", 60) +
      readCssLengthPx(docs, "--methodik-content-top", 32) +
      readCssLengthPx(docs, "--methodik-anchor-gap", 12)
    );
  }
  const header = document.querySelector("header");
  if (header instanceof HTMLElement) {
    return Math.ceil(header.getBoundingClientRect().height) + 32 + 12;
  }
  return 60 + 32 + 12;
}

function resolveActiveId(headings: readonly MethodikTocItem[]): string {
  if (headings.length === 0) return "";
  // 1px tolerance: a heading scrolled to its anchor can land on a sub-pixel.
  const probe = readScrollSpyProbe() + 1;
  let current = headings[0].id;
  for (const heading of headings) {
    const element = document.getElementById(heading.id);
    if (!element) continue;
    if (element.getBoundingClientRect().top <= probe) {
      current = heading.id;
    }
  }
  return current;
}

function TocLink({
  heading,
  active,
  quiet = false,
  onNavigate,
}: {
  heading: MethodikTocItem;
  active: boolean;
  quiet?: boolean;
  onNavigate: (id: string) => void;
}) {
  const className = quiet
    ? active
      ? "methodik-toc-link methodik-toc-link-sub methodik-toc-link-active"
      : "methodik-toc-link methodik-toc-link-sub"
    : active
      ? "methodik-toc-link methodik-toc-link-active"
      : "methodik-toc-link";

  return (
    <a
      href={`#${heading.id}`}
      className={className}
      aria-current={active ? "location" : undefined}
      data-toc-id={heading.id}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        onNavigate(heading.id);
      }}
    >
      {heading.title}
    </a>
  );
}

export function MethodikToc({
  headings,
  variant,
  bySteps = false,
}: {
  headings: readonly MethodikTocItem[];
  variant: "inline" | "aside";
  /**
   * Landing page: number the entries by calculation step instead of counting
   * them, and keep the inline list closed until it is opened.
   */
  bySteps?: boolean;
}) {
  const [activeId, setActiveId] = useState<string>(headings[0]?.id ?? "");
  const navRef = useRef<HTMLElement>(null);
  const groups = groupHeadings(headings);

  const navigateTo = useCallback((id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const url = new URL(window.location.href);
    url.hash = id;
    window.history.pushState(null, "", url);
    setActiveId(id);
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  useEffect(() => {
    if (headings.length === 0) return undefined;

    const syncFromScroll = () => {
      setActiveId(resolveActiveId(headings));
    };

    const syncFromHash = () => {
      const hash = window.location.hash.replace(/^#/, "");
      if (hash && headings.some((heading) => heading.id === hash)) {
        setActiveId(hash);
        const target = document.getElementById(hash);
        if (target && typeof target.scrollIntoView === "function") {
          requestAnimationFrame(() => {
            target.scrollIntoView({ behavior: "auto", block: "start" });
          });
        }
        return;
      }
      syncFromScroll();
    };

    syncFromHash();
    window.addEventListener("scroll", syncFromScroll, { passive: true });
    window.addEventListener("hashchange", syncFromHash);
    window.addEventListener("resize", syncFromScroll);
    return () => {
      window.removeEventListener("scroll", syncFromScroll);
      window.removeEventListener("hashchange", syncFromHash);
      window.removeEventListener("resize", syncFromScroll);
    };
  }, [headings]);

  useEffect(() => {
    if (variant !== "aside" || !activeId || !navRef.current) return;
    const activeLink = navRef.current.querySelector<HTMLElement>(
      `[data-toc-id="${activeId}"]`
    );
    // Scroll the rail only. scrollIntoView would also move the page when the
    // rail starts below the first screen (landing page).
    const rail = navRef.current.closest(".methodik-toc-sticky");
    if (!activeLink || !rail) return;
    const link = activeLink.getBoundingClientRect();
    const view = rail.getBoundingClientRect();
    if (link.top < view.top) {
      rail.scrollTop -= view.top - link.top;
    } else if (link.bottom > view.bottom) {
      rail.scrollTop += link.bottom - view.bottom;
    }
  }, [activeId, variant]);

  if (headings.length === 0) return null;

  const list = (
    <ol
      className={[
        "methodik-toc-list",
        variant === "inline" ? "methodik-toc-list-inline" : "",
        bySteps ? "methodik-toc-list-steps" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {groups.map((group, index) => {
        const active = group.heading.id === activeId;
        const startsStep =
          index > 0 && group.heading.step !== groups[index - 1].heading.step;
        return (
          <li
            key={group.heading.id}
            data-step={
              bySteps && (index === 0 || startsStep)
                ? (group.heading.step ?? "")
                : undefined
            }
          >
            <TocLink
              heading={group.heading}
              active={active}
              onNavigate={navigateTo}
            />
            {group.children.length > 0 ? (
              <ol className="methodik-toc-sub">
                {group.children.map((child) => (
                  <li key={child.id}>
                    <TocLink
                      heading={child}
                      active={child.id === activeId}
                      quiet
                      onNavigate={navigateTo}
                    />
                  </li>
                ))}
              </ol>
            ) : null}
          </li>
        );
      })}
    </ol>
  );

  if (variant === "aside") {
    return (
      <nav
        ref={navRef}
        aria-label="Auf dieser Seite"
        className="methodik-toc-aside"
      >
        <p className="methodik-kicker-muted mb-2.5">Auf dieser Seite</p>
        {list}
      </nav>
    );
  }

  if (bySteps) {
    return (
      <nav aria-label="Inhalt" className="methodik-toc-inline xl:hidden">
        <details className="methodik-toc-details">
          <summary>Alle Abschnitte dieser Seite</summary>
          {list}
        </details>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Inhalt"
      className="methodik-toc-inline mt-7 border-t border-line pt-5 xl:hidden"
    >
      <p className="methodik-kicker-muted mb-2.5">Inhalt</p>
      {list}
    </nav>
  );
}
