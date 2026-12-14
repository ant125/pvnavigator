"use client";

import { useEffect, useRef, useState } from "react";

import { suppressPointerFocus } from "./Workspace";

export const RESULT_SECTIONS = [
  { id: "wert-overview", label: "Überblick" },
  { id: "wert-sizes", label: "Speichergröße" },
  { id: "wert-breakdown", label: "Aufschlüsselung" },
  { id: "wert-basis", label: "Annahmen" },
] as const;

/** Header + tab bar + gap; must match `.sw-result-anchor` scroll-margin. */
function spyOffsetPx(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
  probe.style.height =
    "calc(var(--spacing-sw-header) + var(--spacing-sw-result-nav) + var(--spacing-sw-result-anchor-gap))";
  document.documentElement.appendChild(probe);
  const px = probe.getBoundingClientRect().height;
  probe.remove();
  return px;
}

/** Sticky section tabs with scroll tracking, as on the SPEICHERGRENZE result. */
export function ResultNavigation() {
  const [activeId, setActiveId] = useState<string>(RESULT_SECTIONS[0].id);
  const pinnedRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => {
      if (pinnedRef.current) return;
      const spy = spyOffsetPx() + 1;
      let current: string = RESULT_SECTIONS[0].id;
      for (const section of RESULT_SECTIONS) {
        const element = document.getElementById(section.id);
        if (element && element.getBoundingClientRect().top <= spy) current = section.id;
      }
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setActiveId(atBottom ? RESULT_SECTIONS[RESULT_SECTIONS.length - 1].id : current);
    };
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <nav aria-label="Ergebnisbereiche" className="sw-result-nav">
      <ul className="flex min-w-0 flex-nowrap gap-1 overflow-x-auto [scrollbar-width:thin]">
        {RESULT_SECTIONS.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id} className="shrink-0">
              <a
                href={`#${item.id}`}
                aria-current={active ? "location" : undefined}
                className={`inline-flex min-h-11 cursor-pointer items-center border-b-2 px-[0.6875rem] py-3 font-mono text-[11px] font-bold uppercase leading-none tracking-[0.09em] ${
                  active
                    ? "border-accent text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
                onMouseDown={suppressPointerFocus}
                onClick={(event) => {
                  const target = document.getElementById(item.id);
                  if (!target) return;
                  event.preventDefault();
                  pinnedRef.current = item.id;
                  setActiveId(item.id);
                  target.scrollIntoView({ behavior: "smooth", block: "start" });
                  history.replaceState(null, "", `#${item.id}`);
                  if (timerRef.current !== null) window.clearTimeout(timerRef.current);
                  timerRef.current = window.setTimeout(() => {
                    pinnedRef.current = null;
                  }, 1000);
                }}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
