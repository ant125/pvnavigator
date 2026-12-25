// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installFakeGoogleMaps, latLng, uninstallFakeGoogleMaps } from "@/test/fakeGoogleMaps";

import DraggableMap from "./DraggableMapComponent";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let google: ReturnType<typeof installFakeGoogleMaps>;

beforeEach(() => {
  google = installFakeGoogleMaps();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  uninstallFakeGoogleMaps();
});

describe("DraggableMap", () => {
  it("keeps the existing defaults: zoom 19, hybrid, visible draggable marker, no click placement", () => {
    const onSelect = vi.fn();
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} onLocationSelect={onSelect} />));
    const [map] = google.maps;
    const [marker] = google.markers;
    expect(map.options).toEqual({ center: { lat: 48.1, lng: 11.5 }, zoom: 19, mapTypeId: "hybrid" });
    expect(marker.map).toBe(map);
    expect(marker.draggable).toBe(true);
    expect(map.listenerCount("click")).toBe(0);
    expect(container.querySelector("[data-map-mode]")?.getAttribute("data-map-mode")).toBe("default");

    marker.dragTo(48.2, 11.6);
    expect(onSelect).toHaveBeenCalledWith(48.2, 11.6);

    map.trigger("click", { latLng: latLng(1, 1) });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("follows a new address centre unless the marker was locked", () => {
    const onSelect = vi.fn();
    act(() => root.render(<DraggableMap initialCenter={{ lat: 48.1, lng: 11.5 }} onLocationSelect={onSelect} />));
    act(() => root.render(<DraggableMap initialCenter={{ lat: 49, lng: 12 }} onLocationSelect={onSelect} />));
    expect(google.markers[0].position.lat()).toBe(49);
    act(() =>
      root.render(<DraggableMap initialCenter={{ lat: 50, lng: 13 }} onLocationSelect={onSelect} lockMarkerPosition />)
    );
    expect(google.markers[0].position.lat()).toBe(49);
  });

  it("manual placement: overview zoom, hidden marker, a click places it and reports the position", () => {
    const onSelect = vi.fn();
    act(() =>
      root.render(
        <DraggableMap
          initialCenter={{ lat: 48.9, lng: 11.9 }}
          initialZoom={7}
          initialMarkerVisible={false}
          placeMarkerOnClick
          onLocationSelect={onSelect}
        />
      )
    );
    const [map] = google.maps;
    const [marker] = google.markers;
    expect(map.zoom).toBe(7);
    expect(marker.map).toBeNull();
    expect(container.querySelector("[data-map-mode]")?.getAttribute("data-map-mode")).toBe("manual-placement");

    map.trigger("click", { latLng: latLng(48.3, 11.7) });
    expect(marker.map).toBe(map);
    expect(marker.position.lat()).toBe(48.3);
    expect(onSelect).toHaveBeenCalledWith(48.3, 11.7);

    // Dragging the placed marker keeps working.
    marker.dragTo(48.31, 11.71);
    expect(onSelect).toHaveBeenLastCalledWith(48.31, 11.71);
  });
});
