"use client";

import { useState, type ReactNode } from "react";

import { formatNumberDe, formatWithUnit } from "@/report/format";

import {
  FEED_IN_EXAMPLE_NOTE,
  GROWTH_OPTIONS,
  parseStoredSolarForm,
  STORED_SOLAR_DISCLOSURE,
  STORED_SOLAR_EFFICIENCY_PCT,
  STORED_SOLAR_INITIAL_STATE,
  storedSolarExample,
  storedSolarTimeline,
  storedSolarTimelineScale,
  storedSolarVerdict,
  SURPLUS_KWH,
  TIMELINE_OPERATING_YEARS,
  type StoredSolarFormState,
  type StoredSolarResult,
  type StoredSolarVerdict,
} from "./storedSolar";

/** Whole numbers stay whole; otherwise one or two decimals, never trailing zeros. */
function digitsOf(value: number): number {
  const near = (x: number) => Math.abs(x - Math.round(x)) < 1e-9;
  if (near(value)) return 0;
  return near(value * 10) ? 1 : 2;
}
export const formatCtValue = (ct: number) => formatWithUnit(ct, "ct", digitsOf(ct));
export const formatKwhValue = (kwh: number) => formatWithUnit(kwh, "kWh", digitsOf(kwh));
const formatSignedCt = (ct: number) => `${ct > 0 ? "+" : ""}${formatCtValue(ct)}`;
const formatPricePerKwh = (ct: number) => `${formatNumberDe(ct, digitsOf(ct))} ct/kWh`;

/** Shown in every value slot while an entry is invalid (never a stale or plausible number). */
const NO_VALUE = "—";

export const VERDICT_TEXT: Record<StoredSolarVerdict, string> = {
  better: "Bei diesen Werten ist Speichern finanziell günstiger als Einspeisen.",
  equal: "Bei diesen Werten sind Speichern und Einspeisen finanziell gleichwertig.",
  worse: "Bei diesen Werten ist Einspeisen finanziell günstiger als Speichern.",
};
export const INVALID_TEXT =
  "Bitte geben Sie gültige Werte ein (bis 100 ct/kWh, höchstens zwei Nachkommastellen).";

const LABEL = "text-xs font-semibold uppercase tracking-[0.16em] font-mono";
const ROW = "flex items-baseline justify-between gap-3 max-[419px]:flex-col max-[419px]:gap-0 text-sm";
/** Row inside a path card: label and value side by side only if the card is wide enough for the longest value, else stacked. */
const PATH_ROW = "flex flex-col items-baseline text-sm @min-[15rem]:flex-row @min-[15rem]:justify-between @min-[15rem]:gap-3";

