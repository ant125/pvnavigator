// @vitest-environment jsdom
import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/calculate",
  useSearchParams: () => new URLSearchParams(),
}));

import SpeicherCalculatePage from "./page";

/*
  The real /calculate page in jsdom. Covers the page-owned parts of Batch F:
  the first-invalid-field focus effect, the ref objects handed to the form, the
  restored draft (a parent-driven change of the surfaces list). The reset
  handler is only reachable from the result step and is covered at form level. Network calls are never reached: every
  submit here fails validation first.
*/

const DRAFT_KEY = "pvn.speicher.calculateDraft.v1";
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

async function waitFor(condition: () => boolean, label: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const store = new Map<string, string>();

beforeEach(() => {
  // Node's own localStorage global shadows jsdom's; use a plain in-memory one.
  store.clear();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  // jsdom has no layout engine; the page scrolls the error box into view.
  Element.prototype.scrollIntoView = () => {};
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.scrollTo = () => {};
});

afterEach(() => {
  flushSync(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  store.clear();
});

function mount(strict: boolean) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const tree = <SpeicherCalculatePage />;
  flushSync(() => {
    root?.render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  });
  return { scope: container };
}

function submit(scope: HTMLElement) {
  const form = scope.querySelector("form");
  if (!form) throw new Error("form not found");
  flushSync(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

function exactStates(scope: HTMLElement): boolean[] {
  return [...scope.querySelectorAll<HTMLElement>("[id^='exact-angles-']")].map(
    (panel) => !panel.hidden
  );
}

describe.each([
  { label: "plain render", strict: false },
  { label: "React Strict Mode", strict: true },
])("calculate page field focus ($label)", ({ strict }) => {
  it("focuses the first invalid field after a failed submit", async () => {
    const { scope } = mount(strict);
    submit(scope);

    // Empty form: the first field in FOCUS_FIELD_ORDER with an error wins.
    await waitFor(
      () => document.activeElement?.id === "postalCode",
      "focus on the first invalid field"
    );
    expect(document.activeElement).toBe(scope.querySelector("#postalCode"));
  });

  it("moves focus to the next first-invalid field once the earlier one is fixed", async () => {
    const { scope } = mount(strict);
    submit(scope);
    await waitFor(() => document.activeElement?.id === "postalCode", "postalCode focus");

    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )?.set;
    const postal = scope.querySelector<HTMLInputElement>("#postalCode");
    if (!postal) throw new Error("postalCode not found");
    setValue?.call(postal, "86154");
    postal.dispatchEvent(new Event("input", { bubbles: true }));
    await nextFrame();
    submit(scope);

    await waitFor(
      () => document.activeElement?.id === "city",
      "focus on the next invalid field"
    );
  });

  it("does not move focus on re-renders that change neither errors nor lock state", async () => {
    const { scope } = mount(strict);
    submit(scope);
    await waitFor(() => document.activeElement?.id === "postalCode", "postalCode focus");

    // Unrelated state change in the page: toggling a PV plane panel.
    const street = scope.querySelector<HTMLInputElement>("#street");
    street?.focus();
    const toggle = scope.querySelector<HTMLButtonElement>(
      "button[aria-controls='exact-angles-0']"
    );
    toggle?.click();
    street?.focus();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement?.id).toBe("street");
  });
});

describe("calculate page parent-driven surface changes", () => {
  const surface = (kwp: number | null) => ({
    systemSizeKwP: kwp,
    tiltDeg: 30,
    azimuthDeg: 180,
  });
  const draft = (surfaces: Array<ReturnType<typeof surface>>) =>
    JSON.stringify({
      formData: { pvSurfaces: surfaces, postalCode: "86154", city: "Augsburg" },
      kwpInputStrings: surfaces.map((s) => (s.systemSizeKwP == null ? "" : String(s.systemSizeKwP))),
      azimuthInputStrings: surfaces.map(() => "180"),
      tiltInputStrings: surfaces.map(() => "30"),
    });

  it("restores a stored draft with several surfaces, all exact-angle panels collapsed", async () => {
    window.localStorage.setItem(DRAFT_KEY, draft([surface(10), surface(5), surface(3)]));
    const { scope } = mount(true);
    await waitFor(
      () => scope.querySelectorAll("[id^='exact-angles-']").length === 3,
      "draft surfaces"
    );
    expect(exactStates(scope)).toEqual([false, false, false]);
    expect(scope.querySelector<HTMLInputElement>("#pvLeistung-2")?.value).toBe("3");
  });

  it("does not bring an old open panel back after removing it and adding a plane", async () => {
    window.localStorage.setItem(DRAFT_KEY, draft([surface(10), surface(5)]));
    const { scope } = mount(false);
    await waitFor(
      () => scope.querySelectorAll("[id^='exact-angles-']").length === 2,
      "draft surfaces"
    );

    scope.querySelector<HTMLButtonElement>("button[aria-controls='exact-angles-1']")?.click();
    await nextFrame();
    expect(exactStates(scope)).toEqual([false, true]);

    // Remove the open plane, then add a new one through the form.
    const remove = [...scope.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Entfernen"
    );
    remove?.click();
    await nextFrame();
    [...scope.querySelectorAll("button")]
      .find((b) => b.textContent?.trim() === "+ Dachfläche")
      ?.click();
    await nextFrame();
    expect(exactStates(scope)).toEqual([false, false]);
  });
});
