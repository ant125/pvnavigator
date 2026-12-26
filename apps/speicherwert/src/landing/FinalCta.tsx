import Link from "next/link";

import { BUTTON } from "@/components/ui";

import { BODY, EYEBROW, H2, TRUST_LINE, TRUST_LINE_CLASS, WORKSPACE_PATH } from "./shared";

/**
 * Closing section of the landing page: the same calculation entry as the hero,
 * for visitors who have read the whole page. No secondary methodology link: the
 * public SPEICHERWERT economic methodology does not exist yet, and the only
 * Methodik page (SPEICHERGRENZE) describes the physical model.
 */
export function FinalCta() {
  return (
    <section
      aria-labelledby="landing-cta-title"
      className="min-w-0 border-t border-line bg-surface-muted/40 px-4 py-14 sm:px-8 sm:py-20 lg:px-10"
    >
      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-14">
        <div className="min-w-0">
          <p className={`${EYEBROW} text-accent-text`}>Ihre Anlage. Ihre Entscheidung.</p>
          <h2 id="landing-cta-title" className={`mt-3 max-w-[22ch] text-balance ${H2}`}>
            Finden Sie heraus, was Ihr Batteriespeicher wert ist.
          </h2>
          <p className={`mt-4 max-w-reading ${BODY}`}>
            Vergleichen Sie verschiedene Speichergrößen und treffen Sie Ihre Kaufentscheidung auf Grundlage einer
            individuellen technischen und wirtschaftlichen Analyse.
          </p>
        </div>
        <div className="min-w-0">
          {/* No prefetch: the workspace is rendered per request and reads the session. */}
          <Link href={WORKSPACE_PATH} prefetch={false} className={`${BUTTON} min-h-11 sm:px-6`}>
            Berechnung starten
          </Link>
          <p className={`mt-6 border-t border-line pt-4 lg:whitespace-nowrap ${TRUST_LINE_CLASS}`}>{TRUST_LINE}</p>
        </div>
      </div>
    </section>
  );
}
