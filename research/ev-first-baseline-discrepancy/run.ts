/**
 * B1 — EV-first PV-surplus baseline discrepancy (research only).
 *
 * Measures, with the unchanged production code, how much grid-only EV
 * charging the 0 kWh baseline serves from PV:
 *   current baseline   SC0  = Σ min(pv, load)                 (physicalKernel.ts:589)
 *   corrected baseline SC0' = Σ min(pv, load − evGridOnly)
 *   δ = SC0 − SC0'  (= understatement of baseline grid import AND export)
 *
 * The load/EV assembly mirrors calculateSpeicherResult.ts:407-500 (EV-first
 * branch: chargingStrategy "pv-surplus" without phaseMode). Writes only
 * results.json in this folder. No database, no snapshot, no production edits.
 *
 * Run: npx vite-node --config research/ev-first-baseline-discrepancy/vite.config.ts \
 *        research/ev-first-baseline-discrepancy/run.ts
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  adaptPvToTimeStep,
  loadCombinedHourlyPvByYear,
} from "../../apps/speicher-physik/src/lib/multiYearSimulation";
import {
  buildHouseholdLoadForPipeline,
  householdLoadPipelineFromOption,
} from "../../apps/speicher-physik/src/lib/householdLoadPipeline";
import {
  mergeHouseholdLoadComponents,
  type LoadComponent,
} from "../../apps/speicher-physik/src/load/merge";
import { buildHeatPumpLoadComponent } from "../../apps/speicher-physik/src/load/resolveHeatPumpLoadComponent";
import {
  preflightEvLoadForYears,
  resolveEnabledEvConfig,
  resolveEvSurplusLoadForYear,
  type EvCalculationInput,
} from "../../apps/speicher-physik/src/load/resolveEvLoadComponent";
import {
  evClock,
  evWindowBounded,
  prepareEvSurplusYear,
} from "../../packages/ev-profile/src/index";
import {
  BATTERY_MODEL_VERSION,
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_YEARS,
  TIME_STEP_HOURS_15,
  calculateEigenverbrauch,
  runPhysicalKernel,
} from "../../packages/pv-core/src/index";

const OUT_DIR = dirname(fileURLToPath(import.meta.url));
const YEARS = [...DEFAULT_MULTI_YEAR_YEARS];
const AUX_KWH_PER_STEP =
  ((DEFAULT_BATTERY_SPEC.auxiliaryPowerW ?? 0) / 1000) * TIME_STEP_HOURS_15;
const PROPOSED_ANNUAL_BOUND_KWH =
  ((DEFAULT_BATTERY_SPEC.auxiliaryPowerW ?? 0) / 1000) * 8760; // 131.4
const CHECK_SIZES_KWH = [3, 10, 30];
const STEP_TOL_KWH = 1e-9;

// ---------------------------------------------------------------- setups ---

type PvCase = { id: string; label: string; lat: number; lon: number; kwp: number };
const PV_CASES: PvCase[] = [
  { id: "HH-6", label: "Hamburg, 6 kWp, 30° Süd", lat: 53.55, lon: 9.99, kwp: 6 },
  { id: "HH-10", label: "Hamburg, 10 kWp, 30° Süd", lat: 53.55, lon: 9.99, kwp: 10 },
  { id: "M-10", label: "München, 10 kWp, 30° Süd", lat: 48.14, lon: 11.58, kwp: 10 },
  { id: "M-15", label: "München, 15 kWp, 30° Süd", lat: 48.14, lon: 11.58, kwp: 15 },
];
const TILT_DEG = 30;
const UI_AZIMUTH_SOUTH = 180;

type Enabled = Extract<EvCalculationInput, { enabled: true }>;
const commuter = (o: Partial<Enabled> = {}): Enabled => ({
  enabled: true,
  annualKm: 15000,
  consumptionKwhPer100Km: 18,
  usableBatteryCapacityKwh: 60,
  typicalDailyKm: { WD: 40, SA: 20, SU: 10 },
  maxHomeChargePowerKw: 11,
  homeWindow: {
    WD: evWindowBounded(evClock(18, 0), evClock(7, 0)),
    SA: evWindowBounded(evClock(10, 0), evClock(16, 0)),
    SU: evWindowBounded(evClock(10, 0), evClock(20, 0)),
  },
  workplace: { enabled: true, kwhPerMonth: 80, chargingDaysPerMonth: 8 },
  chargingStrategy: "pv-surplus",
  reserveKwh: 0,
  ...o,
});
const homeOfficeWindows = {
  WD: evWindowBounded(evClock(8, 0), evClock(24, 0)),
  SA: evWindowBounded(evClock(8, 0), evClock(24, 0)),
  SU: evWindowBounded(evClock(8, 0), evClock(24, 0)),
};

const afternoonWindows = {
  WD: evWindowBounded(evClock(18, 0), evClock(16, 0)),
  SA: evWindowBounded(evClock(18, 0), evClock(16, 0)),
  SU: evWindowBounded(evClock(18, 0), evClock(16, 0)),
};

type Setup = {
  id: string;
  label: string;
  representative: boolean;
  householdKwh: number;
  heatPumpKwh: number | null;
  ev: Enabled;
};
const SETUPS: Setup[] = [
  {
    id: "S1-commuter",
    label: "Pendler (Fixture), 11 kW, Arbeitsplatzladen, Fenster WD 18–07",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter(),
  },
  {
    id: "S2-homeoffice-11kW",
    label: "Homeoffice, Fenster täglich 08–24, 11 kW, ohne Arbeitsplatzladen",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({ homeWindow: homeOfficeWindows, workplace: { enabled: false } }),
  },
  {
    id: "S3-homeoffice-3.7kW",
    label: "Homeoffice 08–24, 3,7 kW (einphasig)",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({
      homeWindow: homeOfficeWindows,
      workplace: { enabled: false },
      maxHomeChargePowerKw: 3.7,
    }),
  },
  {
    id: "S4-homeoffice-HP",
    label: "Homeoffice 08–24, 11 kW, mit Luft/Wasser-WP 4000 kWh",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: 4000,
    ev: commuter({ homeWindow: homeOfficeWindows, workplace: { enabled: false } }),
  },
  {
    id: "S5-highmileage",
    label: "Vielfahrer 25 000 km, Fenster 08–24, 11 kW",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({
      annualKm: 25000,
      typicalDailyKm: { WD: 80, SA: 50, SU: 30 },
      homeWindow: homeOfficeWindows,
      workplace: { enabled: false },
    }),
  },
  {
    id: "S6-reserve20",
    label: "Homeoffice 08–24, 11 kW, Abfahrtsreserve 20 kWh",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({
      homeWindow: homeOfficeWindows,
      workplace: { enabled: false },
      reserveKwh: 20,
    }),
  },
  {
    id: "S7-afternoon-11kW",
    label: "Tagsüber zu Hause, Abfahrt 16:00 (Fenster täglich 18–16), 11 kW",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({ homeWindow: afternoonWindows, workplace: { enabled: false } }),
  },
  {
    id: "S8-afternoon-3.7kW",
    label: "Tagsüber zu Hause, Abfahrt 16:00, 3,7 kW, Reserve 10 kWh",
    representative: true,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({
      homeWindow: afternoonWindows,
      workplace: { enabled: false },
      maxHomeChargePowerKw: 3.7,
      reserveKwh: 10,
    }),
  },
  {
    id: "X2-stress-afternoon",
    label: "Stresstest: 25 000 km, 2,3 kW, Reserve 30 kWh, Abfahrt 16:00",
    representative: false,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({
      annualKm: 25000,
      typicalDailyKm: { WD: 80, SA: 50, SU: 30 },
      homeWindow: afternoonWindows,
      workplace: { enabled: false },
      maxHomeChargePowerKw: 2.3,
      reserveKwh: 30,
    }),
  },
  {
    id: "X1-stress",
    label: "Stresstest: 25 000 km, 2,3 kW, Reserve 30 kWh, Fenster 08–24",
    representative: false,
    householdKwh: 4000,
    heatPumpKwh: null,
    ev: commuter({
      annualKm: 25000,
      typicalDailyKm: { WD: 80, SA: 50, SU: 30 },
      homeWindow: homeOfficeWindows,
      workplace: { enabled: false },
      maxHomeChargePowerKw: 2.3,
      reserveKwh: 30,
    }),
  },
];

// --------------------------------------------------------------- helpers ---

const sum = (a: ArrayLike<number>): number => {
  let t = 0;
  for (let i = 0; i < a.length; i++) t += a[i];
  return t;
};
const mean = (a: number[]): number => sum(a) / a.length;
const r = (x: number, d = 3): number => Number(x.toFixed(d));

type YearRow = {
  year: number;
  pvKwh: number;
  loadKwh: number;
  evHomeKwh: number;
  evGridOnlyKwh: number;
  evGridTailKwh: number;
  evGridHeadKwh: number;
  sc0CurrentKwh: number;
  sc0CorrectedKwh: number;
  deltaKwh: number;
  deltaTailKwh: number;
  deltaHeadKwh: number;
  deltaOtherKwh: number;
  stepsWithGrid: number;
  stepsWithDelta: number;
  maxStepDeltaKwh: number;
  stepBoundViolations: number;
  kernelBaselineMatchesCurrent: boolean;
  importBaselineCurrentKwh: number;
  importBaselineCorrectedKwh: number;
  exportBaselineCurrentKwh: number;
  exportBaselineCorrectedKwh: number;
  bySize: Record<
    number,
    { gridImportKwh: number; gridExportKwh: number; evGridInBatteryImportKwh: number }
  >;
};

async function measure(setup: Setup, pv: PvCase, pvByYear15: Record<number, number[]>) {
  const evConfig = resolveEnabledEvConfig(setup.ev);
  if (!evConfig || evConfig.chargingStrategy !== "pv-surplus" || evConfig.phaseMode != null) {
    throw new Error(`${setup.id}: not an EV-first PV-surplus configuration`);
  }
  preflightEvLoadForYears({ evInput: evConfig, years: YEARS });

  const heatPump =
    setup.heatPumpKwh != null
      ? buildHeatPumpLoadComponent({
          annualElectricalKwh: setup.heatPumpKwh,
          year: YEARS[0] ?? 2019,
          technology: "luftwasser",
          dhwService: "space_heat_and_dhw",
        }).component
      : null;
  const pipeline = householdLoadPipelineFromOption(undefined); // production default (dynamised)

  const rows: YearRow[] = [];
  for (const year of YEARS) {
    const pvKwh = pvByYear15[year];
    const household = buildHouseholdLoadForPipeline({
      annualConsumptionKWh: setup.householdKwh,
      year,
      pipeline,
    });
    const extras: LoadComponent[] = heatPump ? [heatPump] : [];
    const inflexible = mergeHouseholdLoadComponents({
      householdProfile: household,
      householdAnnualKwh: setup.householdKwh,
      extras,
    });
    const ev = resolveEvSurplusLoadForYear({
      evInput: evConfig,
      year,
      pvKwh,
      inflexibleLoadKwh: inflexible,
      auxiliaryKwhPerStep: AUX_KWH_PER_STEP,
    });
    const load = mergeHouseholdLoadComponents({
      householdProfile: household,
      householdAnnualKwh: setup.householdKwh,
      extras: [...extras, ev.component],
    });
    const grid = ev.gridOnlyKwh;

    const departures = prepareEvSurplusYear({ ...evConfig, year }).departures;
    const firstDep = departures[0]!.slot;
    const lastDep = departures[departures.length - 1]!.slot;

    const loadMinusGrid = load.map((v, i) => Math.max(0, v - grid[i]));
    const sc0Current = calculateEigenverbrauch(load, pvKwh);
    const sc0Corrected = calculateEigenverbrauch(loadMinusGrid, pvKwh);

    let deltaTail = 0;
    let deltaHead = 0;
    let deltaOther = 0;
    let gridTail = 0;
    let gridHead = 0;
    let stepsWithGrid = 0;
    let stepsWithDelta = 0;
    let maxStep = 0;
    let violations = 0;
    for (let i = 0; i < load.length; i++) {
      const d = Math.min(pvKwh[i], load[i]) - Math.min(pvKwh[i], loadMinusGrid[i]);
      if (grid[i] > 0) stepsWithGrid++;
      if (d > STEP_TOL_KWH) stepsWithDelta++;
      if (d > maxStep) maxStep = d;
      if (d > AUX_KWH_PER_STEP + STEP_TOL_KWH) violations++;
      if (i >= lastDep) {
        deltaTail += d;
        gridTail += grid[i];
      } else if (i < firstDep) {
        deltaHead += d;
        gridHead += grid[i];
      } else {
        deltaOther += d;
      }
    }

    // Kernel cross-check: unchanged production kernel, EV-first wiring.
    const kernel = runPhysicalKernel({
      years: [year],
      batterySizes: CHECK_SIZES_KWH,
      getLoadForYear: () => load,
      getPvForYear: () => pvKwh,
      getEvGridOnlyForYear: () => grid,
      backupReserveKwh: 0,
      timeStepHours: TIME_STEP_HOURS_15,
      includeHourly: false,
    });
    const ky = kernel.years[0]!;
    const pvSum = ky.pvYieldKwh;
    const loadSum = ky.loadKwh;
    const gridSum = sum(grid);
    const bySize: YearRow["bySize"] = {};
    for (const b of ky.batteries) {
      bySize[b.usableCapacityKwh] = {
        gridImportKwh: b.gridImportKwh,
        gridExportKwh: b.gridExportKwh,
        evGridInBatteryImportKwh: gridSum,
      };
    }
    if (kernel.batteryModelVersion !== BATTERY_MODEL_VERSION) throw new Error("model version");

    rows.push({
      year,
      pvKwh: pvSum,
      loadKwh: loadSum,
      evHomeKwh: ev.component.yearlyConsumption,
      evGridOnlyKwh: gridSum,
      evGridTailKwh: gridTail,
      evGridHeadKwh: gridHead,
      sc0CurrentKwh: sc0Current,
      sc0CorrectedKwh: sc0Corrected,
      deltaKwh: sc0Current - sc0Corrected,
      deltaTailKwh: deltaTail,
      deltaHeadKwh: deltaHead,
      deltaOtherKwh: deltaOther,
      stepsWithGrid,
      stepsWithDelta,
      maxStepDeltaKwh: maxStep,
      stepBoundViolations: violations,
      kernelBaselineMatchesCurrent: Object.is(ky.selfConsumptionWithoutStorageKwh, sc0Current),
      importBaselineCurrentKwh: loadSum - sc0Current,
      importBaselineCorrectedKwh: loadSum - sc0Corrected,
      exportBaselineCurrentKwh: pvSum - sc0Current,
      exportBaselineCorrectedKwh: pvSum - sc0Corrected,
      bySize,
    });
  }

  const deltas = rows.map((x) => x.deltaKwh);
  const worst = rows.reduce((a, b) => (b.deltaKwh > a.deltaKwh ? b : a));
  const summary = {
    setup: setup.id,
    pv: pv.id,
    meanDeltaKwh: mean(deltas),
    worstDeltaKwh: worst.deltaKwh,
    worstYear: worst.year,
    minDeltaKwh: Math.min(...deltas),
    meanDeltaTailKwh: mean(rows.map((x) => x.deltaTailKwh)),
    worstDeltaTailKwh: Math.max(...rows.map((x) => x.deltaTailKwh)),
    meanDeltaHeadKwh: mean(rows.map((x) => x.deltaHeadKwh)),
    worstDeltaHeadKwh: Math.max(...rows.map((x) => x.deltaHeadKwh)),
    meanEvGridOnlyKwh: mean(rows.map((x) => x.evGridOnlyKwh)),
    meanEvGridTailKwh: mean(rows.map((x) => x.evGridTailKwh)),
    meanEvHomeKwh: mean(rows.map((x) => x.evHomeKwh)),
    maxStepDeltaKwh: Math.max(...rows.map((x) => x.maxStepDeltaKwh)),
    stepBoundViolations: sum(rows.map((x) => x.stepBoundViolations)),
    maxStepsWithDelta: Math.max(...rows.map((x) => x.stepsWithDelta)),
    annualBoundHolds: rows.every((x) => x.deltaKwh <= PROPOSED_ANNUAL_BOUND_KWH + 1e-9),
    kernelBaselineMatchesCurrentAllYears: rows.every((x) => x.kernelBaselineMatchesCurrent),
  };
  return { summary, rows };
}

// ------------------------------------------------------------------ main ---

async function main() {
  const started = Date.now();
  const results: unknown[] = [];
  const summaries: Array<ReturnType<typeof Object>> = [];
  for (const pv of PV_CASES) {
    const t0 = Date.now();
    const hourly = await loadCombinedHourlyPvByYear(pv.lat, pv.lon, YEARS, [
      { systemSizeKwP: pv.kwp, tiltDeg: TILT_DEG, azimuthDeg: UI_AZIMUTH_SOUTH },
    ]);
    const pv15: Record<number, number[]> = {};
    for (const y of YEARS) pv15[y] = adaptPvToTimeStep(hourly[y]!, TIME_STEP_HOURS_15);
    console.log(`PVGIS ${pv.id}: ${((Date.now() - t0) / 1000).toFixed(1)} s, mean ${r(mean(YEARS.map((y) => sum(pv15[y]!))), 0)} kWh/a`);
    for (const setup of SETUPS) {
      const { summary, rows } = await measure(setup, pv, pv15);
      summaries.push(summary);
      results.push({ setup: { id: setup.id, label: setup.label, representative: setup.representative, householdKwh: setup.householdKwh, heatPumpKwh: setup.heatPumpKwh, ev: setup.ev }, pv, summary, rows });
      console.log(
        `${pv.id.padEnd(6)} ${setup.id.padEnd(20)} mean δ ${r(summary.meanDeltaKwh).toString().padStart(8)} worst δ ${r(summary.worstDeltaKwh).toString().padStart(8)} (${summary.worstYear}) tail mean ${r(summary.meanDeltaTailKwh)} worst ${r(summary.worstDeltaTailKwh)} | grid ${r(summary.meanEvGridOnlyKwh, 1)} tailGrid ${r(summary.meanEvGridTailKwh, 1)} δsteps ${summary.maxStepsWithDelta} maxStep ${r(summary.maxStepDeltaKwh * 1000, 4)} Wh viol ${summary.stepBoundViolations} kernel==cur ${summary.kernelBaselineMatchesCurrentAllYears}`
      );
    }
  }
  const out = {
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - started,
    batteryModelVersion: BATTERY_MODEL_VERSION,
    years: YEARS,
    timeStepHours: TIME_STEP_HOURS_15,
    auxiliaryKwhPerStep: AUX_KWH_PER_STEP,
    proposedAnnualBoundKwh: PROPOSED_ANNUAL_BOUND_KWH,
    definitions: {
      delta: "Σ_steps [min(pv, load) − min(pv, load − evGridOnly)]: understatement of baseline grid import and of baseline grid export (kWh/a)",
      tail: "steps at/after the last departure of the year (cyclic year-end grid top-up, extraTailGrid)",
      head: "steps before the first departure of the year (1 January, before the first trip)",
    },
    summaries,
    results,
  };
  writeFileSync(join(OUT_DIR, "results.json"), JSON.stringify(out, null, 1));
  console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
