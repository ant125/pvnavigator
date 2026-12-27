import type { ReactNode } from "react";

import { MethodikMath } from "@/components/methodik/MethodikMath";

/**
 * Abbildung 8 of `/methodik/physikalisches-speichermodell`: sequence of the
 * automatic reserve maintenance within one 15-minute step (battery model
 * 1.3.1, `calculateBatterySimulation`).
 *
 * A vertical flow chart in HTML so that it reflows on narrow screens. The
 * three charging stages (PV surplus, grid, regular PV charging) sit inside
 * one box that stands for the shared charging-energy budget. The ban on
 * regular discharge below the reserve is shown separately. The chart shows
 * no grid availability during an outage: it depicts the implemented
 * operating strategy only.
 */

const tex = String.raw;

function Connector({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center py-0.5" aria-hidden="true">
      <span className="h-3 w-px bg-line-strong" />
      {label ? (
        <span className="my-0.5 border border-line bg-surface px-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-secondary">
          {label}
        </span>
      ) : null}
      <span className="h-3 w-px bg-line-strong" />
      <span className="h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-[var(--color-line-strong)]" />
    </div>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex gap-3 border border-line bg-surface px-3 py-2.5">
      <span
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center bg-accent text-xs font-semibold text-white"
        aria-hidden="true"
      >
        {n}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold leading-snug text-ink">
          <span className="sr-only">Schritt {n}: </span>
          {title}
        </p>
        {children ? (
          <div className="mt-1 overflow-x-auto text-sm leading-relaxed text-ink-secondary">
            {children}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function MethodikReserveMaintenanceFlow({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  return (
    <figure id="abbildung-8" className="my-6">
      <div className="border border-line bg-surface-muted px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Ablauf innerhalb eines 15-Minuten-Zeitschritts
        </p>
        <ol className="mx-auto mt-4 max-w-xl list-none p-0">
          <Step n={1} title="Selbstentladung berücksichtigen">
            <MethodikMath
              math={tex`E_{\mathrm{SOC},i}^{*}=E_{\mathrm{SOC},i}\,f_{\Delta t}`}
            />
          </Step>
          <li aria-hidden="true" className="list-none">
            <Connector />
          </li>
          <Step n={2} title="Reservedefizit bestimmen">
            <MethodikMath
              math={tex`D_i=\max\left(0,\,R_{\mathrm{eff}}-E_{\mathrm{SOC},i}^{*}\right)`}
            />
          </Step>
          <li aria-hidden="true" className="list-none">
            <Connector />
          </li>
          <Step n={3} title="Liegt der gespeicherte Energieinhalt unter der wirksamen Reserve?">
            <MethodikMath math={tex`D_i>0`} />
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              <li className="border border-line-soft bg-surface-muted px-2.5 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  Nein
                </span>
                <span className="mt-0.5 block text-sm text-ink">
                  Regulärer Speicherbetrieb (weiter mit Schritt 7)
                </span>
              </li>
              <li className="border border-accent bg-accent-soft px-2.5 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-accent-text">
                  Ja
                </span>
                <span className="mt-0.5 block text-sm text-ink">
                  Reservenerhaltung aus verfügbarem PV-Überschuss
                </span>
                <span className="mt-1 block overflow-x-auto">
                  <MethodikMath
                    math={tex`E_{\mathrm{PV,Res},i}=\min\left(E_{\mathrm{sur,Aux},i},\,\frac{D_i}{\eta_{\mathrm{ch}}},\,B_{\mathrm{ch},i}\right)`}
                  />
                </span>
              </li>
            </ul>
          </Step>
          <li aria-hidden="true" className="list-none">
            <Connector label="Ja" />
          </li>

          <li className="list-none border-2 border-dashed border-accent bg-surface px-2.5 pb-2.5 pt-2 sm:px-3">
            <p className="text-xs font-semibold leading-snug text-accent-text">
              Gemeinsames Ladeenergiebudget{" "}
              <MethodikMath math={tex`B_{\mathrm{ch},i}=P_{\mathrm{ch,max}}\Delta t`} />
            </p>
            <p className="mt-0.5 text-xs leading-snug text-ink-secondary">
              Die Reservenerhaltung aus PV-Überschuss, die ergänzende Netzladung
              und die reguläre PV-Batterieladung werden auf dasselbe Budget
              angerechnet.
            </p>
            <ol className="mt-3 list-none p-0">
              <Step n={4} title="Verbleibendes Reservedefizit und verbleibendes Ladeenergiebudget bestimmen">
                <MethodikMath
                  math={tex`D_i-\eta_{\mathrm{ch}}E_{\mathrm{PV,Res},i}\qquad B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}`}
                />
              </Step>
              <li aria-hidden="true" className="list-none">
                <Connector />
              </li>
              <Step n={5} title="Ergänzende Netzladung, ausschließlich zur Reservenerhaltung">
                <span className="text-[0.85em]">
                  <MethodikMath
                    math={tex`E_{\mathrm{Netz,Res},i}=\min\left(\frac{D_i}{\eta_{\mathrm{ch}}}-E_{\mathrm{PV,Res},i},\,B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}\right)`}
                  />
                </span>
              </Step>
              <li aria-hidden="true" className="list-none">
                <Connector />
              </li>
              <Step n={6} title="Verbleibt ein Defizit aufgrund physikalischer Grenzen?">
                <p>
                  Ist die verfügbare Ladeleistung innerhalb des Zeitschritts
                  nicht ausreichend, wird das Defizit im folgenden Zeitschritt
                  erneut berücksichtigt. Der Ladezustand wird nicht künstlich
                  angehoben.
                </p>
              </Step>
              <li aria-hidden="true" className="list-none">
                <Connector />
              </li>
              <Step n={7} title="Regulärer Speicherbetrieb unter Einhaltung der verbleibenden Leistungs- und Kapazitätsgrenzen">
                <MethodikMath
                  math={tex`B_{\mathrm{ch,rest},i}=B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}-E_{\mathrm{Netz,Res},i}`}
                />
              </Step>
            </ol>
          </li>
        </ol>

        <div className="mx-auto mt-4 flex max-w-xl gap-3 border border-warning bg-warning-soft px-3 py-2.5">
          <svg
            viewBox="0 0 24 24"
            className="mt-0.5 h-5 w-5 shrink-0 text-warning"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M5.6 5.6 18.4 18.4" />
          </svg>
          <p className="text-sm leading-relaxed text-ink">
            <span className="font-semibold">Randbedingung in jedem Schritt:</span>{" "}
            Unterhalb der Reservegrenze erfolgt keine reguläre Entladung.
            Haushaltsstrom, Wärmepumpe, Elektroauto und Hilfsenergiebedarf
            dürfen die geschützte Notstromreserve nicht entladen.
          </p>
        </div>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
