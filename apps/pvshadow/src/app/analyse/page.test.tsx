// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GEOCODE_MESSAGES, MANUAL_PLACEMENT_HINT } from "@/lib/geocode/messages";
import { installFakeGoogleMaps, latLng, uninstallFakeGoogleMaps } from "@/test/fakeGoogleMaps";

import AnalysePage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let google: ReturnType<typeof installFakeGoogleMaps>;
const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function button(text: string): HTMLButtonElement {
  const match = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  if (!match) throw new Error(`button not found: ${text}`);
  return match;
}

function type(name: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!input) throw new Error(`input not found: ${name}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const status = () => container.querySelector('[role="status"]');
const mapMode = () => container.querySelector("[data-map-mode]")?.getAttribute("data-map-mode") ?? null;

async function openAddressStepAndType() {
  act(() => root.render(<AnalysePage />));
  act(() => button("Einfamilienhaus").click());
  act(() => button("Weiter").click());
  type("plz", "80331");
  type("ort", "München");
  type("strasse", "Musterstraße");
  for (const partial of ["1", "12", "12a"]) {
    type("hausnummer", partial);
    await advance(200);
  }
  await advance(700);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  google = installFakeGoogleMaps();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  uninstallFakeGoogleMaps();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("AnalysePage address lookup", () => {
  it("looks up once after typing stops and shows the house at zoom 19", async () => {
    fetchMock.mockResolvedValue(
      json(200, { status: "OK", results: [{ geometry: { location: { lat: 48.137, lng: 11.575 } } }] })
    );
    await openAddressStepAndType();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      street: "Musterstraße",
      houseNumber: "12a",
      postalCode: "80331",
      city: "München",
    });
    expect(mapMode()).toBe("default");
    expect(google.maps[0].zoom).toBe(19);
    expect(google.markers[0].map).toBe(google.maps[0]);
    expect(container.textContent).toContain("Automatisch aus Adresse");
    expect(container.textContent).toContain("48.137000, 11.575000");
  });

  it("offers manual marker placement when the lookup is unavailable", async () => {
    fetchMock.mockResolvedValue(json(503, { status: "UNAVAILABLE" }));
    await openAddressStepAndType();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(status()?.getAttribute("aria-live")).toBe("polite");
    expect(status()?.textContent).toContain(GEOCODE_MESSAGES.UNAVAILABLE);
    expect(status()?.textContent).toContain(MANUAL_PLACEMENT_HINT);
    expect(mapMode()).toBe("manual-placement");
    const [map] = google.maps;
    const [marker] = google.markers;
    expect(map.zoom).toBe(7);
    expect(marker.map).toBeNull();

    act(() => map.trigger("click", { latLng: latLng(48.3, 11.7) }));
    expect(container.textContent).toContain("Marker manuell angepasst");
    expect(container.textContent).toContain("48.300000, 11.700000");
    // Same map instance: no jump to another zoom; marker stays draggable.
    expect(google.maps).toHaveLength(1);
    act(() => marker.dragTo(48.31, 11.71));
    expect(container.textContent).toContain("48.310000, 11.710000");
    // The user's position is the source of truth: no further lookups.
    await advance(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows the rate-limit message with the waiting time and allows a retry", async () => {
    fetchMock.mockResolvedValueOnce(json(429, { status: "RATE_LIMITED", retryAfterSeconds: 120 }, { "Retry-After": "120" }));
    await openAddressStepAndType();
    expect(status()?.textContent).toContain(GEOCODE_MESSAGES.RATE_LIMITED);
    expect(status()?.textContent).toContain("in etwa 2 Minuten");
    expect(status()?.textContent).not.toContain("einen Moment");
    expect(mapMode()).toBe("manual-placement");

    fetchMock.mockResolvedValueOnce(
      json(200, { status: "OK", results: [{ geometry: { location: { lat: 48.137, lng: 11.575 } } }] })
    );
    act(() => button("Adresse erneut suchen").click());
    await advance(700);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // An address result opens the normal house view (zoom 19).
    expect(mapMode()).toBe("default");
    expect(google.maps.at(-1)?.zoom).toBe(19);
    expect(status()?.textContent).toBe("");
  });

  it("offers manual placement when the address cannot be matched to a building", async () => {
    fetchMock.mockResolvedValue(json(422, { status: "NOT_PRECISE" }));
    await openAddressStepAndType();
    expect(status()?.textContent).toContain(GEOCODE_MESSAGES.NOT_PRECISE);
    expect(status()?.textContent).toContain(MANUAL_PLACEMENT_HINT);
    expect(status()?.textContent).not.toContain("Adresse erneut suchen");
    expect(mapMode()).toBe("manual-placement");
    act(() => google.maps[0].trigger("click", { latLng: latLng(48.3, 11.7) }));
    expect(container.textContent).toContain("Marker manuell angepasst");
  });

  it("lets a click place the marker when the lookup for an edited address fails", async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { status: "OK", results: [{ geometry: { location: { lat: 48.137, lng: 11.575 } } }] })
    );
    await openAddressStepAndType();
    expect(mapMode()).toBe("default");

    fetchMock.mockResolvedValueOnce(json(429, { status: "RATE_LIMITED", retryAfterSeconds: 30 }));
    type("hausnummer", "14");
    await advance(700);
    expect(status()?.textContent).toContain(GEOCODE_MESSAGES.RATE_LIMITED);
    // The marker still shows the previous address: the label must not claim otherwise.
    expect(container.textContent).not.toContain("Automatisch aus Adresse");
    expect(container.textContent).toContain("Position zur vorherigen Eingabe – bitte prüfen");
    // Same map (zoom 19, previous position), now with click placement.
    expect(google.maps).toHaveLength(1);
    expect(mapMode()).toBe("manual-placement");
    act(() => google.maps[0].trigger("click", { latLng: latLng(48.2, 11.6) }));
    expect(container.textContent).toContain("Marker manuell angepasst");
    expect(container.textContent).toContain("48.200000, 11.600000");
  });

  it("shows a field message and sends nothing for an invalid address", async () => {
    act(() => root.render(<AnalysePage />));
    act(() => button("Einfamilienhaus").click());
    act(() => button("Weiter").click());
    type("plz", "8033");
    type("ort", "München");
    type("strasse", "Musterstraße");
    type("hausnummer", "12");
    await advance(700);
    expect(status()?.textContent).toContain("fünfstellige Postleitzahl");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mapMode()).toBeNull();
  });
});
