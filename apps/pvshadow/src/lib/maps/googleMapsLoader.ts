"use client";

import { useSyncExternalStore } from "react";

/**
 * Loads the Google Maps JavaScript API only after the user asked for it
 * (click on "Karte laden"). Nothing is requested from Google before that.
 *
 * The decision is kept in memory for the current page visit only: no cookie,
 * no localStorage. A reload asks again.
 */
export type GoogleMapsStatus = "idle" | "loading" | "ready" | "error";

const CALLBACK_NAME = "__pvshadowGoogleMapsReady";

let status: GoogleMapsStatus = "idle";
const listeners = new Set<() => void>();

function setStatus(next: GoogleMapsStatus) {
  status = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function mapsAvailable(): boolean {
  const g = (globalThis as { google?: { maps?: { Map?: unknown } } }).google;
  return typeof g?.maps?.Map === "function";
}

export function googleMapsScriptUrl(apiKey: string | undefined): string {
  const params = new URLSearchParams({ callback: CALLBACK_NAME });
  if (apiKey) params.set("key", apiKey);
  return `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
}

/** Called from the explicit user action only. */
export function loadGoogleMapsAfterConsent(): void {
  if (status === "loading" || status === "ready") return;
  if (mapsAvailable()) {
    setStatus("ready");
    return;
  }

  setStatus("loading");
  const w = window as unknown as Record<string, unknown>;
  w[CALLBACK_NAME] = () => setStatus(mapsAvailable() ? "ready" : "error");

  const script = document.createElement("script");
  script.src = googleMapsScriptUrl(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  script.async = true;
  script.dataset.googleMaps = "consented";
  script.onerror = () => {
    script.remove();
    setStatus("error");
  };
  document.head.appendChild(script);
}

export function useGoogleMapsStatus(): GoogleMapsStatus {
  return useSyncExternalStore(subscribe, () => status, () => "idle");
}

/** Test helper: reset the in-memory state between tests. */
export function resetGoogleMapsLoaderForTests(initial: GoogleMapsStatus = "idle"): void {
  status = initial;
  delete (window as unknown as Record<string, unknown>)[CALLBACK_NAME];
  document.querySelectorAll("script[data-google-maps]").forEach((s) => s.remove());
}
