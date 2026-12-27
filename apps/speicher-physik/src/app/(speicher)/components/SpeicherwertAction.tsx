import { getSpeicherwertCalculationUrl } from "@pv-auth/session";

import { BTN_SECONDARY } from "@/app/(speicher)/calculate/formStyles";
import type { SpeicherwertSourceStatus } from "@/lib/speicherwertSource";

export const SPEICHERWERT_ACTION_LABEL = "In SPEICHERWERT weiterrechnen";
export const SPEICHERWERT_SECTION_TITLE = "Wirtschaftlichkeit mit SPEICHERWERT prüfen";

const HEADING_ID = "speicherwert-handoff-heading";
const HINT = "max-w-reading text-sm leading-relaxed text-ink-muted";

/**
 * Optional handoff of this saved calculation to SPEICHERWERT, set apart from
 * the PDF download by a rule: a link that carries the calculation id only.
 * Ownership and compatibility are checked there again.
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
  const outdated = sourceStatus === "recalculation-required";
  return (
    <section
      aria-labelledby={HEADING_ID}
      className="mt-8 min-w-0 border-t border-line pt-6"
    >
      <h2 id={HEADING_ID} className="text-base font-semibold leading-snug text-ink">
        {SPEICHERWERT_SECTION_TITLE}
      </h2>
      {outdated ? (
        <p className={`mt-2 ${HINT}`}>
          Für den finanziellen Speichernutzen in SPEICHERWERT ist eine Neuberechnung nötig, zum Beispiel
          weil dieser Bericht mit einer älteren Modellversion erstellt wurde: Wählen Sie „Eingaben
          bearbeiten“ und starten Sie die Berechnung neu. Sie wird als neue Berechnung gespeichert;
          dieser Bericht bleibt unverändert.
        </p>
      ) : (
        <>
          <p className={`mt-2 ${HINT}`}>
            SPEICHERWERT ist eine separate Anwendung. Sie übernimmt die Daten aus diesem Bericht und
            berechnet den finanziellen Nutzen anhand Ihres Strompreises und Ihrer Einspeisevergütung.
          </p>
          <div className="mt-4 flex min-w-0 flex-col items-start gap-2">
            {robustnessPending ? (
              <button
                type="button"
                disabled
                className={`${BTN_SECONDARY} disabled:cursor-not-allowed disabled:opacity-60`}
              >
                {SPEICHERWERT_ACTION_LABEL}
              </button>
            ) : (
              <a href={url} className={BTN_SECONDARY}>
                {SPEICHERWERT_ACTION_LABEL}
              </a>
            )}
            {robustnessPending ? (
              <p className={HINT}>Verfügbar, sobald die Robustheitsanalyse abgeschlossen ist.</p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
