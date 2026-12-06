"use client";

import { useMemo, useState } from "react";

import {
  TEMPORAL_DISTRIBUTION_LOAD_KWH,
  TEMPORAL_DISTRIBUTION_PROFILE_A_KWH,
  TEMPORAL_DISTRIBUTION_PROFILE_B_KWH,
  syntheticNoStorageBalance,
} from "@/lib/methodik/pvErzeugungQuarterHour";
import { formatPvErzeugungNumberDe } from "@/lib/methodik/pvErzeugungWeatherYears";
import { MethodikTable } from "@/components/methodik/MethodikTable";

type ProfileId = "A" | "B";

const PROFILES: Record<
  ProfileId,
  { label: string; pv: readonly number[] }
> = {
  A: { label: "Profil A", pv: TEMPORAL_DISTRIBUTION_PROFILE_A_KWH },
  B: { label: "Profil B", pv: TEMPORAL_DISTRIBUTION_PROFILE_B_KWH },
};

function IntervalChart({
  load,
  pv,
  title,
}: {
  load: readonly number[];
  pv: readonly number[];
  title: string;
}) {
  const max = Math.max(...load, ...pv, 0.001);
  return (
    <div className="border border-line-soft bg-surface px-3 py-3">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <svg
        viewBox="0 0 320 120"
        className="mt-2 h-auto w-full"
        role="img"
        aria-label={title}
      >
        {load.map((value, index) => {
          const x = 24 + index * 72;
          const hLoad = (value / max) * 70;
          const hPv = (pv[index]! / max) * 70;
          return (
            <g key={index}>
              <rect
                x={x}
                y={90 - hLoad}
                width="24"
                height={hLoad}
                fill="var(--color-ink-muted)"
                opacity="0.45"
              />
              <rect
                x={x + 28}
                y={90 - hPv}
                width="24"
                height={hPv}
                fill="var(--color-accent)"
              />
              <text
                x={x + 26}
                y={108}
                textAnchor="middle"
                className="fill-[var(--color-ink-muted)] text-[10px]"
              >
                {index + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-[11px] text-ink-muted">
        Grau: Last · Accent: PV (kWh je Viertelstunde)
      </p>
    </div>
  );
}

export function MethodikTemporalDistributionDemo() {
  const [active, setActive] = useState<ProfileId>("A");
  const balances = useMemo(() => {
    const a = syntheticNoStorageBalance(
      TEMPORAL_DISTRIBUTION_PROFILE_A_KWH,
      TEMPORAL_DISTRIBUTION_LOAD_KWH
    );
    const b = syntheticNoStorageBalance(
      TEMPORAL_DISTRIBUTION_PROFILE_B_KWH,
      TEMPORAL_DISTRIBUTION_LOAD_KWH
    );
    return { A: a, B: b };
  }, []);

  return (
    <figure
      id="zeitliche-verteilung-demo"
      className="my-6 border border-line bg-surface px-3 py-4 sm:px-5"
    >
      <figcaption className="methodik-kicker-muted">
        Einfluss der zeitlichen Verteilung
      </figcaption>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        Synthetisches Rechenbeispiel ohne Batteriespeicher. Keine gemessenen
        PVGIS-Daten und keine quantitative Fehlerabschätzung des
        SPEICHERGRENZE-Modells.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {(Object.keys(PROFILES) as ProfileId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={`border px-3 py-1.5 text-sm ${
              active === id
                ? "border-accent bg-accent-soft text-accent-text"
                : "border-line text-ink-secondary"
            }`}
            onClick={() => setActive(id)}
          >
            {PROFILES[id].label}
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <IntervalChart
          title="Profil A — PV nach der Last"
          load={TEMPORAL_DISTRIBUTION_LOAD_KWH}
          pv={TEMPORAL_DISTRIBUTION_PROFILE_A_KWH}
        />
        <IntervalChart
          title="Profil B — gleichmäßige PV-Verteilung"
          load={TEMPORAL_DISTRIBUTION_LOAD_KWH}
          pv={TEMPORAL_DISTRIBUTION_PROFILE_B_KWH}
        />
      </div>
      <div className="mt-4">
        <MethodikTable
          columns={[
            { key: "metric", header: "Kennzahl" },
            { key: "a", header: "Profil A", numeric: true },
            { key: "b", header: "Profil B", numeric: true },
          ]}
          rows={[
            [
              "PV-Energie",
              `${formatPvErzeugungNumberDe(balances.A.pvEnergyKwh, 1)} kWh`,
              `${formatPvErzeugungNumberDe(balances.B.pvEnergyKwh, 1)} kWh`,
            ],
            [
              "Verbrauch",
              `${formatPvErzeugungNumberDe(balances.A.loadEnergyKwh, 1)} kWh`,
              `${formatPvErzeugungNumberDe(balances.B.loadEnergyKwh, 1)} kWh`,
            ],
            [
              "Direkter Eigenverbrauch",
              `${formatPvErzeugungNumberDe(balances.A.directSelfConsumptionKwh, 1)} kWh`,
              `${formatPvErzeugungNumberDe(balances.B.directSelfConsumptionKwh, 1)} kWh`,
            ],
            [
              "Netzbezug",
              `${formatPvErzeugungNumberDe(balances.A.gridImportKwh, 1)} kWh`,
              `${formatPvErzeugungNumberDe(balances.B.gridImportKwh, 1)} kWh`,
            ],
            [
              "Einspeisung",
              `${formatPvErzeugungNumberDe(balances.A.gridExportKwh, 1)} kWh`,
              `${formatPvErzeugungNumberDe(balances.B.gridExportKwh, 1)} kWh`,
            ],
          ]}
        />
      </div>
      <p className="mt-3 text-sm text-ink-secondary">
        Aktive Ansicht: {PROFILES[active].label}. Gleiche Stundenenergie, andere
        zeitliche Übereinstimmung mit der Last.
      </p>
    </figure>
  );
}
