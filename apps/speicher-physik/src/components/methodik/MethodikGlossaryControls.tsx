"use client";

import { useEffect, useId, useMemo, useState } from "react";

import {
  getReferenzGlossaryLetterGroups,
  referenzGlossaryLetterAnchor,
  referenzGlossarySearchText,
} from "@/lib/methodik/referenzGlossary";

/**
 * Client-only glossary chrome: search + A–Z jump links.
 * Term HTML stays server-rendered; this component only toggles visibility.
 */
export function MethodikGlossaryControls() {
  const searchId = useId();
  const groups = useMemo(() => getReferenzGlossaryLetterGroups(), []);
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase("de-DE");

  const visibleIds = useMemo(() => {
    const all = groups.flatMap((group) => group.terms);
    if (!normalized) return new Set(all.map((term) => term.id));
    const ids = new Set<string>();
    for (const term of all) {
      if (referenzGlossarySearchText(term).includes(normalized)) {
        ids.add(term.id);
      }
    }
    return ids;
  }, [groups, normalized]);

  useEffect(() => {
    for (const group of groups) {
      if (!group.active) continue;
      for (const term of group.terms) {
        const node = document.getElementById(term.id);
        if (!(node instanceof HTMLElement)) continue;
        const show = visibleIds.has(term.id);
        node.hidden = !show;
        if (show) node.removeAttribute("aria-hidden");
        else node.setAttribute("aria-hidden", "true");
      }
      const section = document.getElementById(
        referenzGlossaryLetterAnchor(group.letter)
      );
      if (section instanceof HTMLElement) {
        const letterVisible = group.terms.some((term) =>
          visibleIds.has(term.id)
        );
        section.hidden = !letterVisible;
      }
    }
  }, [groups, visibleIds]);

  const matchCount = visibleIds.size;
  const totalCount = groups.reduce((sum, group) => sum + group.terms.length, 0);

  return (
    <div className="max-w-reading border border-line-soft bg-surface-muted p-3 sm:p-4">
      <label htmlFor={searchId} className="methodik-kicker-muted block">
        Glossarsuche
      </label>
      <input
        id={searchId}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Begriff suchen…"
        className="mt-2 w-full border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-line-strong"
        autoComplete="off"
      />
      <p className="mt-2 text-xs text-ink-muted">
        {normalized
          ? `${matchCount.toLocaleString("de-DE")} von ${totalCount.toLocaleString("de-DE")} Begriffen`
          : `${totalCount.toLocaleString("de-DE")} Begriffe · Suche filtert nur die Anzeige`}
      </p>

      <nav
        aria-label="Glossar A bis Z"
        className="mt-4 flex flex-wrap gap-1 border-t border-line pt-3"
      >
        {groups.map((group) => {
          const letterHasVisible =
            group.active &&
            group.terms.some((term) => visibleIds.has(term.id));
          if (!group.active || (!letterHasVisible && normalized)) {
            return (
              <span
                key={group.letter}
                className="inline-flex h-8 w-8 items-center justify-center text-xs font-medium text-ink-muted/40"
                aria-hidden
              >
                {group.letter}
              </span>
            );
          }
          return (
            <a
              key={group.letter}
              href={`#${referenzGlossaryLetterAnchor(group.letter)}`}
              className="inline-flex h-8 w-8 items-center justify-center border border-line bg-surface text-xs font-semibold text-accent transition-colors hover:border-line-strong hover:text-accent-hover"
            >
              {group.letter}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
