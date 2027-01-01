"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getHubLoginUrlForSpeicherwertEvaluation } from "@pv-auth/session";

import { BUTTON, SECONDARY_BUTTON } from "@/components/ui";
import type { SourceSummary, SpeicherwertReport } from "@/report/model";
import { ReportResult, SourcePanel } from "@/report/SpeicherwertReport";
import { Workspace } from "@/report/Workspace";

import { FLOW_MESSAGES } from "./messages";
import { validatePrices, type PriceErrors, type PriceInput } from "./prices";
import { blockWindows, nextWindow, runCalculation, type FlowEvent, type JobProgress } from "./runCalculation";
import { urlWithEvaluation, urlWithPrices } from "./urlState";

type Phase =
  | { kind: "idle" }
  | {
      kind: "running";
      progress: JobProgress | null;
      startedAt: number;
      note: string | null;
      waitUntil: number | null;
      /** Wait the server asked for; caps the countdown (the clock ticks once per second). */
      waitSeconds: number | null;
    }
  | { kind: "pricing"; previous: SpeicherwertReport | null }
  | { kind: "report"; report: SpeicherwertReport; jobId: string }
  | { kind: "restart-required"; message: string }
  | { kind: "recalculation-required"; message: string }
  | { kind: "error"; message: string; signInRequired: boolean; previous: SpeicherwertReport | null };

const PANEL = "rounded-none border border-line-soft bg-surface";
const PANEL_HEAD =
  "flex min-w-0 items-center justify-between gap-x-3 border-b border-line-soft bg-surface-muted/30 px-panel-padding-x py-1.5";
const FIELD =
  "mt-1 min-h-10 w-full rounded-sm border border-field-border bg-field px-3 font-mono text-sm tabular-nums text-ink";
const BODY = "text-sm leading-[1.45] text-ink-secondary";

/** While a calculation runs: prices in the URL, so a reload resumes it. */
function writePricesToUrl(prices: PriceInput) {
  window.history.replaceState(window.history.state, "", urlWithPrices(window.location.href, prices));
}

/** After a stored pricing: the URL names that evaluation, so a reload only reads it. */
function writeEvaluationToUrl(evaluation: { jobId: string; pricingId: string }) {
  window.history.replaceState(window.history.state, "", urlWithEvaluation(window.location.href, evaluation));
}

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function ProgressPanel({ phase }: { phase: Extract<Phase, { kind: "running" }> }) {
  const now = useNow(true);
  const progress = phase.progress;
  const stored = progress?.storedOperatingYears.length ?? 0;
  const total = progress?.operatingYearCount ?? 15;
  const windows = progress ? blockWindows(progress) : [];
  const window = progress ? nextWindow(progress) : null;
  const blockIndex = window ? windows.findIndex((w) => w[0] === window[0]) + 1 : 0;
  const waitSeconds =
    phase.waitUntil && phase.waitSeconds !== null
      ? Math.min(phase.waitSeconds, Math.max(0, Math.ceil((phase.waitUntil - now) / 1000)))
      : null;
  return (
    <div className="p-5 sm:p-6" aria-live="polite">
      <h2 className="text-[1.5rem] font-bold leading-[1.15] text-ink">Berechnung läuft</h2>
      <p className={`mt-3 ${BODY}`} data-testid="flow-step">
        {!progress
          ? "Die Berechnung wird vorbereitet."
          : window
            ? `Abschnitt ${blockIndex} von ${windows.length}: Betriebsjahre ${window[0]}–${window[window.length - 1]}`
            : "Alle Betriebsjahre sind berechnet. Die Ergebnisse werden zusammengeführt."}
      </p>
      {progress ? (
        <>
          <div
            className="mt-4 h-2 w-full max-w-reading overflow-hidden rounded-sm bg-surface-muted"
            role="progressbar"
            aria-label="Berechnete Betriebsjahre"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={stored}
          >
            <div className="h-full bg-accent transition-[width]" style={{ width: `${(stored / total) * 100}%` }} />
          </div>
          <p className="mt-2 font-mono text-xs tabular-nums text-ink-muted" data-testid="flow-years">
            {/* Two unbreakable parts: on narrow screens the line breaks before "·", not after it. */}
            <span className="whitespace-nowrap">
              {stored} von {total} Betriebsjahren berechnet
            </span>{" "}
            <span className="whitespace-nowrap">· Laufzeit {formatDuration(now - phase.startedAt)}</span>
          </p>
        </>
      ) : null}
      {phase.note ? (
        <p className={`mt-4 max-w-reading ${BODY}`} role="status" data-testid="flow-note">
          {phase.note}
          {waitSeconds !== null && waitSeconds > 0 ? ` Nächster Versuch in ${waitSeconds} s.` : ""}
        </p>
      ) : null}
      <p className="mt-6 max-w-reading text-xs leading-relaxed text-ink-muted">
        Die Netzflüsse werden je Betriebsjahr für alle Speichergrößen und alle Wetterjahre simuliert,
        abschnittsweise{progress ? ` zu je ${progress.chunkOperatingYears} Betriebsjahren` : ""}. Fertige
        Abschnitte bleiben gespeichert: Nach einem Neuladen der Seite geht es mit dem nächsten
        Abschnitt weiter.
      </p>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-5 sm:p-6" role="alert">
      <h2 className="text-[1.5rem] font-bold leading-[1.15] text-ink">{title}</h2>
      <div className={`mt-3 max-w-reading space-y-4 ${BODY}`}>{children}</div>
    </div>
  );
}

