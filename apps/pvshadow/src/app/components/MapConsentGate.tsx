"use client";

import type { ReactNode } from "react";
import { loadGoogleMapsAfterConsent, useGoogleMapsStatus } from "@/lib/maps/googleMapsLoader";
import {
  GOOGLE_MAPS_END_USER_TERMS_URL,
  GOOGLE_PRIVACY_POLICY_URL,
  HUB_DATENSCHUTZ_URL,
} from "@/lib/legalLinks";

const linkClass = "underline underline-offset-2 hover:text-slate-200";

/**
 * Shows the map only after the user explicitly asked for it. Until then no
 * request goes to Google (script, tiles or fonts).
 */
export default function MapConsentGate({ children }: { children: ReactNode }) {
  const status = useGoogleMapsStatus();
  if (status === "ready") return <>{children}</>;

  return (
    <div
      className="w-full h-full overflow-auto flex flex-col items-center justify-center gap-3 p-4 text-center"
      data-map-consent={status}
    >
      <p className="max-w-md text-xs sm:text-sm text-slate-300">
        Die Karte wird von Google Maps (Google Ireland Limited) geladen. Dabei werden Ihre IP-Adresse und technische
        Angaben Ihres Browsers an Google übermittelt, möglicherweise auch in die USA.
      </p>
      {status === "error" && (
        <p className="text-xs text-amber-300">Die Karte konnte nicht geladen werden. Bitte versuchen Sie es erneut.</p>
      )}
      <button
        type="button"
        onClick={loadGoogleMapsAfterConsent}
        disabled={status === "loading"}
        className="px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-sm font-semibold text-slate-50"
      >
        {status === "loading" ? "Karte wird geladen …" : "Karte laden"}
      </button>
      <p className="max-w-md text-[11px] leading-snug text-slate-400">
        Für Google Maps gelten die{" "}
        <a className={linkClass} href={GOOGLE_MAPS_END_USER_TERMS_URL} target="_blank" rel="noopener noreferrer">
          Zusätzlichen Nutzungsbedingungen für Google Maps
        </a>{" "}
        und die{" "}
        <a className={linkClass} href={GOOGLE_PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer">
          Datenschutzerklärung von Google
        </a>
        . Mehr in unserer{" "}
        <a className={linkClass} href={HUB_DATENSCHUTZ_URL} target="_blank" rel="noopener noreferrer">
          Datenschutzerklärung
        </a>
        .
      </p>
    </div>
  );
}
