"use client";

import { useId, useMemo, useState } from "react";

import {
  BATTERY_INTERVAL_SCENARIOS,
  formatBatteryIntervalKw,
  formatBatteryIntervalKwh,
  formatBatteryIntervalPct,
  getBatteryIntervalModelParams,
  simulateBatteryIntervalStep,
  type BatteryIntervalInputs,
  type BatteryIntervalScenarioId,
  type BatteryIntervalStepResult,
} from "@/lib/methodik/batteryIntervalStep";

const SCENARIO_LABELS: Record<BatteryIntervalScenarioId, string> = {
  ladung: "Batterieladung",
  entladung: "Batterieentladung",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function ResultRow({
  label,
  value,
  emphasize = false,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 ${
        emphasize ? "font-semibold text-ink" : "text-ink-secondary"
      }`}
    >
      <dt className="text-sm leading-snug">{label}</dt>
      <dd className="methodik-metric shrink-0 text-sm tabular-nums text-ink">
        {value}
      </dd>
    </div>
  );
}

function SliderField({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-ink">{label}</span>
        <span className="methodik-metric text-sm tabular-nums text-ink">
          {display}
        </span>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-none bg-surface-muted accent-[var(--color-accent)]"
      />
    </label>
  );
}

function SocBar({
  beforePct,
  afterPct,
  minSocPct,
}: {
  beforePct: number;
  afterPct: number;
  minSocPct: number;
}) {
  const before = clamp(beforePct, 0, 100);
  const after = clamp(afterPct, 0, 100);
  const reserve = clamp(minSocPct, 0, 100);
  return (
    <figure className="border border-line bg-surface px-3 py-3 sm:px-4">
      <figcaption className="methodik-kicker-muted">Ladezustand</figcaption>
      <svg
        viewBox="0 0 320 72"
        className="mt-3 h-auto w-full"
        role="img"
        aria-label={`SOC vorher ${before.toFixed(1)} Prozent, nachher ${after.toFixed(1)} Prozent`}
      >
        <rect
          x="8"
          y="18"
          width="304"
          height="28"
          fill="var(--color-surface-muted)"
          stroke="var(--color-line)"
          strokeWidth="1"
        />
        {reserve > 0 ? (
          <rect
            x="8"
            y="18"
            width={(304 * reserve) / 100}
            height="28"
            fill="color-mix(in srgb, var(--color-line-strong) 28%, transparent)"
          />
        ) : null}
        <rect
          x="8"
          y="18"
          width={(304 * after) / 100}
          height="28"
          fill="var(--color-accent-soft)"
        />
        <line
          x1={8 + (304 * before) / 100}
          y1="14"
          x2={8 + (304 * before) / 100}
          y2="50"
          stroke="var(--color-ink)"
          strokeWidth="1.5"
        />
        <text
          x="8"
          y="66"
          className="fill-[var(--color-ink-muted)]"
          style={{ fontSize: 10, fontFamily: "var(--font-mono)" }}
        >
          {`vorher ${before.toLocaleString("de-DE", { maximumFractionDigits: 2 })} % · nachher ${after.toLocaleString("de-DE", { maximumFractionDigits: 2 })} %`}
        </text>
      </svg>
    </figure>
  );
}

function FlowDiagram({ result }: { result: BatteryIntervalStepResult }) {
  const nodes = [
    { label: "PV", value: result.pvKwh },
    { label: "Last", value: result.loadKwh },
    { label: "Speicher", value: Math.max(result.chargePathKwh, result.dischargeAcKwh) },
    { label: "Netz", value: Math.max(result.gridImportTotalKwh, result.gridExportKwh) },
  ];
  return (
    <figure className="border border-line bg-surface px-3 py-3 sm:px-4">
      <figcaption className="methodik-kicker-muted">Energieflüsse</figcaption>
      <svg
        viewBox="0 0 360 168"
        className="mt-3 h-auto w-full"
        role="img"
        aria-label="Schema der Energieflüsse im Zeitintervall"
      >
        <rect x="12" y="12" width="88" height="44" fill="var(--color-surface-muted)" stroke="var(--color-line)" />
        <text x="56" y="30" textAnchor="middle" style={{ fontSize: 11, fontFamily: "var(--font-sans)", fill: "var(--color-ink)" }}>
          PV
        </text>
        <text x="56" y="46" textAnchor="middle" style={{ fontSize: 10, fontFamily: "var(--font-mono)", fill: "var(--color-ink)" }}>
          {formatBatteryIntervalKwh(result.pvKwh, 3)}
        </text>

        <rect x="136" y="12" width="88" height="44" fill="var(--color-surface-muted)" stroke="var(--color-line)" />
        <text x="180" y="30" textAnchor="middle" style={{ fontSize: 11, fontFamily: "var(--font-sans)", fill: "var(--color-ink)" }}>
          Verbraucher
        </text>
        <text x="180" y="46" textAnchor="middle" style={{ fontSize: 10, fontFamily: "var(--font-mono)", fill: "var(--color-ink)" }}>
          {formatBatteryIntervalKwh(result.loadKwh, 3)}
        </text>

        <rect x="260" y="12" width="88" height="44" fill="var(--color-surface-muted)" stroke="var(--color-line)" />
        <text x="304" y="30" textAnchor="middle" style={{ fontSize: 11, fontFamily: "var(--font-sans)", fill: "var(--color-ink)" }}>
          Hilfsenergie
        </text>
        <text x="304" y="46" textAnchor="middle" style={{ fontSize: 10, fontFamily: "var(--font-mono)", fill: "var(--color-ink)" }}>
          {formatBatteryIntervalKwh(result.auxiliaryKwh, 3)}
        </text>

        <rect x="84" y="88" width="100" height="52" fill="var(--color-accent-soft)" stroke="var(--color-line)" />
        <text x="134" y="110" textAnchor="middle" style={{ fontSize: 11, fontFamily: "var(--font-sans)", fill: "var(--color-ink)" }}>
          Batterie
        </text>
        <text x="134" y="126" textAnchor="middle" style={{ fontSize: 10, fontFamily: "var(--font-mono)", fill: "var(--color-ink)" }}>
          {result.chargePathKwh >= result.dischargeAcKwh
            ? `+${formatBatteryIntervalKwh(result.storedKwh, 3)}`
            : `−${formatBatteryIntervalKwh(result.dischargeFromSocKwh, 3)}`}
        </text>

        <rect x="220" y="88" width="100" height="52" fill="var(--color-surface-muted)" stroke="var(--color-line)" />
        <text x="270" y="110" textAnchor="middle" style={{ fontSize: 11, fontFamily: "var(--font-sans)", fill: "var(--color-ink)" }}>
          Netz
        </text>
        <text x="270" y="126" textAnchor="middle" style={{ fontSize: 10, fontFamily: "var(--font-mono)", fill: "var(--color-ink)" }}>
          {result.gridImportTotalKwh >= result.gridExportKwh
            ? `Bezug ${formatBatteryIntervalKwh(result.gridImportTotalKwh, 3)}`
            : `Einsp. ${formatBatteryIntervalKwh(result.gridExportKwh, 3)}`}
        </text>

        <defs>
          <marker
            id="battery-flow-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto"
          >
            <path d="M0 0 L10 5 L0 10 z" fill="var(--color-accent)" />
          </marker>
        </defs>
        <path
          d="M100 56 L100 88"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
          fill="none"
          markerEnd="url(#battery-flow-arrow)"
          opacity={result.chargePathKwh > 1e-9 ? 1 : 0.25}
        />
        <path
          d="M180 56 L134 88"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
          fill="none"
          markerEnd="url(#battery-flow-arrow)"
          opacity={result.directPvToHouseholdKwh > 1e-9 ? 1 : 0.25}
        />
        <path
          d="M270 56 L270 88"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
          fill="none"
          markerEnd="url(#battery-flow-arrow)"
          opacity={
            result.gridImportTotalKwh > 1e-9 || result.gridExportKwh > 1e-9
              ? 1
              : 0.25
          }
        />
        <title>{nodes.map((n) => `${n.label}: ${n.value.toFixed(5)} kWh`).join("; ")}</title>
      </svg>
    </figure>
  );
}

export function MethodikBatteryIntervalDemo() {
  const baseId = useId();
  const model = useMemo(() => getBatteryIntervalModelParams(), []);
  const [scenarioId, setScenarioId] =
    useState<BatteryIntervalScenarioId>("ladung");
  const [inputs, setInputs] = useState<BatteryIntervalInputs>(
    BATTERY_INTERVAL_SCENARIOS.ladung
  );

  const result = useMemo(
    () => simulateBatteryIntervalStep(inputs),
    [inputs]
  );

  function applyScenario(id: BatteryIntervalScenarioId) {
    setScenarioId(id);
    setInputs(BATTERY_INTERVAL_SCENARIOS[id]);
  }

  function reset() {
    setInputs(BATTERY_INTERVAL_SCENARIOS[scenarioId]);
  }

  function patch(partial: Partial<BatteryIntervalInputs>) {
    setInputs((current) => ({ ...current, ...partial }));
  }

  return (
    <div className="my-6 max-w-reading border border-line-soft bg-surface-muted p-4 sm:p-5">
      <div
        role="radiogroup"
        aria-labelledby={`${baseId}-scenario-label`}
        className="flex flex-col gap-1 border border-line bg-surface p-1 sm:flex-row"
      >
        <span id={`${baseId}-scenario-label`} className="sr-only">
          Anfangsszenario
        </span>
        {(Object.keys(SCENARIO_LABELS) as BatteryIntervalScenarioId[]).map(
          (id) => {
            const active = scenarioId === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => applyScenario(id)}
                className={
                  active
                    ? "border border-line-strong bg-surface px-3 py-2 text-left text-sm font-semibold text-ink sm:flex-1"
                    : "border border-transparent px-3 py-2 text-left text-sm text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink sm:flex-1"
                }
              >
                {SCENARIO_LABELS[id]}
              </button>
            );
          }
        )}
      </div>

      <div className="mt-4 space-y-4 border border-line bg-surface p-3 sm:p-4">
        <SliderField
          id={`${baseId}-pv`}
          label="PV-Leistung"
          value={inputs.pvPowerKw}
          min={0}
          max={15}
          step={0.1}
          display={formatBatteryIntervalKw(inputs.pvPowerKw)}
          onChange={(pvPowerKw) => patch({ pvPowerKw })}
        />
        <SliderField
          id={`${baseId}-load`}
          label="Verbraucherleistung"
          value={inputs.loadPowerKw}
          min={0}
          max={10}
          step={0.1}
          display={formatBatteryIntervalKw(inputs.loadPowerKw)}
          onChange={(loadPowerKw) => patch({ loadPowerKw })}
        />
        <SliderField
          id={`${baseId}-capacity`}
          label="Nutzbare Speicherkapazität"
          value={inputs.usableCapacityKwh}
          min={3}
          max={30}
          step={1}
          display={`${inputs.usableCapacityKwh.toLocaleString("de-DE")} kWh`}
          onChange={(usableCapacityKwh) => patch({ usableCapacityKwh })}
        />
        <SliderField
          id={`${baseId}-soc`}
          label="Ladezustand nach Selbstentladung"
          value={Math.round(inputs.socAfterSelfDischarge * 1000) / 10}
          min={0}
          max={100}
          step={0.5}
          display={formatBatteryIntervalPct(
            inputs.socAfterSelfDischarge * 100,
            1
          )}
          onChange={(pct) =>
            patch({ socAfterSelfDischarge: clamp(pct, 0, 100) / 100 })
          }
        />
        <SliderField
          id={`${baseId}-reserve`}
          label="Notstromreserve"
          value={inputs.reserveKwh}
          min={0}
          max={5}
          step={0.1}
          display={`${inputs.reserveKwh.toLocaleString("de-DE", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          })} kWh`}
          onChange={(reserveKwh) => patch({ reserveKwh })}
        />
        <p className="text-xs text-ink-muted">
          Zeitschritt:{" "}
          <span className="methodik-metric text-ink">15 Minuten</span> (fest)
        </p>
      </div>

      <aside className="mt-4 border border-line bg-surface px-3 py-3 text-sm sm:px-4">
        <p className="methodik-kicker-muted">Modellparameter</p>
        <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">
          <div className="flex justify-between gap-2">
            <dt className="text-ink-secondary">PV → Batterie</dt>
            <dd className="methodik-metric">
              {(model.pvToBatteryEfficiency * 100).toLocaleString("de-DE")} %
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-secondary">Chem. Laden</dt>
            <dd className="methodik-metric">
              {(model.batteryChargeEfficiency * 100).toLocaleString("de-DE")} %
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-secondary">Chem. Entladen</dt>
            <dd className="methodik-metric">
              {(model.batteryDischargeEfficiency * 100).toLocaleString("de-DE")}{" "}
              %
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-secondary">Batterie → AC</dt>
            <dd className="methodik-metric">
              {(model.batteryToAcEfficiency * 100).toLocaleString("de-DE")} %
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-secondary">Systemverbrauch</dt>
            <dd className="methodik-metric">{model.auxiliaryPowerW} W</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-secondary">Leistungsgrenze</dt>
            <dd className="methodik-metric">
              {result.powerLimitKw.toLocaleString("de-DE", {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}{" "}
              kW
            </dd>
          </div>
        </dl>
      </aside>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <FlowDiagram result={result} />
        <SocBar
          beforePct={result.socBeforePct}
          afterPct={result.socAfterPct}
          minSocPct={result.minSoc * 100}
        />
      </div>

      <dl className="mt-4 border border-line bg-surface px-3 py-2 sm:px-4">
        <ResultRow
          label="PV-Erzeugung"
          value={formatBatteryIntervalKwh(result.pvKwh)}
        />
        <ResultRow
          label="Verbraucherbedarf"
          value={formatBatteryIntervalKwh(result.loadKwh)}
        />
        <ResultRow
          label="Direkter PV-Verbrauch"
          value={formatBatteryIntervalKwh(result.directPvToHouseholdKwh)}
        />
        <ResultRow
          label="Hilfsenergiebedarf"
          value={formatBatteryIntervalKwh(result.auxiliaryKwh)}
        />
        <ResultRow
          label="Energie am Ladepfad"
          value={formatBatteryIntervalKwh(result.chargePathKwh)}
        />
        <ResultRow
          label="Gespeicherte Energie"
          value={formatBatteryIntervalKwh(result.storedKwh)}
        />
        <ResultRow
          label="AC-seitige Entladung"
          value={formatBatteryIntervalKwh(result.dischargeAcKwh)}
        />
        <ResultRow
          label="Intern entnommene Energie"
          value={formatBatteryIntervalKwh(result.dischargeFromSocKwh)}
        />
        <ResultRow
          label="Ladeverluste"
          value={formatBatteryIntervalKwh(result.chargeLossKwh)}
        />
        <ResultRow
          label="Entladeverluste"
          value={formatBatteryIntervalKwh(result.dischargeLossKwh)}
        />
        <ResultRow
          label="Netzbezug Haushalt"
          value={formatBatteryIntervalKwh(result.gridToHouseholdKwh)}
        />
        <ResultRow
          label="Netzbezug Hilfsenergie"
          value={formatBatteryIntervalKwh(result.gridToAuxiliaryKwh)}
        />
        <ResultRow
          label="Netzbezug Reservenerhaltung"
          value={formatBatteryIntervalKwh(result.gridToReserveKwh)}
        />
        <ResultRow
          label="Gesamter Netzbezug"
          value={formatBatteryIntervalKwh(result.gridImportTotalKwh)}
          emphasize
        />
        <ResultRow
          label="Netzeinspeisung"
          value={formatBatteryIntervalKwh(result.gridExportKwh)}
          emphasize
        />
        <ResultRow
          label="SOC vorher"
          value={formatBatteryIntervalPct(result.socBeforePct)}
        />
        <ResultRow
          label="SOC nachher"
          value={formatBatteryIntervalPct(result.socAfterPct)}
        />
        <ResultRow
          label="Leistungsgrenze"
          value={formatBatteryIntervalKw(result.powerLimitKw, 1)}
        />
        <ResultRow
          label="Energiebilanzabweichung"
          value={formatBatteryIntervalKwh(result.energyBalanceErrorKwh, 8)}
        />
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={reset}
          className="border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          Ausgangswerte zurücksetzen
        </button>
      </div>
    </div>
  );
}
