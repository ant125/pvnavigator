"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";

export type CalculateHeaderStatus =
  | "input"
  | "calculating"
  | "complete"
  | "editing"
  | "stale";

type HeaderCtaContextValue = {
  reportActive: boolean;
  setReportActive: (active: boolean) => void;
  resetRef: MutableRefObject<(() => void) | null>;
  /** Stable setter owned by the Provider; the only writer of resetRef. */
  setReset: (fn: (() => void) | null) => void;
};

const HeaderCtaContext = createContext<HeaderCtaContextValue | null>(null);

/** Lets the calculator report drive the header CTA without changing routes. */
export function useReportHeaderCta(reset: () => void, isReport: boolean) {
  const ctx = useContext(HeaderCtaContext);
  const setReportActive = ctx?.setReportActive;
  const setReset = ctx?.setReset;

  useEffect(() => {
    if (!setReportActive || !setReset) return;
    setReportActive(isReport);
    setReset(isReport ? reset : null);
    return () => {
      setReportActive(false);
      setReset(null);
    };
  }, [setReportActive, setReset, isReport, reset]);
}

export function HeaderCtaProvider({ children }: { children: ReactNode }) {
  const [reportActive, setReportActive] = useState(false);
  const resetRef = useRef<(() => void) | null>(null);
  const setReset = useCallback((fn: (() => void) | null) => {
    resetRef.current = fn;
  }, []);

  return (
    <HeaderCtaContext.Provider
      value={{
        reportActive,
        setReportActive,
        resetRef,
        setReset,
      }}
    >
      {children}
    </HeaderCtaContext.Provider>
  );
}

export function useHeaderCtaState() {
  const ctx = useContext(HeaderCtaContext);
  return {
    reportActive: ctx?.reportActive ?? false,
    resetRef: ctx?.resetRef,
  };
}
