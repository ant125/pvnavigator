// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const { recordClick, recordShown } = vi.hoisted(() => ({
  recordClick: vi.fn(async (): Promise<"saved" | "failed"> => "saved"),
  recordShown: vi.fn(async () => {}),
}));
vi.mock("@/app/actions/trustpilot", () => ({
  recordTrustpilotClick: recordClick,
  recordTrustpilotShown: recordShown,
}));

import { TrustpilotInvitation } from "./TrustpilotInvitation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let root: Root;

async function render(show: boolean, recordShownProp = true) {
  await act(async () => {
    root.render(<TrustpilotInvitation show={show} recordShown={recordShownProp} />);
  });
}
const isVisible = () => container.querySelector(".hub-trustpilot") !== null;

async function dismiss() {
  await act(async () => {
    container.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

beforeEach(() => {
  recordClick.mockClear();
  recordClick.mockImplementation(async () => "saved");
  recordShown.mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("TrustpilotInvitation visibility", () => {
  it("initial show=true renders the invitation and records the display once", async () => {
    await render(true);
    expect(isVisible()).toBe(true);
    expect(recordShown).toHaveBeenCalledTimes(1);
  });

  it("initial show=false renders nothing and records nothing", async () => {
    await render(false);
    expect(isVisible()).toBe(false);
    expect(recordShown).not.toHaveBeenCalled();
  });

  it("initial show=false stays hidden when show later becomes true", async () => {
    await render(false);
    await render(true);
    expect(isVisible()).toBe(false);
    expect(recordShown).not.toHaveBeenCalled();
  });

  it("user dismissal (click saved) hides the invitation", async () => {
    await render(true);
    await dismiss();
    expect(recordClick).toHaveBeenCalledTimes(1);
    expect(isVisible()).toBe(false);
  });

  it("failed click save keeps the invitation and shows the alert", async () => {
    recordClick.mockImplementation(async () => "failed");
    await render(true);
    await dismiss();
    expect(isVisible()).toBe(true);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("show true→false hides the invitation", async () => {
    await render(true);
    await render(false);
    expect(isVisible()).toBe(false);
  });

  it("show true→false→true does not bring the invitation back", async () => {
    await render(true);
    await render(false);
    await render(true);
    expect(isVisible()).toBe(false);
  });

  it("show stays true across re-renders: invitation remains and display is recorded once", async () => {
    await render(true);
    await render(true);
    expect(isVisible()).toBe(true);
    expect(recordShown).toHaveBeenCalledTimes(1);
  });

  it("dismissal followed by show prop changes stays hidden", async () => {
    await render(true);
    await dismiss();
    await render(false);
    await render(true);
    expect(isVisible()).toBe(false);
  });
});
