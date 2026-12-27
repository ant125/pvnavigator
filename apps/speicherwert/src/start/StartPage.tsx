import Link from "next/link";
import {
  getHubKontoUrl,
  getHubLoginUrlForSpeicherwertWorkspace,
  getSpeicherGrenzeCalculateUrl,
  getSpeicherGrenzeResultUrl,
} from "@pv-auth/session";
import type { ReactNode } from "react";

import { FLOW_MESSAGES } from "@/calculation/messages";
import { RetryButton } from "@/components/RetryButton";
import { BUTTON, SECONDARY_BUTTON } from "@/components/ui";
import type { SourceEntry, SourceFact, SourceList } from "@/server/sourceList";

export type StartView =
  /** Feature flag off. */
  | { kind: "disabled" }
  | { kind: "signed-out" }
  /** Server not ready: nothing can be calculated right now. */
  | { kind: "unavailable" }
  /** The user's calculations could not be read. */
  | { kind: "load-failed" }
  | { kind: "list"; list: SourceList };

const PANEL = "min-w-0 border border-line-soft bg-surface";
const PANEL_BODY = "px-4 py-5 sm:px-6 sm:py-6";
const PANEL_TITLE = "text-[1.375rem] font-bold leading-[1.15] tracking-[-0.01em] text-ink";
const BODY = "text-sm leading-[1.5] text-ink-secondary";
const SUBTITLE = "text-sm font-bold text-ink";

const savedAt = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const formatSavedAt = (iso: string) => `${savedAt.format(new Date(iso))} Uhr`;
const addressLabel = (address: string | null) => address ?? "Adresse nicht gespeichert";
const countLabel = (count: number) => (count === 1 ? "1 Berechnung" : `${count} Berechnungen`);

