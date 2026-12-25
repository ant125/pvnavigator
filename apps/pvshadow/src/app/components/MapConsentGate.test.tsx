// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { googleMapsScriptUrl, resetGoogleMapsLoaderForTests } from "@/lib/maps/googleMapsLoader";
import { installFakeGoogleMaps, uninstallFakeGoogleMaps } from "@/test/fakeGoogleMaps";
import DraggableMap from "./DraggableMapComponent";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetGoogleMapsLoaderForTests("idle");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  uninstallFakeGoogleMaps();
  resetGoogleMapsLoaderForTests("idle");
});

const mapsScripts = () => document.querySelectorAll('script[src^="https://maps.googleapis.com/"]');
const loadButton = () =>
  [...container.querySelectorAll("button")].find((b) => b.textContent === "Karte laden") as HTMLButtonElement;

describe("MapConsentGate", () => {
  it("requests nothing from Google before the user clicks", () => {
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} />));

    expect(container.querySelector("[data-map-consent='idle']")).not.toBeNull();
    expect(container.querySelector("[data-map-mode]")).toBeNull();
    expect(mapsScripts()).toHaveLength(0);
    expect(container.textContent).toContain("Google Maps (Google Ireland Limited)");
  });

  it("links the Google Maps end user terms, Google privacy policy and our privacy page", () => {
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} />));
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([
      "https://maps.google.com/help/terms_maps/",
      "https://policies.google.com/privacy",
      "https://pvnavigator.de/datenschutz",
    ]);
  });

  it("loads the Maps script once after the click and shows the map when Google reports ready", () => {
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} />));
    act(() => loadButton().click());

    expect(mapsScripts()).toHaveLength(1);
    expect(container.querySelector("[data-map-consent='loading']")).not.toBeNull();
    expect(loadButton()).toBeUndefined();

    const google = installFakeGoogleMaps({ loader: "keep" });
    act(() => (window as unknown as Record<string, () => void>).__pvshadowGoogleMapsReady());

    expect(container.querySelector("[data-map-mode]")).not.toBeNull();
    expect(google.maps).toHaveLength(1);
    expect(mapsScripts()).toHaveLength(1);
  });

  it("keeps the decision for the page visit: a second map renders without asking again", () => {
    installFakeGoogleMaps({ loader: "idle" });
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} />));
    act(() => loadButton().click());
    act(() => root.render(<><DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} /><DraggableMap initialCenter={{ lat: 49, lng: 12 }} /></>));

    expect(container.querySelectorAll("[data-map-mode]")).toHaveLength(2);
    expect(container.querySelector("[data-map-consent]")).toBeNull();
    expect(mapsScripts()).toHaveLength(0);
  });

  it("offers a retry when the script fails to load", () => {
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} />));
    act(() => loadButton().click());
    const script = mapsScripts()[0] as HTMLScriptElement;
    act(() => script.onerror?.(new Event("error")));

    expect(container.querySelector("[data-map-consent='error']")).not.toBeNull();
    expect(container.textContent).toContain("Die Karte konnte nicht geladen werden");
    expect(mapsScripts()).toHaveLength(0);
    expect(loadButton()).toBeDefined();
  });

  it("builds the script URL without the places library", () => {
    const url = new URL(googleMapsScriptUrl("test-key"));
    expect(url.origin + url.pathname).toBe("https://maps.googleapis.com/maps/api/js");
    expect(url.searchParams.get("libraries")).toBeNull();
    expect(url.searchParams.get("callback")).toBe("__pvshadowGoogleMapsReady");
  });
});
