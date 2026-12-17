/** German customer-facing copy of the calculation flow (one place for review). */
export const FLOW_MESSAGES = {
  disabled: "Die Berechnung ist hier noch nicht freigeschaltet.",
  unavailable: "Die Berechnung ist derzeit nicht verfügbar. Bitte versuchen Sie es später erneut.",
  unauthenticated: "Bitte melden Sie sich an, um den Speicherwert zu berechnen.",
  notFound: "Die SPEICHERGRENZE-Berechnung wurde nicht gefunden.",
  sourceCheckFailed:
    "Es konnte gerade nicht geprüft werden, ob diese Berechnung verwendet werden kann. Das liegt nicht an Ihrer Berechnung. Bitte versuchen Sie es erneut.",
  sourceInvalid:
    "Die gespeicherten Daten dieser Berechnung sind widersprüchlich. Sie kann für den Speicherwert nicht verwendet werden.",
  invalidRequest: "Ungültige Anfrage.",
  failed: "Bei der Berechnung ist ein Fehler aufgetreten.",
  network: "Die Verbindung zum Server ist unterbrochen.",
  busyInstance: "Der Server rechnet gerade eine andere Berechnung. Es geht automatisch weiter.",
  savedUnauthenticated: "Bitte melden Sie sich an, um diese gespeicherte Bewertung zu öffnen.",
  savedUnreadable:
    "Diese gespeicherte Bewertung kann nicht angezeigt werden. Sie können die Preise neu eingeben; die gespeicherte Simulation wird dabei wiederverwendet.",
  savedReadFailed:
    "Die gespeicherte Bewertung konnte gerade nicht geladen werden. Das liegt nicht an Ihrer Berechnung. Bitte versuchen Sie es erneut.",
  provenanceUnchecked:
    "Die Bezugsgrößen aus SPEICHERGRENZE (z. B. die Planungsgröße) konnten gerade nicht geprüft werden und werden deshalb nicht angezeigt. Die finanziellen Ergebnisse sind davon nicht betroffen.",
  busyJob:
    "Diese Berechnung läuft bereits in einem anderen Fenster oder Tab. Es geht automatisch weiter, sobald der laufende Abschnitt fertig ist.",
} as const;