function Facts({ facts }: { facts: SourceFact[] }) {
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
      {facts.map((fact) => (
        <div key={fact.label} className="flex min-w-0 flex-wrap gap-x-1.5 text-sm leading-snug">
          <dt className="text-ink-muted">{fact.label}</dt>
          <dd className="min-w-0 tabular-nums text-ink">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Usable now: the whole row opens tariff entry of this calculation. */
function UsableReports({ list }: { list: SourceList }) {
  return (
    <div className="mt-5 space-y-5">
      {list.usable.map((group) => (
        <section key={group.key} aria-label={addressLabel(group.address)}>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="min-w-0 text-base font-semibold text-ink wrap-break-word">{addressLabel(group.address)}</h3>
            {group.entries.length > 1 ? (
              <span className="text-xs text-ink-muted">{countLabel(group.entries.length)}</span>
            ) : null}
          </div>
          <ul className="mt-2 divide-y divide-line-soft border-y border-line-soft">
            {group.entries.map((entry) => (
              <li key={entry.id}>
                {/* No prefetch: rendering every calculation page in advance would repeat its checks. */}
                <Link
                  href={`/berechnung/${entry.id}`}
                  prefetch={false}
                  className="group flex min-w-0 flex-col gap-x-5 gap-y-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold tabular-nums text-ink">
                      {formatSavedAt(entry.createdAt)}
                    </span>
                    <Facts facts={entry.facts} />
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-accent-text underline-offset-4 group-hover:underline">
                    Auswählen <span aria-hidden>→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function PlainReports({ entries, openInSpeicherGrenze }: { entries: SourceEntry[]; openInSpeicherGrenze: boolean }) {
  return (
    <ul className="mt-3 divide-y divide-line-soft border-y border-line-soft">
      {entries.map((entry) => {
        const url = openInSpeicherGrenze ? getSpeicherGrenzeResultUrl(entry.id) : null;
        return (
          <li
            key={entry.id}
            className="flex min-w-0 flex-col gap-x-5 gap-y-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink-secondary wrap-break-word">
                {addressLabel(entry.address)}
                <span className="max-sm:hidden"> · </span>
                <span className="tabular-nums text-ink-muted max-sm:block">{formatSavedAt(entry.createdAt)}</span>
              </p>
              <Facts facts={entry.facts} />
            </div>
            {url ? (
              <a
                href={url}
                className="shrink-0 text-sm font-semibold text-ink-secondary underline underline-offset-4 hover:text-ink"
              >
                In SPEICHERGRENZE öffnen
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function UncheckedReports({ entries }: { entries: SourceEntry[] }) {
  return (
    <section className="mt-5 border border-line bg-canvas px-4 py-4" aria-labelledby="start-unchecked" role="status">
      <h3 id="start-unchecked" className={SUBTITLE}>
        Prüfung gerade nicht möglich
      </h3>
      <p className={`mt-1.5 ${BODY}`}>
        {entries.length === 1
          ? "Für diese Berechnung konnte gerade nicht geprüft werden, ob sie verwendet werden kann."
          : `Für diese ${entries.length} Berechnungen konnte gerade nicht geprüft werden, ob sie verwendet werden können.`}{" "}
        Ihre Berechnungen sind weiterhin gespeichert.
      </p>
      <div className="mt-3">
        <RetryButton />
      </div>
      <PlainReports entries={entries} openInSpeicherGrenze={false} />
    </section>
  );
}

function RecalculationReports({ entries, open }: { entries: SourceEntry[]; open: boolean }) {
  return (
    <details className="group/older mt-5 border border-line-soft bg-canvas" open={open}>
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-ink-muted transition-transform group-open/older:rotate-90">
          ›
        </span>
        <span className={SUBTITLE}>
          {entries.length === 1 ? "1 ältere Berechnung" : `${entries.length} ältere Berechnungen`}
        </span>
        <span className="border border-warning/40 bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
          Neuberechnung nötig
        </span>
      </summary>
      <div className="border-t border-line-soft px-4 py-4">
        <p className={BODY}>
          Diese Berechnungen müssen Sie in SPEICHERGRENZE einmal neu berechnen. Öffnen Sie dazu den Bericht, wählen Sie
          „Eingaben bearbeiten“ und starten Sie die Berechnung neu. Ihre gespeicherten Eingaben werden übernommen. Ein
          häufiger Grund ist eine ältere Modellversion. Die Neuberechnung wird als neue Berechnung gespeichert; die
          bisherigen Berichte bleiben unverändert.
        </p>
        <PlainReports entries={entries} openInSpeicherGrenze />
      </div>
    </details>
  );
}

function InvalidReports({ entries }: { entries: SourceEntry[] }) {
  return (
    <section className="mt-5" aria-labelledby="start-invalid">
      <h3 id="start-invalid" className={SUBTITLE}>
        Nicht verwendbar
      </h3>
      <p className={`mt-1.5 ${BODY}`}>Die gespeicherten Daten sind widersprüchlich.</p>
      <PlainReports entries={entries} openInSpeicherGrenze />
    </section>
  );
}

function ExistingPanel({ children }: { children: ReactNode }) {
  return (
    <section className={PANEL} aria-labelledby="start-existing">
      <div className={PANEL_BODY}>
        <h2 id="start-existing" className={PANEL_TITLE}>
          Vorhandene Berechnung verwenden
        </h2>
        {children}
      </div>
    </section>
  );
}

function NewPropertyPanel({ primary }: { primary: boolean }) {
  return (
    <section className={PANEL} aria-labelledby="start-new">
      <div className={PANEL_BODY}>
        <h2 id="start-new" className={PANEL_TITLE}>
          Neue Berechnung starten
        </h2>
        <p className={`mt-2 max-w-reading ${BODY}`}>
          Erfassen Sie zunächst Ihre PV-Anlage und Ihren Stromverbrauch in SPEICHERGRENZE. Danach können Sie den
          finanziellen Nutzen in SPEICHERWERT berechnen.
        </p>
        <p className="mt-4">
          <a href={getSpeicherGrenzeCalculateUrl()} className={`${primary ? BUTTON : SECONDARY_BUTTON} min-h-11`}>
            Anlage in SPEICHERGRENZE erfassen
          </a>
        </p>
      </div>
    </section>
  );
}

function ListPanel({ list }: { list: SourceList }) {
  const empty =
    list.usable.length + list.unchecked.length + list.recalculation.length + list.invalid.length === 0;
  return (
    <ExistingPanel>
      <p className={`mt-2 max-w-reading ${BODY}`}>
        {empty
          ? "Sie haben noch keine SPEICHERGRENZE-Berechnung gespeichert."
          : list.usable.length > 0
            ? "Nutzen Sie Ihre gespeicherte SPEICHERGRENZE-Analyse als Grundlage für die wirtschaftliche Bewertung. Wählen Sie eine Berechnung; danach geben Sie Ihren Strompreis und Ihre Einspeisevergütung ein."
            : list.unchecked.length > 0
              ? "Ihre SPEICHERGRENZE-Berechnungen konnten nicht vollständig geprüft werden."
              : "Keine Ihrer gespeicherten Berechnungen kann sofort verwendet werden."}
      </p>
      {list.usable.length > 0 ? <UsableReports list={list} /> : null}
      {list.unchecked.length > 0 ? <UncheckedReports entries={list.unchecked} /> : null}
      {list.recalculation.length > 0 ? (
        <RecalculationReports entries={list.recalculation} open={list.usable.length === 0} />
      ) : null}
      {list.invalid.length > 0 ? <InvalidReports entries={list.invalid} /> : null}
      {list.hasMore ? (
        <p className="mt-5 text-xs leading-relaxed text-ink-muted">
          Angezeigt werden Ihre 50 neuesten Berechnungen. Alle finden Sie unter{" "}
          <a className="underline underline-offset-2 hover:text-ink" href={`${getHubKontoUrl()}/berechnungen`}>
            Mein Konto
          </a>
          .
        </p>
      ) : null}
    </ExistingPanel>
  );
}

function existingPanelOf(view: Exclude<StartView, { kind: "disabled" }>): ReactNode {
  switch (view.kind) {
    case "signed-out":
      return (
        <ExistingPanel>
          <p className={`mt-2 max-w-reading ${BODY}`}>
            Nutzen Sie Ihre gespeicherte SPEICHERGRENZE-Analyse als Grundlage für die wirtschaftliche Bewertung.
            Melden Sie sich an und wählen Sie eine Berechnung; danach geben Sie Ihren Strompreis und Ihre
            Einspeisevergütung ein.
          </p>
          <p className="mt-4">
            <a href={getHubLoginUrlForSpeicherwertWorkspace()} className={`${BUTTON} min-h-11`}>
              Anmelden und auswählen
            </a>
          </p>
        </ExistingPanel>
      );
    case "unavailable":
    case "load-failed":
      return (
        <ExistingPanel>
          <div role="status">
            <p className={`mt-2 max-w-reading ${BODY}`}>
              {view.kind === "unavailable"
                ? FLOW_MESSAGES.unavailable
                : "Ihre Berechnungen konnten gerade nicht geladen werden. Sie sind weiterhin gespeichert."}
            </p>
          </div>
          <div className="mt-4">
            <RetryButton label="Erneut versuchen" />
          </div>
        </ExistingPanel>
      );
    case "list":
      return <ListPanel list={view.list} />;
  }
}

/** True when the account has nothing that can be used now or after a retry. */
function newPropertyIsPrimary(view: StartView): boolean {
  return view.kind === "list" && view.list.usable.length === 0 && view.list.unchecked.length === 0;
}

/**
 * Calculation entry workspace of SPEICHERWERT (`/berechnung`): the two ways in.
 * The product introduction is the landing page at `/` (src/landing). Displays
 * the assessed list only; compatibility is decided in src/server/sourceList.ts.
 */
export function StartPage({ view }: { view: StartView }) {
  const newPrimary = newPropertyIsPrimary(view);
  const hasRows =
    view.kind === "list" &&
    view.list.usable.length + view.list.unchecked.length + view.list.recalculation.length + view.list.invalid.length > 0;
  return (
    <div className="min-w-0 px-layout-gap pb-10 pt-5 sm:pt-7">
      <h1 className="max-w-[18ch] text-[2rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-ink sm:max-w-none sm:text-[clamp(2.5rem,4.4vw,3.75rem)] sm:leading-[1.05]">
        Berechnung wählen
      </h1>
      {view.kind === "disabled" ? (
        <p className="mt-4 max-w-reading text-base text-ink-secondary">
          Diese Anwendung befindet sich im Aufbau. Eine Berechnung ist hier noch nicht möglich.
        </p>
      ) : (
        <>
          <p className="mt-3 max-w-[46rem] text-base leading-[1.5] text-ink-secondary sm:text-lg">
            Die wirtschaftliche Bewertung baut auf einer SPEICHERGRENZE-Berechnung auf. Sie vergleichen, wie viel
            unterschiedliche Speichergrößen über 10 und 15 Jahre bringen, mit Ihrem Strompreis und Ihrer
            Einspeisevergütung.
          </p>
          <div
            className={`mt-6 grid min-w-0 items-start gap-3 ${
              !hasRows
                ? "lg:grid-cols-2"
                : newPrimary
                  ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
                  : "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
            }`}
          >
            {newPrimary ? <NewPropertyPanel primary /> : null}
            {existingPanelOf(view)}
            {newPrimary ? null : <NewPropertyPanel primary={false} />}
          </div>
        </>
      )}
    </div>
  );
}
