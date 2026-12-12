import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

import { InfoBackButton } from "./InfoBackButton";

type LinkProps = { href: string; onClick: (e: { preventDefault: () => void }) => void };

function stubBrowser(opts: { referrer: string; historyLength: number; entryUrl: string }) {
  const back = vi.fn();
  vi.stubGlobal("window", {
    location: { href: "https://pvnavigator.de/kontakt" },
    history: { length: opts.historyLength, back },
  });
  vi.stubGlobal("document", { referrer: opts.referrer });
  vi.stubGlobal("performance", { getEntriesByType: () => [{ name: opts.entryUrl }] });
  return back;
}

function click() {
  const el = InfoBackButton() as ReactElement<LinkProps>;
  const preventDefault = vi.fn();
  el.props.onClick({ preventDefault });
  return { el, preventDefault };
}

afterEach(() => vi.unstubAllGlobals());

describe("InfoBackButton", () => {
  it("keeps href fallback to / (rendered via next/link)", () => {
    const el = InfoBackButton() as ReactElement<LinkProps>;
    expect(el.props.href).toBe("/");
  });

  it("internal referrer: prevents default (so Link does not navigate) and calls history.back once", () => {
    const back = stubBrowser({
      referrer: "https://pvnavigator.de/",
      historyLength: 3,
      entryUrl: "https://pvnavigator.de/kontakt",
    });
    const { preventDefault } = click();
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("direct visit: does not prevent default, so Link navigates to the / fallback; no history.back", () => {
    const back = stubBrowser({
      referrer: "",
      historyLength: 1,
      entryUrl: "https://pvnavigator.de/kontakt",
    });
    const { preventDefault } = click();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });

  it("external referrer: falls back to / without history.back", () => {
    const back = stubBrowser({
      referrer: "https://example.com/",
      historyLength: 4,
      entryUrl: "https://pvnavigator.de/kontakt",
    });
    const { preventDefault } = click();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
  });
});
