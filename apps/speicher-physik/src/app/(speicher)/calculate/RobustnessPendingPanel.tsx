"use client";

import { BTN_SECONDARY } from "./formStyles";

export type RobustnessPendingProgress = {
  householdCompleted: number;
  householdTotal: number;
  wwCompleted: number;
  wwTotal: number;
  /** Background batches are in flight. */
  running: boolean;
  /** Last run failed; individual result stays available. */
  failed: boolean;
  onResume?: () => void;
};

export const ROBUSTNESS_EXTENDED_TITLE = "Erweiterte Robustheitsanalyse";

export function robustnessHouseholdIntro(householdTotal: number): string {
  return `Zusätzlich überprüfen wir Ihre Speicherempfehlung anhand von ${householdTotal} realen Haushaltsprofilen.`;
}

export function robustnessHouseholdProgressLabel(
  completed: number,
  total: number,
): string {
  return `${completed} von ${total} Haushaltsprofilen analysiert`;
}

export function robustnessWwProgressLabel(
  completed: number,
  total: number,
): string {
  return `${completed} von ${total} Wasser/Wasser-Referenzprofilen analysiert`;
}

export const ROBUSTNESS_VIEW_RESULTS_WHILE_RUNNING =
  "Sie können Ihre individuellen Ergebnisse währenddessen bereits ansehen.";

export const ROBUSTNESS_BROWSER_CLOSE_NOTE =
  "Die Analyse läuft nur, solange diese Seite geöffnet bleibt. Nach dem Schließen können Sie sie hier später fortsetzen.";

export const ROBUSTNESS_INDIVIDUAL_READY_NOTE =
  "Ihre individuelle Speicherempfehlung liegt bereits vor. Die Robustheitsanalyse prüft zusätzlich, wie stabil sie bei realen Lastprofilen bleibt.";

type RobustnessPendingPanelProps = {
  progress: RobustnessPendingProgress;
};

/**
 * In-report placeholder while deferred household / WW cohorts run.
 * Counts come from persisted batch progress, not from a fake animation.
 */
export function RobustnessPendingPanel({
  progress,
}: RobustnessPendingPanelProps) {
  const householdTotal = Math.max(1, progress.householdTotal);
  const householdCompleted = Math.min(
    Math.max(0, progress.householdCompleted),
    householdTotal,
  );
  const showWw = progress.wwTotal > 0;
  const wwTotal = showWw ? Math.max(1, progress.wwTotal) : 0;
  const wwCompleted = showWw
    ? Math.min(Math.max(0, progress.wwCompleted), wwTotal)
    : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="max-w-3xl space-y-3 text-sm leading-relaxed text-ink-secondary"
    >
      <div className="flex items-start gap-3">
        {progress.running && !progress.failed ? (
          <span
            className="mt-0.5 inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent"
            aria-hidden
          />
        ) : null}
        <div className="min-w-0 space-y-2">
          <h3 className="font-semibold text-ink">{ROBUSTNESS_EXTENDED_TITLE}</h3>
          <p>{ROBUSTNESS_INDIVIDUAL_READY_NOTE}</p>
          <p>{robustnessHouseholdIntro(householdTotal)}</p>
          <p className="font-mono text-xs tabular-nums text-ink">
            {robustnessHouseholdProgressLabel(
              householdCompleted,
              householdTotal,
            )}
          </p>
          {showWw ? (
            <p className="font-mono text-xs tabular-nums text-ink">
              {robustnessWwProgressLabel(wwCompleted, wwTotal)}
            </p>
          ) : null}
          {progress.running && !progress.failed ? (
            <>
              <p>{ROBUSTNESS_VIEW_RESULTS_WHILE_RUNNING}</p>
              <p className="text-xs text-ink-muted">
                {ROBUSTNESS_BROWSER_CLOSE_NOTE}
              </p>
            </>
          ) : null}
          {progress.failed ? (
            <div className="space-y-3 pt-1">
              <p className="text-warning">
                Die Robustheitsanalyse wurde unterbrochen. Ihre individuellen
                Ergebnisse bleiben verfügbar.
              </p>
              {progress.onResume ? (
                <button
                  type="button"
                  className={BTN_SECONDARY}
                  onClick={progress.onResume}
                >
                  Robustheitsanalyse fortsetzen
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
