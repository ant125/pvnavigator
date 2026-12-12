/**
 * @vitest-environment jsdom
 */
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const usePathname = vi.fn(() => "/calculate");

vi.mock("next/navigation", () => ({
  usePathname: () => usePathname(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children?: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { SpeicherShell } from "./SpeicherShell";
import { useReportHeaderCta } from "./headerCtaContext";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const shellProps = {
  authenticated: true,
  userEmail: "user@example.de",
  loginHref: "https://pvnavigator.de/anmelden",
  signupHref: "https://pvnavigator.de/konto-erstellen",
  accountHref: "https://pvnavigator.de/konto",
  signOutHref: "https://pvnavigator.de/auth/sign-out",
} as const;

function Reporter({ reset, isReport }: { reset: () => void; isReport: boolean }) {
  useReportHeaderCta(reset, isReport);
  return <div data-testid="reporter" />;
}

describe("header CTA reset registration", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    usePathname.mockReturnValue("/calculate");
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function render(node: ReactNode, strict = false) {
    act(() => {
      root.render(
        <SpeicherShell {...shellProps}>
          {strict ? <StrictMode>{node}</StrictMode> : node}
        </SpeicherShell>,
      );
    });
  }

  const newCalcButton = () =>
    Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent === "Neue Berechnung",
    ) ?? null;

  it("registers the reset callback and invokes it from the header", () => {
    const reset = vi.fn();
    render(<Reporter reset={reset} isReport />);
    const btn = newCalcButton();
    expect(btn).not.toBeNull();
    act(() => btn!.click());
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("replaces the callback so the latest reset is invoked, never a stale one", () => {
    const first = vi.fn();
    const second = vi.fn();
    render(<Reporter reset={first} isReport />);
    render(<Reporter reset={second} isReport />);
    act(() => newCalcButton()!.click());
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it("clears the callback and hides the CTA when the report ends", () => {
    const reset = vi.fn();
    render(<Reporter reset={reset} isReport />);
    expect(newCalcButton()).not.toBeNull();
    render(<Reporter reset={reset} isReport={false} />);
    expect(newCalcButton()).toBeNull();
    expect(reset).not.toHaveBeenCalled();
  });

  it("clears the callback and hides the CTA on unmount of the reporter", () => {
    const reset = vi.fn();
    render(<Reporter reset={reset} isReport />);
    expect(newCalcButton()).not.toBeNull();
    render(<div />);
    expect(newCalcButton()).toBeNull();
    expect(reset).not.toHaveBeenCalled();
  });

  it("does nothing when no reset callback is registered (click on results route-less state)", () => {
    render(<div />);
    expect(newCalcButton()).toBeNull();
  });

  it("keeps working under React Strict Mode double effects", () => {
    const reset = vi.fn();
    render(<Reporter reset={reset} isReport />, true);
    act(() => newCalcButton()!.click());
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("supports the results -> new calculation workflow", () => {
    const reset = vi.fn();
    render(<Reporter reset={reset} isReport />);
    act(() => newCalcButton()!.click());
    expect(reset).toHaveBeenCalledTimes(1);
    // page.tsx leaves the results step after reset
    render(<Reporter reset={reset} isReport={false} />);
    expect(newCalcButton()).toBeNull();
    // a new report registers again
    const reset2 = vi.fn();
    render(<Reporter reset={reset2} isReport />);
    act(() => newCalcButton()!.click());
    expect(reset2).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
