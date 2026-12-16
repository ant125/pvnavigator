import { getSpeicherwertCalculationUrl } from "@pv-auth/session";

import { BTN_PRIMARY } from "@/app/(speicher)/calculate/formStyles";
import type { SpeicherwertSourceStatus } from "@/lib/speicherwertSource";

export const SPEICHERWERT_ACTION_LABEL = "Finanziellen Speichernutzen berechnen";

const HINT = "max-w-reading text-sm leading-relaxed text-ink-muted";

/**
 * Handoff of this saved calculation to SPEICHERWERT: a link that carries the
 * calculation id only. Ownership and compatibility are checked there again.
 */
export function SpeicherwertAction({
  calculationId,
  sourceStatus,
  robustnessPending,
}: {
  calculationId: string | null;
  sourceStatus: SpeicherwertSourceStatus;
  /** The analysis runs in this tab; leaving the page would pause it. */
  robustnessPending: boolean;
}) {
  const url = calculationId ? getSpeicherwertCalculationUrl(calculationId) : null;
  if (!url) return null;
  if (sourceStatus === "recalculation-required") {
    return (
      <p className={HINT}>
        Für den finanziellen Speichernutzen in SPEICHERWERT ist eine Neuberechnung nötig: Wählen Sie „Eingaben
        bearbeiten“ und starten Sie die Berechnung neu.
      </p>
    );
  }
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      {robustnessPending ? (
        <button type="button" disabled className={BTN_PRIMARY}>
          {SPEICHERWERT_ACTION_LABEL}
        </button>
      ) : (
        <a href={url} className={BTN_PRIMARY}>
          {SPEICHERWERT_ACTION_LABEL}
        </a>
      )}
      <p className={HINT}>
        {robustnessPending
          ? "Verfügbar, sobald die Robustheitsanalyse abgeschlossen ist."
          : "Öffnet diese Berechnung in SPEICHERWERT. Dort geben Sie Ihren Strompreis und Ihre Einspeisevergütung ein."}
      </p>
    </div>
  );
}