/** A saved evaluation opened from its link: shown as stored, nothing runs on load. */
export type SavedEvaluationView = {
  report: SpeicherwertReport;
  jobId: string;
  pricingId: string;
  /** Shown above the report (e.g. sizing figures could not be checked). */
  notice: string | null;
  /** Set when the evaluation can only be viewed: shown instead of the price form. */
  repricingBlocked: string | null;
};

export function CalculationFlow({
  calculationId,
  source,
  initialPrices,
  initialFields,
  saved = null,
  speicherGrenzeUrl,
  signInUrl,
}: {
  calculationId: string;
  source: SourceSummary;
  /** Valid prices from the URL: the calculation resumes on load (reload during progress). */
  initialPrices: PriceInput | null;
  initialFields: { importCtPerKwh: string; feedInCtPerKwh: string };
  /** Saved evaluation to show instead of the empty form; `initialPrices` must then be null. */
  saved?: SavedEvaluationView | null;
  speicherGrenzeUrl: string;
  /** Hub sign-in that returns to this calculation (session expired while the page was open). */
  signInUrl: string;
}) {
  const [phase, setPhase] = useState<Phase>(() =>
    saved ? { kind: "report", report: saved.report, jobId: saved.jobId } : { kind: "idle" },
  );
  const [fields, setFields] = useState(initialFields);
  const [errors, setErrors] = useState<PriceErrors>({});
  const [notice, setNotice] = useState<string | null>(saved?.notice ?? null);
  /** The stored evaluation currently shown: target of the sign-in return. */
  const [evaluation, setEvaluation] = useState<{ jobId: string; pricingId: string } | null>(
    saved ? { jobId: saved.jobId, pricingId: saved.pricingId } : null,
  );
  const abortRef = useRef<AbortController | null>(null);
  const jobIdRef = useRef<string | null>(saved?.jobId ?? null);
  const reportRef = useRef<SpeicherwertReport | null>(saved?.report ?? null);

  const run = useCallback(
    (prices: PriceInput) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const startedAt = Date.now();
      const previous = reportRef.current;
      // A known complete job is only repriced; otherwise start (or resume) the job.
      const repriceOnly = jobIdRef.current !== null && previous !== null;
      setPhase(repriceOnly ? { kind: "pricing", previous } : { kind: "running", progress: null, startedAt, note: null, waitUntil: null, waitSeconds: null });
      const onEvent = (event: FlowEvent) => {
        if (controller.signal.aborted) return;
        switch (event.kind) {
          case "progress":
            jobIdRef.current = event.progress.jobId;
            setPhase({ kind: "running", progress: event.progress, startedAt, note: null, waitUntil: null, waitSeconds: null });
            break;
          case "waiting":
            setPhase((current) => ({
              kind: "running",
              progress: event.progress ?? (current.kind === "running" ? current.progress : null),
              startedAt,
              note: event.message,
              waitUntil: Date.now() + event.seconds * 1000,
              waitSeconds: event.seconds,
            }));
            break;
          case "pricing":
            setPhase({ kind: "pricing", previous });
            break;
        }
      };
      void runCalculation({
        calculationId,
        prices,
        jobId: repriceOnly ? jobIdRef.current : null,
        signal: controller.signal,
        onEvent,
      }).then((outcome) => {
        if (controller.signal.aborted) return;
        switch (outcome.kind) {
          case "report":
            jobIdRef.current = outcome.jobId;
            reportRef.current = outcome.report;
            setNotice(null);
            setEvaluation({ jobId: outcome.jobId, pricingId: outcome.pricingId });
            writeEvaluationToUrl(outcome);
            setPhase({ kind: "report", report: outcome.report, jobId: outcome.jobId });
            break;
          case "restart-required":
            jobIdRef.current = null;
            reportRef.current = null;
            setPhase({ kind: "restart-required", message: outcome.message });
            break;
          case "recalculation-required":
            setPhase({ kind: "recalculation-required", message: outcome.message });
            break;
          case "error":
            setPhase({ kind: "error", message: outcome.message, signInRequired: outcome.signInRequired === true, previous });
            break;
        }
      });
    },
    [calculationId],
  );

  useEffect(() => {
    if (initialPrices) run(initialPrices);
    return () => abortRef.current?.abort();
    // Resume once on load with the prices from the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = validatePrices(fields);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    writePricesToUrl(parsed.prices);
    run(parsed.prices);
  }

  function restart() {
    const parsed = validatePrices(fields);
    if (parsed.ok) run(parsed.prices);
  }

  const signInHref = evaluation
    ? getHubLoginUrlForSpeicherwertEvaluation({ calculationId, ...evaluation })
    : signInUrl;
  const busy = phase.kind === "running" || phase.kind === "pricing";
  const hasReport = phase.kind === "report" || (phase.kind === "pricing" && phase.previous !== null);

  const inputs = (
    <div className="space-y-panel-gap">
      <SourcePanel source={source} />
      {saved?.repricingBlocked ? (
        <section className={PANEL} aria-labelledby="inputs-recalculation" data-testid="repricing-blocked">
          <div className={PANEL_HEAD}>
            <h2 id="inputs-recalculation" className="min-w-0 text-sm font-bold uppercase text-ink">
              Neue SPEICHERGRENZE-Berechnung nötig
            </h2>
          </div>
          <div className="space-y-4 px-panel-padding-x py-3 text-sm text-ink-secondary">
            <p>{saved.repricingBlocked}</p>
            <a className={SECONDARY_BUTTON} href={speicherGrenzeUrl}>
              Zu SPEICHERGRENZE
            </a>
          </div>
        </section>
      ) : (
        <form className={PANEL} aria-labelledby="inputs-prices" onSubmit={submit} noValidate>
          <div className={PANEL_HEAD}>
            <h2 id="inputs-prices" className="min-w-0 text-sm font-bold uppercase text-ink">
              Preise
            </h2>
          </div>
          <div className="space-y-4 px-panel-padding-x py-3">
            <div>
              <label htmlFor="price-import" className="text-xs font-semibold text-ink">
                Strompreis im 1. Jahr (ct/kWh)
              </label>
              <p className="text-[11px] text-ink-muted">Arbeitspreis brutto, ohne Grundpreis</p>
              <input
                id="price-import"
                name="importCtPerKwh"
                inputMode="decimal"
                autoComplete="off"
                className={FIELD}
                value={fields.importCtPerKwh}
                disabled={busy}
                aria-invalid={errors.importCtPerKwh ? true : undefined}
                aria-describedby={errors.importCtPerKwh ? "price-import-error" : undefined}
                onChange={(e) => setFields((f) => ({ ...f, importCtPerKwh: e.target.value }))}
              />
              {errors.importCtPerKwh ? (
                <p id="price-import-error" className="mt-1 text-xs text-danger">
                  {errors.importCtPerKwh}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="price-feed-in" className="text-xs font-semibold text-ink">
                Einspeisevergütung (ct/kWh)
              </label>
              <p className="text-[11px] text-ink-muted">fest über 15 Jahre</p>
              <input
                id="price-feed-in"
                name="feedInCtPerKwh"
                inputMode="decimal"
                autoComplete="off"
                className={FIELD}
                value={fields.feedInCtPerKwh}
                disabled={busy}
                aria-invalid={errors.feedInCtPerKwh ? true : undefined}
                aria-describedby={errors.feedInCtPerKwh ? "price-feed-in-error" : undefined}
                onChange={(e) => setFields((f) => ({ ...f, feedInCtPerKwh: e.target.value }))}
              />
              {errors.feedInCtPerKwh ? (
                <p id="price-feed-in-error" className="mt-1 text-xs text-danger">
                  {errors.feedInCtPerKwh}
                </p>
              ) : null}
            </div>
            <button type="submit" className={BUTTON} disabled={busy}>
              {hasReport ? "Mit neuen Preisen bewerten" : "Speicherwert berechnen"}
            </button>
            {hasReport ? (
              <p className="text-xs text-ink-muted">
                Neue Preise bewerten die gespeicherten Netzflüsse neu; die Simulation wird nicht wiederholt.
              </p>
            ) : null}
          </div>
        </form>
      )}
    </div>
  );

  let result: React.ReactNode;
  switch (phase.kind) {
    case "idle":
      result = (
        <div className="p-5 sm:p-6">
          <h2 className="text-[1.5rem] font-bold leading-[1.15] text-ink">Speicherwert berechnen</h2>
          <p className={`mt-3 max-w-reading ${BODY}`}>
            Geben Sie Ihren Strompreis und Ihre Einspeisevergütung ein. Berechnet wird der kumulierte
            finanzielle Nutzen jeder Speichergröße nach 10 und 15 Jahren, gegenüber derselben
            PV-Anlage ohne Speicher. Grundlage ist diese SPEICHERGRENZE-Berechnung.
          </p>
        </div>
      );
      break;
    case "running":
      result = <ProgressPanel phase={phase} />;
      break;
    case "pricing":
      result = phase.previous ? (
        <div className="opacity-60" aria-busy="true">
          <p className="border-b border-line px-3 py-2 text-sm text-ink" role="status">
            Die Preise werden neu bewertet …
          </p>
          <ReportResult report={phase.previous} />
        </div>
      ) : (
        <div className="p-5 sm:p-6" role="status">
          <p className={BODY}>Die Ergebnisse werden bewertet …</p>
        </div>
      );
      break;
    case "report":
      result = (
        <>
          {notice ? (
            <p className="border-b border-line px-3 py-2 text-sm text-ink-secondary" role="status" data-testid="saved-notice">
              {notice}
            </p>
          ) : null}
          <ReportResult key={`${phase.report.inputs.importPriceCtPerKwh}-${phase.report.inputs.feedInCtPerKwh}`} report={phase.report} />
        </>
      );
      break;
    case "restart-required":
      result = (
        <Notice title="Neu starten">
          <p>{phase.message}</p>
          <button type="button" className={BUTTON} onClick={restart}>
            Berechnung neu starten
          </button>
        </Notice>
      );
      break;
    case "recalculation-required":
      result = (
        <Notice title="Neue SPEICHERGRENZE-Berechnung nötig">
          <p>{phase.message}</p>
          <a className={SECONDARY_BUTTON} href={speicherGrenzeUrl}>
            Zu SPEICHERGRENZE
          </a>
        </Notice>
      );
      break;
    case "error":
      result = phase.signInRequired ? (
        <Notice title="Bitte melden Sie sich erneut an">
          <p>Ihre Sitzung ist abgelaufen. Nach der Anmeldung kehren Sie zu dieser Berechnung zurück.</p>
          <a className={BUTTON} href={signInHref}>
            Anmelden
          </a>
        </Notice>
      ) : (
        <Notice title={FLOW_MESSAGES.failed}>
          <p>{phase.message}</p>
          <button type="button" className={BUTTON} onClick={restart}>
            Erneut versuchen
          </button>
        </Notice>
      );
      break;
  }

  // Below `lg` the price fields stay on screen until a calculation starts. With prices
  // from the URL it starts on load, so the form must not flash up first.
  return (
    <Workspace
      inputs={inputs}
      result={result}
      inputsFirst={phase.kind === "idle" && initialPrices === null}
    />
  );
}
