import type { ReactNode } from "react";

import { MethodikMath } from "./MethodikMath";

/**
 * Abbildung 1 of `/methodik/technische-speicherdimensionierung`: from the
 * inputs to the technical storage limit. Vertical HTML flow so that it
 * reflows on narrow screens. The dashed box marks what is repeated for every
 * capacity; the weather years are drawn side by side because they are
 * independent simulations, not consecutive operating or ageing years.
 */

function Connector() {
  return (
    <li className="flex list-none flex-col items-center py-0.5" aria-hidden="true">
      <span className="h-4 w-px bg-line-strong" />
      <span className="h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-[var(--color-line-strong)]" />
    </li>
  );
}

function Stage({
  n,
  title,
  result = false,
  children,
}: {
  n: number;
  title: string;
  result?: boolean;
  children?: ReactNode;
}) {
  return (
    <li
      className={`flex gap-3 border px-3 py-2.5 ${
        result ? "border-accent bg-accent-soft" : "border-line bg-surface"
      }`}
    >
      <span
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center bg-accent text-xs font-semibold text-white"
        aria-hidden="true"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-ink">
          <span className="sr-only">Schritt {n}: </span>
          {title}
        </p>
        {children ? (
          <div className="mt-1 text-sm leading-relaxed text-ink-secondary">
            {children}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function MethodikCapacitySweepFlow({
  label,
  caption,
  weatherYears,
  timeStepMinutes,
  capacitiesKwh,
  thresholdCycles,
}: {
  label: string;
  caption: ReactNode;
  weatherYears: readonly number[];
  timeStepMinutes: number;
  capacitiesKwh: readonly number[];
  thresholdCycles: number;
}) {
  const minKwh = capacitiesKwh[0];
  const maxKwh = capacitiesKwh[capacitiesKwh.length - 1];
  return (
    <figure id="abbildung-1" className="my-6">
      <div className="border border-line bg-surface-muted px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">Ablauf der Kapazitätsuntersuchung</p>
        <ol className="mx-auto mt-4 max-w-xl list-none p-0">
          <Stage n={1} title="Standort, PV-Anlage, Lastprofile und Betriebsstrategie" />
          <Connector />
          <Stage n={2} title="Historische PV-Erzeugungsdaten und aufbereitete Lastzeitreihen">
            <p>
              {weatherYears.length} unabhängige Wetterjahre in{" "}
              {timeStepMinutes}-Minuten-Auflösung
            </p>
            <ul
              className="mt-2 grid grid-cols-5 gap-1 p-0"
              aria-label="Unabhängig simulierte Wetterjahre"
            >
              {weatherYears.map((year) => (
                <li
                  key={year}
                  className="methodik-metric list-none border border-line-soft bg-surface-muted py-0.5 text-center text-xs text-ink-secondary"
                >
                  {year}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs">
              Keine aufeinanderfolgenden Betriebs- oder Alterungsjahre
            </p>
          </Stage>
          <Connector />
          <Stage n={3} title="Physikalisches Speichermodell">
            <p>Jedes Wetterjahr wird unabhängig simuliert.</p>
          </Stage>
          <Connector />
          <Stage n={4} title="Kapazitätsreihe ohne Notstromreserve">
            <p>
              {capacitiesKwh.length} nutzbare Speicherkapazitäten von {minKwh} bis{" "}
              {maxKwh}&nbsp;kWh
            </p>
          </Stage>
          <Connector />
          <li className="list-none border-2 border-dashed border-accent bg-surface px-2.5 pb-2.5 pt-2 sm:px-3">
            <p className="text-xs font-semibold leading-snug text-accent-text">
              Für jede untersuchte Kapazität
            </p>
            <ol className="mt-2 list-none p-0" start={5}>
              <Stage n={5} title="Mittlere jährliche DC-Entladeenergie je Kapazität">
                <MethodikMath math={String.raw`\overline{E_{\mathrm{dis,DC}}}(C)`} />
              </Stage>
              <Connector />
              <Stage n={6} title="Äquivalente DC-Vollzyklen je Kapazität">
                <MethodikMath math={String.raw`n_{\mathrm{DC}}(C)`} />
              </Stage>
            </ol>
          </li>
          <Connector />
          <Stage n={7} title="Bestimmung der technischen Speichergrenze" result>
            <p>Größte Kapazität, die das Kriterium erfüllt:</p>
            <ul className="mt-1.5 list-none space-y-1.5 p-0">
              <li>
                <MethodikMath
                  math={String.raw`\mathcal{C}_{${thresholdCycles}}=\{C\in\mathcal{C}\mid n_{\mathrm{DC}}(C)\geq${thresholdCycles}\ \mathrm{a}^{-1}\}`}
                />
              </li>
              <li>
                <MethodikMath
                  math={String.raw`\mathcal{C}_{${thresholdCycles}}\neq\varnothing:`}
                />{" "}
                <MethodikMath
                  math={String.raw`C_{\mathrm{tech}}=\max(\mathcal{C}_{${thresholdCycles}})`}
                />
              </li>
              <li>
                <MethodikMath
                  math={String.raw`\mathcal{C}_{${thresholdCycles}}=\varnothing:`}
                />{" "}
                keine technische Speichergrenze
              </li>
            </ul>
          </Stage>
        </ol>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
