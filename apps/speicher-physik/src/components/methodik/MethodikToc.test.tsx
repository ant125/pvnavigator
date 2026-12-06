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
});
