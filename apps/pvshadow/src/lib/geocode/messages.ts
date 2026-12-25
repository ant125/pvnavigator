/**
 * Response codes of POST /api/geocode and their fixed German texts.
 * The server never forwards text from Google; the client shows only these.
 */
export type GeocodeResponseCode =
  | "OK"
  | "INVALID_ADDRESS"
  | "INVALID_REQUEST"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "NOT_PRECISE"
  | "POSTAL_CODE_MISMATCH"
  | "RATE_LIMITED"
  | "UNAVAILABLE";

export const GEOCODE_MESSAGES: Record<Exclude<GeocodeResponseCode, "OK" | "INVALID_ADDRESS">, string> = {
  INVALID_REQUEST:
    "Die Anfrage konnte nicht verarbeitet werden. Bitte laden Sie die Seite neu und versuchen Sie es erneut.",
  FORBIDDEN:
    "Die Anfrage wurde aus Sicherheitsgründen abgelehnt. Bitte laden Sie die Seite neu und versuchen Sie es erneut.",
  NOT_FOUND:
    "Zu dieser Adresse wurde kein Standort gefunden. Bitte prüfen Sie Straße, Hausnummer, Postleitzahl und Ort.",
  NOT_PRECISE:
    "Die Adresse konnte keinem einzelnen Gebäude genau zugeordnet werden. Bitte prüfen Sie Straße und Hausnummer.",
  POSTAL_CODE_MISMATCH:
    "Die Postleitzahl passt nicht zur gefundenen Adresse. Bitte prüfen Sie Postleitzahl und Ort.",
  RATE_LIMITED: "Zu viele Adressabfragen in kurzer Zeit.",
  UNAVAILABLE: "Die Adresssuche ist vorübergehend nicht verfügbar.",
};

/** Used when no waiting time is known. */
export const RETRY_LATER_HINT = "Bitte warten Sie einen Moment und versuchen Sie es erneut.";

export const MANUAL_PLACEMENT_HINT =
  "Sie können Ihr Haus stattdessen direkt auf der Karte markieren: Klicken Sie auf Ihr Dach und verschieben Sie den Marker bei Bedarf.";

/** "in etwa 3 Minuten" style wait text for a Retry-After value in seconds. */
export function formatRetryAfter(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds <= 60) return "Bitte versuchen Sie es in etwa einer Minute erneut.";
  if (seconds < 3600) {
    const minutes = Math.ceil(seconds / 60);
    return `Bitte versuchen Sie es in etwa ${minutes} Minuten erneut.`;
  }
  const hours = Math.ceil(seconds / 3600);
  return hours === 1
    ? "Bitte versuchen Sie es in etwa einer Stunde erneut."
    : `Bitte versuchen Sie es in etwa ${hours} Stunden erneut.`;
}
