"use client";

import { useState } from "react";

import { formatEur, formatEurSigned, formatKwh } from "@/report/format";

import {
  clampExampleCapacity,
  EXAMPLE_DEFAULT_CAPACITY_KWH,
  EXAMPLE_LABEL,
  EXAMPLE_LIMITATION,
  EXAMPLE_MAX_KWH,
  EXAMPLE_MIN_KWH,
  exampleMarginalBenefit,
  exampleRow,
} from "./example";

const STEP_DISABLED = "aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-field";

/** No next capacity is evaluated, so no amount (not zero) is shown. */
function MissingValue() {
  return (
    <>
      <span aria-hidden>—</span>
      <span className="sr-only">nicht verfügbar</span>
    </>
  );
}

/**
 * Presentation of the illustrative example for one capacity. State lives in
 * `ExampleResult`; this part is a pure function of the selected capacity.
 */
export function ExampleResultView({
  capacityKwh,
  onChange,
}: {
  capacityKwh: number;
  onChange: (capacityKwh: number) => void;
}) {
  const row = exampleRow(capacityKwh);
  if (!row) throw new Error(`No example row for ${capacityKwh} kWh`);
  const marginal = exampleMarginalBenefit(capacityKwh);
  const atMin = capacityKwh <= EXAMPLE_MIN_KWH;
  const atMax = capacityKwh >= EXAMPLE_MAX_KWH;

  return (
    <figure className="min-w-0 border border-line bg-surface" aria-labelledby="landing-example-title">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line-soft px-4 py-2 sm:px-5">
        <span
          id="landing-example-title"
          className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-ink-secondary"
        >
          Beispiel einer Auswertung
        </span>
        <span className="border border-line bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-secondary">
          Illustrativ
        </span>
      </figcaption>

      <div className="px-4 pb-4 pt-4 sm:px-5 sm:pb-4 sm:pt-4">
        <div role="group" aria-labelledby="landing-example-capacity-label">
          <p id="landing-example-capacity-label" className="text-sm text-ink-secondary">
            Nutzbare Kapazität
          </p>
          <div className="mt-2 flex items-center justify-between gap-2.5 sm:justify-start sm:gap-4">
            <button
              type="button"
              className={`sw-capacity-step ${STEP_DISABLED}`}
              aria-label="Kleinere Speichergröße"
              aria-disabled={atMin}
              onClick={() => {
                if (!atMin) onChange(capacityKwh - 1);
              }}
            >
              −
            </button>
            <p
              className="min-w-[6.5rem] text-center text-[2.25rem] font-bold leading-[2.75rem] tracking-[-0.03em] tabular-nums text-ink"
              aria-hidden
            >
              {formatKwh(capacityKwh)}
            </p>
            <button
              type="button"
              className={`sw-capacity-step ${STEP_DISABLED}`}
              aria-label="Größere Speichergröße"
              aria-disabled={atMax}
              onClick={() => {
                if (!atMax) onChange(capacityKwh + 1);
              }}
            >
              +
            </button>
          </div>
          <input
            type="range"
            aria-label="Nutzbare Kapazität in Kilowattstunden"
            aria-valuetext={formatKwh(capacityKwh)}
            min={EXAMPLE_MIN_KWH}
            max={EXAMPLE_MAX_KWH}
            step={1}
            value={capacityKwh}
            onChange={(event) => onChange(clampExampleCapacity(Number(event.target.value)))}
            className="mt-1 block h-6 w-full cursor-pointer accent-accent"
          />
          <p aria-hidden className="mt-0.5 flex justify-between text-xs text-ink-muted">
            <span>{formatKwh(EXAMPLE_MIN_KWH)}</span>
            <span>{formatKwh(EXAMPLE_MAX_KWH)}</span>
          </p>
        </div>

        {/* Announced politely when the capacity changes. */}
        <div aria-live="polite" aria-atomic="true">
          <p className="mt-3 text-sm text-ink-secondary">Kumulierter Speichernutzen</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-4 border border-line bg-field">
            <div className="min-w-0 px-3 py-2.5 sm:px-4">
              <p className="text-sm text-ink-secondary">In 10 Jahren</p>
              <p className="mt-1 whitespace-nowrap text-[1.625rem] font-bold leading-tight tracking-[-0.03em] tabular-nums text-ink sm:text-[2rem]">
                {formatEur(row.benefit10Eur)}
              </p>
            </div>
            <div className="min-w-0 border-l border-line-soft px-3 py-2.5 sm:px-4">
              <p className="text-sm text-ink-secondary">In 15 Jahren</p>
              <p className="mt-1 whitespace-nowrap text-[1.625rem] font-bold leading-tight tracking-[-0.03em] tabular-nums text-accent-text sm:text-[2rem]">
                {formatEur(row.benefit15Eur)}
              </p>
            </div>
          </div>

          <div className="mt-3.5 border-t border-line-soft pt-3">
            <h3 className="text-base font-bold tracking-[-0.01em] text-ink">Was bringt 1 kWh mehr?</h3>
            {/* Same structure at every capacity, so the card never changes height. */}
            <p
              className="mt-1 min-h-5 whitespace-nowrap text-sm font-semibold leading-5 tabular-nums text-ink-secondary"
              data-boundary={marginal ? undefined : ""}
            >
              {marginal ? (
                <>
                  {formatKwh(marginal.fromKwh)} <span aria-hidden>→</span>
                  <span className="sr-only"> auf </span> {formatKwh(marginal.toKwh)}
                </>
              ) : (
                <>
                  {formatKwh(capacityKwh)} – Ende des Beispiels
                </>
              )}
            </p>
            <dl className="mt-1.5 grid grid-cols-2 gap-x-4">
              <div className="min-w-0">
                <dt className="text-xs text-ink-muted">Zusätzlich in 10 Jahren</dt>
                <dd className="mt-0.5 text-xl font-bold leading-7 tabular-nums text-ink">
                  {marginal ? formatEurSigned(marginal.extra10Eur) : <MissingValue />}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-ink-muted">Zusätzlich in 15 Jahren</dt>
                <dd className="mt-0.5 text-xl font-bold leading-7 tabular-nums text-accent-text">
                  {marginal ? formatEurSigned(marginal.extra15Eur) : <MissingValue />}
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              Vergleichen Sie diesen zusätzlichen Nutzen mit dem Aufpreis für einen größeren Batteriespeicher.
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-line-soft bg-canvas px-4 py-2.5 sm:px-5">
        <p className="text-xs font-semibold text-ink">{EXAMPLE_LABEL}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{EXAMPLE_LIMITATION}</p>
      </div>
    </figure>
  );
}

/** Interactive example on the landing page: the visitor picks the capacity. */
export function ExampleResult() {
  const [capacityKwh, setCapacityKwh] = useState(EXAMPLE_DEFAULT_CAPACITY_KWH);
  return <ExampleResultView capacityKwh={capacityKwh} onChange={setCapacityKwh} />;
}
