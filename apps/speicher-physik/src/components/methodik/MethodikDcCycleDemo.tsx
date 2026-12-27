"use client";

import { useId, useState, type ReactNode } from "react";

import {
  DC_CYCLE_DEMO,
  dcCycleEnergiesFromAc,
  modelEfficiencies,
} from "@/lib/methodik/speichermodellBattery";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

/**
 * Abbildung 10 of `/methodik/physikalisches-speichermodell`: relation between
 * the internal energy withdrawal, the DC-side discharge energy and the
 * AC-side energy output, and the resulting equivalent DC full cycles
 * n_DC = E_dis,DC / C (definition principle of Weniger 2013, Gl. 4.9).
 *
 * Both inputs are freely chosen; they are not simulated annual results and
 * the figure makes no statement about a suitable storage size. The
 * efficiencies are the production constants (`modelEfficiencies()`).
 */

const INK_MUTED = "var(--color-ink-muted)";

type Row = {
  id: string;
  label: string;
  symbol: ReactNode;
  kwh: number;
  fill: string;
  numerator?: boolean;
};

export function MethodikDcCycleDemo({
  label,
  caption,
}: {
  label: string;
  caption: ReactNode;
}) {
  const baseId = useId();
  const [capacityKwh, setCapacityKwh] = useState<number>(DC_CYCLE_DEMO.capacityDefaultKwh);
  const [acKwh, setAcKwh] = useState<number>(DC_CYCLE_DEMO.acDefaultKwh);

  const { etaChemDis, etaBatToAc } = modelEfficiencies();
  const e = dcCycleEnergiesFromAc(capacityKwh, acKwh);
  // fixed scale: the largest possible internal withdrawal of the slider range
  const axisMaxKwh = dcCycleEnergiesFromAc(capacityKwh, DC_CYCLE_DEMO.acMaxKwh).internalKwh;

  const kwh = (value: number) => `${formatDeNumber(value, 2)} kWh`;
  const pct = (value: number) => `${formatDeNumber(value * 100, 0)} %`;

  const rows: Row[] = [
    {
      id: "internal",
      label: "Intern entnommen",
      symbol: (
        <>
          E<sub>entnommen</sub> = E<sub>dis,AC</sub> / η<sub>dis</sub>
        </>
      ),
      kwh: e.internalKwh,
      fill: "color-mix(in srgb, var(--color-ink-secondary) 30%, var(--color-surface))",
    },
    {
      id: "dc",
      label: "DC-seitig entladen (Zähler der Kennzahl)",
      symbol: (
        <>
          E<sub>dis,DC</sub> = E<sub>dis,AC</sub> / η<sub>Bat→AC</sub>
        </>
      ),
      kwh: e.dcKwh,
      fill: "var(--color-accent)",
      numerator: true,
    },
    {
      id: "ac",
      label: "AC-seitig abgegeben",
      symbol: <>E<sub>dis,AC</sub></>,
      kwh: e.acKwh,
      fill: "color-mix(in srgb, var(--color-accent) 40%, var(--color-surface))",
    },
  ];

  const summary =
    `Bei ${formatDeNumber(capacityKwh, 0)} Kilowattstunden nutzbarer Kapazität und ` +
    `${formatDeNumber(acKwh, 0)} Kilowattstunden AC-seitiger Entladung pro Jahr: intern entnommen ${kwh(e.internalKwh)}, ` +
    `DC-seitig entladen ${kwh(e.dcKwh)}, ${formatDeNumber(e.dcCycles, 1)} äquivalente DC-Vollzyklen pro Jahr.`;

  return (
    <figure id="abbildung-10" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Interaktives Rechenbeispiel: äquivalente DC-Vollzyklen
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          Frei gewählte Eingaben, keine simulierten Jahresergebnisse und keine
          Dimensionierungsempfehlung.
        </p>

        <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <label htmlFor={`${baseId}-cap`} className="block">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink">Nutzbare Speicherkapazität C</span>
              <span className="methodik-metric text-sm tabular-nums text-ink">
                {formatDeNumber(capacityKwh, 0)}&nbsp;kWh
              </span>
            </span>
            <input
              id={`${baseId}-cap`}
              type="range"
              min={DC_CYCLE_DEMO.capacityMinKwh}
              max={DC_CYCLE_DEMO.capacityMaxKwh}
              step={DC_CYCLE_DEMO.capacityStepKwh}
              value={capacityKwh}
              aria-valuetext={`${formatDeNumber(capacityKwh, 0)} Kilowattstunden`}
              onChange={(event) => setCapacityKwh(Number(event.target.value))}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
            />
            <span className="mt-1 flex justify-between text-xs text-ink-muted">
              <span>{DC_CYCLE_DEMO.capacityMinKwh}&nbsp;kWh</span>
              <span>{DC_CYCLE_DEMO.capacityMaxKwh}&nbsp;kWh</span>
            </span>
          </label>
          <label htmlFor={`${baseId}-ac`} className="block">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink">AC-seitige Entladung pro Jahr</span>
              <span className="methodik-metric text-sm tabular-nums text-ink">
                {formatDeNumber(acKwh, 0)}&nbsp;kWh/a
              </span>
            </span>
            <input
              id={`${baseId}-ac`}
              type="range"
              min={DC_CYCLE_DEMO.acMinKwh}
              max={DC_CYCLE_DEMO.acMaxKwh}
              step={DC_CYCLE_DEMO.acStepKwh}
              value={acKwh}
              aria-valuetext={`${formatDeNumber(acKwh, 0)} Kilowattstunden pro Jahr`}
              onChange={(event) => setAcKwh(Number(event.target.value))}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
            />
            <span className="mt-1 flex justify-between text-xs text-ink-muted">
              <span>{formatDeNumber(DC_CYCLE_DEMO.acMinKwh, 0)}&nbsp;kWh/a</span>
              <span>{formatDeNumber(DC_CYCLE_DEMO.acMaxKwh, 0)}&nbsp;kWh/a</span>
            </span>
          </label>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
          Feste Wirkungsgrade des Batteriemodells:{" "}
          <span className="methodik-metric tabular-nums text-ink">
            η<sub>chem,dis</sub> = {pct(etaChemDis)}
          </span>
          ,{" "}
          <span className="methodik-metric tabular-nums text-ink">
            η<sub>Bat→AC</sub> = {pct(etaBatToAc)}
          </span>{" "}
          (nicht einstellbar).
        </p>

        <div className="mt-4 space-y-3">
          {rows.map((row) => (
            <div key={row.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className={row.numerator ? "font-semibold text-ink" : "text-ink"}>
                  {row.label}
                </span>
                <span className="methodik-metric tabular-nums text-ink">{kwh(row.kwh)}/a</span>
              </div>
              <div
                className="mt-1 h-4 w-full bg-surface-muted"
                style={row.numerator ? { outline: "2px solid var(--color-accent)", outlineOffset: 1 } : undefined}
              >
                <div
                  className="h-full"
                  style={{
                    width: `${axisMaxKwh > 0 ? (row.kwh / axisMaxKwh) * 100 : 0}%`,
                    background: row.fill,
                  }}
                />
              </div>
              <div className="mt-0.5 text-xs" style={{ color: INK_MUTED }}>
                {row.symbol}
              </div>
            </div>
          ))}
        </div>

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {summary}
        </p>
        <dl className="mt-4 grid gap-x-6 gap-y-3 border-t border-line-soft pt-3 sm:grid-cols-3"
        >
          <div className="min-w-0">
            <dt className="text-xs leading-snug text-ink-muted">Verlust Bat→AC</dt>
            <dd className="methodik-metric mt-0.5 text-lg tabular-nums tracking-tight">
              {kwh(e.lossBatToAcKwh)}/a
            </dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs leading-snug text-ink-muted">
              Äquivalente DC-Vollzyklen pro Jahr
            </dt>
            <dd className="methodik-metric mt-0.5 text-lg tabular-nums tracking-tight">
              {formatDeNumber(e.dcCycles, 1)}&nbsp;a<sup>−1</sup>
            </dd>
          </div>
        </dl>
        <p className="methodik-metric mt-3 overflow-x-auto text-sm tabular-nums text-ink">
          n<sub>DC</sub> = E<sub>dis,DC</sub> / C = {kwh(e.dcKwh)} / {formatDeNumber(capacityKwh, 0)}&nbsp;kWh ={" "}
          {formatDeNumber(e.dcCycles, 1)}&nbsp;a<sup>−1</sup>
        </p>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