function PriceField({
  id,
  label,
  helper,
  error,
  value,
  onChange,
}: {
  id: string;
  label: string;
  helper: string;
  error: string | undefined;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block whitespace-nowrap text-[0.8125rem] text-ink-secondary sm:text-sm">
        {label}
      </label>
      <div className="relative mt-1">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-note`}
          onChange={(event) => onChange(event.target.value)}
          className={`block w-full min-w-0 border bg-field py-2 pl-3 pr-[4.25rem] text-base font-semibold tabular-nums text-ink ${
            error ? "border-danger" : "border-field-border"
          }`}
        />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-ink-muted">
          ct/kWh
        </span>
      </div>
      {/* Fixed two-line slot: a message never changes the card height. */}
      <p
        id={`${id}-note`}
        aria-live="polite"
        className={`mt-1 min-h-8 text-xs leading-4 ${error ? "text-danger" : "text-ink-muted"}`}
      >
        {error ?? helper}
      </p>
    </div>
  );
}

function GrowthControl({ value, onChange }: { value: number; onChange: (pct: number) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="p-0 text-sm text-ink-secondary">Strompreissteigerung pro Jahr</legend>
      <div className="mt-1 inline-flex border border-field-border bg-field">
        {GROWTH_OPTIONS.map((option) => (
          <label key={option.id} className="relative cursor-pointer">
            <input
              type="radio"
              name="stored-solar-growth"
              value={option.pct}
              checked={value === option.pct}
              onChange={() => onChange(option.pct)}
              className="peer sr-only"
            />
            <span className="block min-w-14 px-3 py-1.5 text-center text-sm font-semibold tabular-nums text-ink-secondary peer-checked:bg-accent peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
              {option.pct} %
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type CardProps = {
  state: StoredSolarFormState;
  onChange: (state: StoredSolarFormState) => void;
};

/** Left column: the benefit of one surplus kWh today, from the two entered prices. */
function TodayCard({ state, onChange }: CardProps) {
  const parsed = parseStoredSolarForm(state);
  const errors = parsed.ok ? {} : parsed.errors;
  const result = parsed.ok ? storedSolarExample(parsed.input) : null;
  const verdict = result ? storedSolarVerdict(result) : null;
  const usablePct = STORED_SOLAR_EFFICIENCY_PCT;
  const negative = result !== null && result.benefitCt < 0;
  const ct = (pick: (r: StoredSolarResult) => string) => (result ? pick(result) : NO_VALUE);

  return (
    <figure className="min-w-0 border border-line bg-surface" aria-labelledby="stored-solar-title">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line-soft px-4 py-2.5 sm:px-5">
        <span id="stored-solar-title" className={`${LABEL} text-[0.6875rem] tracking-[0.18em] text-ink-secondary`}>
          Beispiel: 1 kWh überschüssiger Solarstrom
        </span>
        <span className="border border-line bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-secondary">
          Vereinfacht
        </span>
      </figcaption>

      <div className="px-4 py-4 sm:px-5 sm:py-5">
        <div className="grid grid-cols-2 gap-x-4 sm:gap-x-6">
          <PriceField
            id="stored-solar-purchase"
            label="Strompreis"
            helper="Brutto, ohne Grundpreis"
            error={errors.purchase}
            value={state.purchaseText}
            onChange={(purchaseText) => onChange({ ...state, purchaseText })}
          />
          <PriceField
            id="stored-solar-feedin"
            label="Einspeisevergütung"
            helper="Beispielwert, Stand 26.12.2026"
            error={errors.feedIn}
            value={state.feedInText}
            onChange={(feedInText) => onChange({ ...state, feedInText })}
          />
        </div>

        {/* Announced politely when an input changes. */}
        <div aria-live="polite" aria-atomic="true">
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <article className="flex min-w-0 flex-col border border-line bg-field p-3.5 sm:p-4" aria-labelledby="stored-solar-without">
              <p className={`${LABEL} text-[0.6875rem] text-ink-muted`}>Ohne Speicher</p>
              <h3 id="stored-solar-without" className="mt-1 text-lg font-bold leading-tight tracking-[-0.01em] text-ink">
                Ins Netz einspeisen
              </h3>
              <div aria-hidden className="mt-3 h-3.5 w-full bg-line-strong" />
              <p className="mb-3 mt-1.5 text-xs tabular-nums text-ink-secondary">
                {formatKwhValue(SURPLUS_KWH)} eingespeist
              </p>
              <dl className="@container mt-auto border-t border-line-soft pt-2.5">
                <div className={PATH_ROW}>
                  <dt className="text-ink-secondary">Einspeisevergütung</dt>
                  <dd className="whitespace-nowrap font-semibold tabular-nums text-ink">
                    {ct((r) => formatCtValue(r.feedInRevenueCt))}
                  </dd>
                </div>
              </dl>
            </article>

            <article className="flex min-w-0 flex-col border border-line bg-field p-3.5 sm:p-4" aria-labelledby="stored-solar-with">
              <p className={`${LABEL} text-[0.6875rem] text-accent-text`}>Mit Speicher</p>
              <h3 id="stored-solar-with" className="mt-1 text-lg font-bold leading-tight tracking-[-0.01em] text-ink">
                Später selbst verbrauchen
              </h3>
              <div aria-hidden className="mt-3 flex h-3.5 w-full bg-surface-muted">
                <div className="h-full bg-accent" style={{ width: `${usablePct}%` }} />
                <div className="h-full flex-1 border border-dashed border-warning bg-warning-soft" />
              </div>
              {/* Always two lines, so longer numbers cannot wrap differently. */}
              <p className="mb-3 mt-1.5 text-xs tabular-nums text-ink-secondary">
                <span className="block">{ct((r) => `${formatKwhValue(r.usableKwh)} nutzbar`)}</span>
                <span className="block">Speicherverluste {ct((r) => formatKwhValue(r.lossKwh))}</span>
              </p>
              <dl className="@container mt-auto border-t border-line-soft pt-2.5">
                <div className={PATH_ROW}>
                  <dt className="text-ink-secondary">Vermiedene Stromkosten</dt>
                  <dd className="whitespace-nowrap font-semibold tabular-nums text-ink">
                    {ct((r) => formatCtValue(r.avoidedCostCt))}
                  </dd>
                </div>
              </dl>
            </article>
          </div>

          <dl className="mt-3 border border-line bg-surface-muted/50 px-3.5 py-3 sm:px-4">
            <div className={ROW}>
              <dt className="text-ink-secondary">Vermiedene Stromkosten</dt>
              <dd className="whitespace-nowrap tabular-nums text-ink">{ct((r) => formatCtValue(r.avoidedCostCt))}</dd>
            </div>
            <div className={`mt-1 ${ROW}`}>
              <dt className="text-ink-secondary">
                <span aria-hidden>− </span>Entgangene Einspeisevergütung
              </dt>
              <dd className="whitespace-nowrap tabular-nums text-ink">
                <span className="sr-only">minus </span>
                {ct((r) => formatCtValue(r.forgoneFeedInCt))}
              </dd>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3 max-[419px]:flex-col max-[419px]:gap-0 border-t border-line pt-2">
              <dt className="text-sm font-semibold text-ink">
                <span aria-hidden>= </span>Zusätzlicher finanzieller Nutzen
              </dt>
              <dd
                className={`whitespace-nowrap text-2xl font-bold leading-tight tracking-[-0.02em] tabular-nums ${
                  negative ? "text-warning" : "text-accent-text"
                }`}
              >
                {ct((r) => formatSignedCt(r.benefitCt))}
              </dd>
            </div>
          </dl>
          {/* Fixed two-line slot: the verdict never changes the card height. */}
          <p
            className="mt-2.5 min-h-[3.75rem] text-sm leading-5 text-ink-secondary sm:min-h-10"
            data-verdict={verdict ?? "invalid"}
          >
            {verdict ? VERDICT_TEXT[verdict] : INVALID_TEXT}
          </p>
        </div>
      </div>

      <div className="border-t border-line-soft bg-canvas px-4 py-3 sm:px-5">
        <p className="text-xs font-semibold text-ink">{STORED_SOLAR_DISCLOSURE}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          Der Wirkungsgrad von {STORED_SOLAR_EFFICIENCY_PCT} % ist eine vereinfachte Annahme zur Veranschaulichung, nicht
          der Wert eines simulierten Speichers; Verluste werden nur einmal berücksichtigt. Gemeint ist 1 kWh
          überschüssiger Strom, nicht 1 kWh Speicherkapazität.
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{FEED_IN_EXAMPLE_NOTE}</p>
      </div>
    </figure>
  );
}

/** Right column: the benefit of the same kWh in later operating years, from the same entered prices. */
function TimelineCard({ state, onChange }: CardProps) {
  const parsed = parseStoredSolarForm(state);
  const input = parsed.ok ? parsed.input : null;
  const timeline = input ? storedSolarTimeline(input, state.growthPct) : null;
  const scale = input ? storedSolarTimelineScale(input) : null;
  const range = scale ? scale.max - scale.min : 0;
  const pctOf = (value: number) => (range > 0 ? ((value - (scale?.min ?? 0)) / range) * 100 : 0);

  return (
    <section className="min-w-0 border border-line bg-surface" aria-labelledby="stored-solar-timeline-title">
      <header className="border-b border-line-soft px-4 py-2.5 sm:px-5">
        <h3 id="stored-solar-timeline-title" className={`${LABEL} text-[0.6875rem] tracking-[0.18em] text-ink-secondary`}>
          Derselbe Nutzen im Zeitverlauf
        </h3>
      </header>

      <div className="px-4 py-4 sm:px-5 sm:py-5">
        <p className="text-sm leading-5 text-ink-secondary">
          Steigt der Strompreis, ersetzt dieselbe gespeicherte kWh teureren Netzstrom. Die entgangene Einspeisevergütung
          bleibt in diesem Beispiel gleich.
        </p>
        <div className="mt-3">
          <GrowthControl value={state.growthPct} onChange={(growthPct) => onChange({ ...state, growthPct })} />
        </div>

        <ol
          aria-label="Zusätzlicher finanzieller Nutzen je kWh nach Betriebsjahr"
          aria-live="polite"
          className="mt-4 space-y-2.5"
        >
          {TIMELINE_OPERATING_YEARS.map((year, index) => {
            const point = timeline?.[index];
            const value = point?.benefitCt;
            return (
              <li
                key={year}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[10.5rem_minmax(0,1fr)_5.5rem]"
              >
                <div className="order-1 min-w-0">
                  <span className="block text-sm font-semibold text-ink">{year === 1 ? "Heute" : `Jahr ${year}`}</span>
                  <span className="block whitespace-nowrap text-xs tabular-nums text-ink-muted">
                    Strompreis {point ? formatPricePerKwh(point.purchaseCtPerKwh) : NO_VALUE}
                  </span>
                </div>
                <div aria-hidden className="relative order-3 col-span-2 h-3.5 bg-surface-muted sm:order-2 sm:col-span-1">
                  {value !== undefined && range > 0 ? (
                    <>
                      <div
                        className={`absolute inset-y-0 ${value < 0 ? "bg-warning" : "bg-accent"}`}
                        style={{ left: `${pctOf(Math.min(0, value))}%`, width: `${(Math.abs(value) / range) * 100}%` }}
                      />
                      {scale && scale.min < 0 ? (
                        <div className="absolute inset-y-0 w-px bg-ink" style={{ left: `${pctOf(0)}%` }} />
                      ) : null}
                    </>
                  ) : null}
                </div>
                <span
                  className={`order-2 whitespace-nowrap text-right text-sm font-semibold tabular-nums sm:order-3 ${
                    value !== undefined && value < 0 ? "text-warning" : "text-ink"
                  }`}
                >
                  {value === undefined ? NO_VALUE : formatSignedCt(value)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="border-t border-line-soft bg-canvas px-4 py-3 sm:px-5">
        <p className="text-xs font-semibold text-ink">Je 1 kWh im jeweiligen Betriebsjahr, nicht kumuliert.</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          Das sind keine Gesamtersparnisse über 10 oder 15 Jahre. Der Strompreis steigt jährlich um den gewählten Satz
          (Jahr 1 = heutiger Preis), die Einspeisevergütung bleibt konstant. Ohne Batteriealterung und Investitionskosten.
          Die Berechnung in SPEICHERWERT berücksichtigt die Batteriealterung.
        </p>
      </div>
    </section>
  );
}

/**
 * Both columns of the economic example for one shared form state. `explanation`
 * is the static text above the time development in the right column.
 */
export function StoredSolarView({
  state,
  onChange,
  explanation,
}: CardProps & { explanation?: ReactNode }) {
  return (
    <div className="mt-8 grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-12">
      <div className="min-w-0 space-y-5">
        <TodayCard state={state} onChange={onChange} />
        <p className="max-w-reading border-l-2 border-accent pl-3.5 text-sm leading-[1.55] text-ink-secondary sm:text-base">
          Verglichen wird stets dieselbe PV-Anlage mit und ohne Speicher. Solarstrom, den Sie auch ohne Speicher direkt
          selbst verbrauchen würden, wird dem Speicher nicht zugerechnet.
        </p>
      </div>
      <div className="min-w-0 space-y-6">
        {explanation}
        <TimelineCard state={state} onChange={onChange} />
      </div>
    </div>
  );
}

/** Interactive example on the landing page; one input state feeds both columns. */
export function StoredSolarValue({ explanation }: { explanation?: ReactNode }) {
  const [state, setState] = useState<StoredSolarFormState>(STORED_SOLAR_INITIAL_STATE);
  return <StoredSolarView state={state} onChange={setState} explanation={explanation} />;
}
