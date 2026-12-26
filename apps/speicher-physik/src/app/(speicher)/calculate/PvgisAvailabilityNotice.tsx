import Link from "next/link";
import { getHubKontoUrl } from "@pv-auth/session";
import { getMethodologySourceById } from "@pv-methodology/registry";

import { PVGIS_INTERRUPTION } from "@/lib/pvgisInterruption";

const BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-sm px-5 py-2.5 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Planned-maintenance notice that replaces the new-calculation form while the
 * scheduled PVGIS interruption lasts. Informational, not an error state.
 */
export function PvgisAvailabilityNotice() {
  const sourceUrl = getMethodologySourceById(PVGIS_INTERRUPTION.sourceId)?.url ?? null;

  return (
    <section
      aria-labelledby="pvgis-notice-title"
      className="mx-auto w-full max-w-reading px-4 py-10 sm:py-16"
    >
      <div className="border border-line-strong bg-surface p-5 sm:p-8">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-accent-text">
          Hinweis zur Verfügbarkeit
        </p>
        <h1
          id="pvgis-notice-title"
          className="mt-3 text-2xl font-semibold leading-snug text-ink sm:text-3xl"
        >
          Neue Berechnungen vorübergehend nicht verfügbar.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-secondary">
          Aufgrund geplanter Wartungsarbeiten am europäischen PVGIS-Dienst können derzeit keine neuen
          Berechnungen durchgeführt werden.
        </p>
        <p className="mt-3 text-base leading-relaxed text-ink-secondary">
          Für unsere Simulation benötigen wir die standortbezogenen Solarstrahlungs- und PV-Erzeugungsdaten
          dieses Dienstes.
        </p>

        <dl className="mt-6 border-t border-line pt-5">
          <dt className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
            Voraussichtlich wieder verfügbar ab
          </dt>
          <dd className="mt-1 text-lg font-semibold text-ink">{PVGIS_INTERRUPTION.resumesOnLabel}</dd>
        </dl>

        <p className="mt-5 text-base leading-relaxed text-ink-secondary">
          Ihre bereits gespeicherten Berechnungen bleiben weiterhin verfügbar.
        </p>
        <p className="mt-2 text-base leading-relaxed text-ink-secondary">Vielen Dank für Ihr Verständnis.</p>

        <nav aria-label="Weiterführende Links" className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className={`${BUTTON} bg-accent text-white hover:bg-accent-hover`}>
            Zur Startseite
          </Link>
          <a
            href={`${getHubKontoUrl()}/berechnungen`}
            className={`${BUTTON} border border-line-strong text-ink hover:bg-surface-muted`}
          >
            Meine Berechnungen
          </a>
        </nav>

        {sourceUrl ? (
          <p className="mt-6 border-t border-line pt-4 text-sm leading-relaxed text-ink-muted">
            Quelle: Europäische Kommission – Joint Research Centre (JRC)
            {" · "}
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-ink underline underline-offset-2 hover:text-accent-text"
            >
              Offizielle Mitteilung zu PVGIS
              <span className="sr-only"> (öffnet in neuem Tab)</span>
            </a>
          </p>
        ) : null}
      </div>
    </section>
  );
}
