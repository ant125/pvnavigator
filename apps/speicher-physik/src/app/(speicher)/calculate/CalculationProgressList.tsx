"use client";

import type { CalculationProgressState } from "@/lib/calculationProgress";
import {
  SMART_METER_HOUSEHOLD_COUNT,
  WW_ROBUSTNESS_PROFILE_COUNT,
  getCalculationProgressStages,
  isCalculationStageDone,
  isHouseholdValidationComplete,
  isWwValidationComplete,
  shouldShowWwValidationStage,
  type HeatPumpProgressKind,
} from "@/lib/calculationProgress";

const HOUSEHOLD_VALIDATION_LABEL = "Robustheitsanalyse";
const WW_VALIDATION_LABEL = "Robustheitsanalyse Wasser/Wasser";

/** Matches DEFAULT_MULTI_YEAR_YEARS (2006–2020). Presentation only. */
const WEATHER_YEAR_COUNT = 15;

function formatElapsed(seconds: number): string {
  const mm = Math.floor(seconds / 60);
  const ss = seconds % 60;
  if (mm === 0) {
    return `${String(ss).padStart(2, "0")} s`;
  }
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function StageMark({
  state,
}: {
  state: "done" | "active" | "pending";
}) {
  if (state === "done") {
    return (
      <span
        className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[10px] text-white"
        aria-hidden
      >
        ✓
      </span>
    );
  }
  if (state === "active") {
    return (
      <span
        className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent"
        aria-hidden
      />
    );
  }
  return (
    <span
      className="inline-block h-4 w-4 rounded-full border border-line-strong/40"
      aria-hidden
    />
  );
}

function stageRowClass(state: "done" | "active" | "pending"): string {
  if (state === "done") return "text-accent-text";
  if (state === "active") return "font-medium text-ink";
  return "text-ink-muted";
}

type CalculationProgressListProps = {
  progress: CalculationProgressState;
  elapsedSeconds: number;
  complete?: boolean;
  /** Production heat-pump row; presentation only, no extra backend event. */
  includeHeatPumpProfile?: HeatPumpProgressKind;
  /** EV row; shown only when calculation input has `ev.enabled === true`. */
  includeEvProfile?: boolean;
};

export function CalculationProgressList({
  progress,
  elapsedSeconds,
  complete = false,
  includeHeatPumpProfile = false,
  includeEvProfile = false,
}: CalculationProgressListProps) {
  const stages = getCalculationProgressStages(
    includeHeatPumpProfile,
    includeEvProfile
  );
  const includeWw = shouldShowWwValidationStage(includeHeatPumpProfile);

  const householdTotal =
    progress.smartmeterTotal > 0
      ? progress.smartmeterTotal
      : SMART_METER_HOUSEHOLD_COUNT;
  const householdFinished = isHouseholdValidationComplete(progress, complete);
  const householdActive = progress.physics && !householdFinished;
  const householdCompleted = complete
    ? householdTotal
    : progress.smartmeterCompleted;
  const householdCounter = `Robustheitsanalyse: ${householdCompleted} von ${householdTotal} Haushaltsprofilen`;

  const wwTotal =
    progress.wwTotal > 0 ? progress.wwTotal : WW_ROBUSTNESS_PROFILE_COUNT;
  const wwFinished = isWwValidationComplete(progress, complete);
  const wwActive = includeWw && householdFinished && !wwFinished;
  const wwCompleted = complete ? wwTotal : progress.wwCompleted;
  const wwCounter = `Robustheitsanalyse: ${wwCompleted} von ${wwTotal} Wasser/Wasser-Profilen`;

  const showHouseholdCounter = householdActive || householdFinished;
  const showWwCounter = includeWw && (wwActive || wwFinished);

  const beforeValidation = !progress.physics && !complete;
  const duringHousehold = householdActive && !complete;
  const duringWw = wwActive && !complete;

  return (
    <section
      aria-label="Berechnungsfortschritt"
      aria-live="polite"
      className="w-full overflow-hidden rounded-sm border border-line bg-surface"
    >
      <header className="flex items-start justify-between gap-6 bg-accent px-4 py-3 text-white">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center">
            {complete ? (
              <span className="text-sm" aria-hidden>
                ✓
              </span>
            ) : (
              <span
                className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white"
                aria-hidden
              />
            )}
          </span>
          <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em]">
            {complete ? "Berechnung abgeschlossen" : "Ihre Anlage wird berechnet"}
          </h2>
        </div>
        <p className="shrink-0 text-right leading-snug">
          <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-white/70">
            Vergangene Zeit
          </span>
          <span className="mt-0.5 block font-mono text-sm tabular-nums">
            {formatElapsed(elapsedSeconds)}
          </span>
        </p>
      </header>

      <div className="px-4 py-4 sm:px-5">
        <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-accent-text">
          Berechnungsfortschritt
        </p>
        <ol className="list-none">
          {stages.map((stage, index) => {
            const done = isCalculationStageDone(stage.id, progress, complete);
            const previousDone =
              index === 0
                ? true
                : isCalculationStageDone(
                    stages[index - 1].id,
                    progress,
                    complete
                  );
            const active = !done && previousDone;
            const state = done ? "done" : active ? "active" : "pending";

            return (
              <li
                key={stage.id}
                className={`flex items-start gap-3 py-1.5 text-sm leading-snug ${stageRowClass(state)}`}
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                  <StageMark state={state} />
                </span>
                <span>
                  {done ? stage.done : stage.active}
                  {stage.subtitle ? (
                    <span className="mt-0.5 block text-xs font-normal text-ink-secondary">
                      {stage.subtitle}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}

          <li
            className={`flex items-start gap-3 py-1.5 text-sm leading-snug ${stageRowClass(
              householdFinished ? "done" : householdActive ? "active" : "pending"
            )}`}
          >
            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
              <StageMark
                state={
                  householdFinished ? "done" : householdActive ? "active" : "pending"
                }
              />
            </span>
            <span>
              {HOUSEHOLD_VALIDATION_LABEL}
              <span
                className={`mt-0.5 block font-mono text-xs font-normal tabular-nums text-ink-secondary ${
                  showHouseholdCounter ? "" : "invisible"
                }`}
              >
                {showHouseholdCounter
                  ? householdCounter
                  : `Robustheitsanalyse: ${householdTotal} von ${householdTotal} Haushaltsprofilen`}
              </span>
            </span>
          </li>

          {includeWw ? (
            <li
              className={`flex items-start gap-3 py-1.5 text-sm leading-snug ${stageRowClass(
                wwFinished ? "done" : wwActive ? "active" : "pending"
              )}`}
            >
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                <StageMark
                  state={
                    wwFinished ? "done" : wwActive ? "active" : "pending"
                  }
                />
              </span>
              <span>
                {WW_VALIDATION_LABEL}
                <span
                  className={`mt-0.5 block font-mono text-xs font-normal tabular-nums text-ink-secondary ${
                    showWwCounter ? "" : "invisible"
                  }`}
                >
                  {showWwCounter
                    ? wwCounter
                    : `Robustheitsanalyse: ${wwTotal} von ${wwTotal} Wasser/Wasser-Profilen`}
                </span>
              </span>
            </li>
          ) : null}
        </ol>

        <div className="mt-5 space-y-3">
          <div className="grid text-sm leading-relaxed text-ink-secondary">
            <p className={`col-start-1 row-start-1 ${beforeValidation ? "" : "invisible"}`}>
              Die Berechnung basiert auf einem physikalischen Simulationsmodell.
              Im Anschluss wird das Ergebnis mit realen Haushaltsprofilen geprüft.
            </p>
            <p
              className={`col-start-1 row-start-1 ${
                duringHousehold ? "" : "invisible"
              }`}
            >
              Empfehlung bereits berechnet. Jetzt wird geprüft, wie stabil das
              Ergebnis bei realen Haushaltsprofilen bleibt.
            </p>
            <p
              className={`col-start-1 row-start-1 ${duringWw ? "" : "invisible"}`}
            >
              Empfehlung bereits berechnet. Jetzt wird geprüft, wie stabil das
              Ergebnis bei realen Wasser/Wasser-Profilen bleibt.
            </p>
            <p
              className={`col-start-1 row-start-1 ${complete ? "" : "invisible"}`}
            >
              {includeWw
                ? `Die Empfehlung wurde mit ${householdTotal} realen Haushaltsprofilen und ${wwTotal} realen Wasser/Wasser-Profilen geprüft.`
                : `Die Empfehlung wurde mit ${householdTotal} realen Haushaltsprofilen geprüft.`}
            </p>
          </div>
          <p className="font-mono text-[10px] leading-relaxed tracking-wide text-ink-muted">
            {WEATHER_YEAR_COUNT} Wetterjahre · physikalische Batteriesimulation ·{" "}
            {SMART_METER_HOUSEHOLD_COUNT} Referenzhaushalte
            {includeWw ? ` · ${WW_ROBUSTNESS_PROFILE_COUNT} Wasser/Wasser-Profile` : ""}
          </p>
        </div>
      </div>
    </section>
  );
}
