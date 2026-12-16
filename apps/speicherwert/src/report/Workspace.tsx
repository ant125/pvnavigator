"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Same column bar as the SPEICHERGRENZE workspace (formStyles.ts). */
export const COLUMN_BAR =
  "flex items-center justify-between gap-2 bg-accent px-3.5 py-2.5 font-mono text-base font-bold uppercase leading-none tracking-[0.08em] text-white";

const DESKTOP_QUERY = "(min-width: 1024px)";

/** Prevents a pointer click from leaving a focus ring (keyboard focus stays). */
export function suppressPointerFocus(event: React.MouseEvent) {
  event.preventDefault();
}

/**
 * Two-column workspace: inputs (01) left, result (02) right. Below `lg` the
 * inputs column is hidden and opens as a modal panel, as on SPEICHERGRENZE.
 * With `inputsFirst` (nothing calculated yet) it stays visible above the result
 * column instead, so the fields the page asks for are on screen.
 */
export function Workspace({
  inputs,
  result,
  inputsFirst = false,
}: {
  inputs: ReactNode;
  result: ReactNode;
  inputsFirst?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const scrollYRef = useRef(0);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  function openInputs() {
    scrollYRef.current = window.scrollY;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    panel?.querySelector<HTMLElement>("[data-close-inputs]")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const focusables = [
        ...panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.getClientRects().length > 0);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.scrollTo(0, scrollYRef.current);
      previousFocusRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => {
      if (media.matches) setOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return (
    <>
      {inputsFirst ? null : (
        <button
          type="button"
          className="sw-mobile-inputs mb-3 inline-flex border border-line bg-transparent px-3 py-1.5 text-left text-sm font-medium text-ink-secondary lg:hidden"
          aria-controls="inputs-panel"
          aria-expanded={open}
          onMouseDown={suppressPointerFocus}
          onClick={openInputs}
        >
          Eingabedaten anzeigen
        </button>
      )}
      {open ? (
        <button
          type="button"
          className="sw-form-backdrop lg:hidden"
          aria-label="Eingabedaten schließen"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(22rem,32%)_minmax(0,68%)] lg:items-start lg:gap-column-gap">
        <section
          ref={panelRef}
          id="inputs-panel"
          aria-label="Eingabedaten"
          role={open ? "dialog" : undefined}
          aria-modal={open ? true : undefined}
          className={`${inputsFirst ? "" : "sw-form-column "}sw-form-pin min-w-0 rounded-none border border-line bg-surface${
            open ? " sw-form-dialog-open" : ""
          }`}
        >
          <header className={`${COLUMN_BAR} shrink-0`}>
            <p className="flex min-w-0 items-center gap-2">
              <span>01</span>
              <span>Eingabedaten</span>
            </p>
            {inputsFirst ? null : (
              <button
                type="button"
                data-close-inputs
                className="-mr-1 inline-flex min-h-9 shrink-0 items-center px-2 font-mono text-base font-bold text-white lg:hidden"
                aria-label="Eingabedaten schließen"
                onMouseDown={suppressPointerFocus}
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            )}
          </header>
          <div className="sw-form-body p-panel-gap">{inputs}</div>
        </section>

        <section
          aria-label="Ergebnisbereich"
          className="min-w-0 overflow-visible rounded-none border border-line bg-surface"
        >
          <header className={COLUMN_BAR}>
            <p className="flex min-w-0 items-center gap-2">
              <span>02</span>
              <span>Ergebnis</span>
            </p>
          </header>
          <div className="min-w-0">{result}</div>
        </section>
      </div>
    </>
  );
}
