/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MethodikToc } from "./MethodikToc";

const headings = [
  { id: "wetter", title: "Wetterdaten", level: 2 as const },
  { id: "speicher", title: "Speicher", level: 2 as const },
  { id: "grenzen", title: "Grenzen", level: 3 as const },
];

describe("MethodikToc", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/methodik");
  });

  it("updates the URL hash and scrolls to the chosen heading", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    const wetter = document.createElement("h2");
    wetter.id = "wetter";
    document.body.appendChild(wetter);
    const scrollIntoView = vi.fn();
    wetter.scrollIntoView = scrollIntoView;

    act(() => {
      root.render(<MethodikToc headings={headings} variant="aside" />);
    });

    const link = host.querySelector<HTMLAnchorElement>('a[href="#wetter"]');
    expect(link).not.toBeNull();
    act(() => {
      link?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true })
      );
    });

    expect(window.location.hash).toBe("#wetter");
    expect(scrollIntoView).toHaveBeenCalled();
    expect(link?.getAttribute("aria-current")).toBe("location");

    wetter.remove();
  });

  it("does not scroll the page to show the active entry on load", () => {
    host = document.createElement("div");
    host.className = "methodik-toc-sticky";
    document.body.appendChild(host);
    root = createRoot(host);
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;

    act(() => {
      root.render(<MethodikToc headings={headings} variant="aside" />);
    });

    Element.prototype.scrollIntoView = original;
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("numbers entries by step and keeps the inline list closed on the landing page", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const steps = [
      { id: "wetter", title: "Wetterdaten", level: 2 as const, step: 1 },
      { id: "verbraucher", title: "Verbraucher", level: 2 as const, step: 1 },
      { id: "modell", title: "Batteriemodell", level: 2 as const, step: 2 },
      { id: "grenzen", title: "Modellgrenzen", level: 2 as const },
    ];

    act(() => {
      root.render(<MethodikToc headings={steps} variant="inline" bySteps />);
    });

    expect(
      [...host.querySelectorAll("li")].map((li) => li.getAttribute("data-step"))
    ).toEqual(["1", null, "2", ""]);
    expect(host.querySelector("details")?.open).toBe(false);
    expect(host.querySelectorAll("details a")).toHaveLength(4);
  });
});
