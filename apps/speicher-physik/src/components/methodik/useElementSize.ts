"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Size of an element in CSS pixels. Charts use it as their viewBox, so that
 * text keeps its size at every width. Before the first measurement (server
 * render, no JavaScript) `initial` applies and the SVG is scaled to fit.
 */
export function useElementSize<T extends HTMLElement>(initial: {
  width: number;
  height: number;
}) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(initial);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, size] as const;
}
