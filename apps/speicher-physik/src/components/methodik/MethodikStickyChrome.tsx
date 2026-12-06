"use client";

import {
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";

/**
 * Keeps Methodik sticky rails aligned to the live sticky Header height and
 * hosts the docs typography scope without introducing a new overflow ancestor.
 */
export function MethodikStickyChrome({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const header = document.querySelector("header");
    if (!root || !(header instanceof HTMLElement)) return undefined;

    const sync = () => {
      const height = Math.ceil(header.getBoundingClientRect().height);
      root.style.setProperty("--methodik-sticky-top", `${height}px`);
    };

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    window.addEventListener("resize", sync);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="methodik-docs methodik-frame"
      style={
        {
          "--methodik-sticky-top": "3.75rem",
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}
