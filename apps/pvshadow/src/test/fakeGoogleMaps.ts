import { resetGoogleMapsLoaderForTests } from "@/lib/maps/googleMapsLoader";

/**
 * Minimal in-memory stand-in for the google.maps objects DraggableMap uses.
 * Test helper only (not collected as a test file).
 */
type Listener = (event?: unknown) => void;
type LatLngLike = { lat: number | (() => number); lng: number | (() => number) };

export type FakeLatLng = { lat: () => number; lng: () => number };

export const latLng = (lat: number, lng: number): FakeLatLng => ({ lat: () => lat, lng: () => lng });

function toLatLng(value: LatLngLike): FakeLatLng {
  const lat = typeof value.lat === "function" ? value.lat() : value.lat;
  const lng = typeof value.lng === "function" ? value.lng() : value.lng;
  return latLng(lat, lng);
}

class Emitter {
  listeners = new Map<string, Listener[]>();
  addListener(event: string, fn: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
    return {
      remove: () => this.listeners.set(event, (this.listeners.get(event) ?? []).filter((f) => f !== fn)),
    };
  }
  listenerCount(event: string) {
    return this.listeners.get(event)?.length ?? 0;
  }
  trigger(event: string, payload?: unknown) {
    for (const fn of this.listeners.get(event) ?? []) fn(payload);
  }
}

export class FakeMap extends Emitter {
  center: FakeLatLng;
  zoom: number;
  mapTypeId: unknown;
  constructor(public element: HTMLElement, public options: { center: LatLngLike; zoom: number; mapTypeId: unknown }) {
    super();
    this.center = toLatLng(options.center);
    this.zoom = options.zoom;
    this.mapTypeId = options.mapTypeId;
    registry.maps.push(this);
  }
  setCenter(center: LatLngLike) {
    this.center = toLatLng(center);
  }
  setMapTypeId(id: unknown) {
    this.mapTypeId = id;
  }
}

export class FakeMarker extends Emitter {
  position: FakeLatLng;
  map: FakeMap | null;
  draggable: boolean;
  constructor(public options: { position: LatLngLike; map: FakeMap | null; draggable: boolean }) {
    super();
    this.position = toLatLng(options.position);
    this.map = options.map;
    this.draggable = options.draggable;
    registry.markers.push(this);
  }
  setPosition(position: LatLngLike) {
    this.position = toLatLng(position);
  }
  getPosition() {
    return this.position;
  }
  setMap(map: FakeMap | null) {
    this.map = map;
  }
  setDraggable(draggable: boolean) {
    this.draggable = draggable;
  }
  /** Simulates the user dragging the marker to a new position. */
  dragTo(lat: number, lng: number) {
    this.position = latLng(lat, lng);
    this.trigger("dragend");
  }
}

export class FakeGeocoder {
  calls: unknown[] = [];
  geocode(request: unknown) {
    this.calls.push(request);
  }
}

const registry = { maps: [] as FakeMap[], markers: [] as FakeMarker[] };

/**
 * Installs the fake and treats the map as already consented to, so map tests
 * render the map directly. Consent behaviour is tested in MapConsentGate.test.tsx.
 */
export function installFakeGoogleMaps({ loader = "ready" }: { loader?: "ready" | "idle" | "keep" } = {}) {
  registry.maps.length = 0;
  registry.markers.length = 0;
  (globalThis as unknown as { google: unknown }).google = {
    maps: { Map: FakeMap, Marker: FakeMarker, Geocoder: FakeGeocoder },
  };
  if (loader !== "keep") resetGoogleMapsLoaderForTests(loader);
  return registry;
}

export function uninstallFakeGoogleMaps() {
  delete (globalThis as unknown as { google?: unknown }).google;
  resetGoogleMapsLoaderForTests("idle");
}
