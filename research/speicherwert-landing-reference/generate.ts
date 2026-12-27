/**
 * Generates the reference dataset of the SPEICHERWERT landing page.
 *
 *   npx vite-node research/speicherwert-landing-reference/generate.ts            # replay recorded PVGIS, write file
 *   npx vite-node research/speicherwert-landing-reference/generate.ts -- --check # regenerate in memory, compare with the file
 *   npx vite-node research/speicherwert-landing-reference/generate.ts -- --live  # real PVGIS (needs the service to be up)
 *
 * Output: apps/speicherwert/src/landing/solar/reference/referenceDataset.json
 *
 * Everything is produced by the existing engine, unmodified:
 *   - prepareScenario / runScenarioKernel           (packages/energy-simulation)
 *   - deriveDcFullCycleTechnicalSize and
 *     deriveRecommendedInitialCapacityKwh           (SPEICHERGRENZE sizing rule, apps/speicher-physik)
 *   - simulateOperatingYears                        (meter ledger, 28 capacities × 15 operating years × 15 weather years)
 * The dataset stores the physical meter ledger only. Prices are applied in the
 * browser by `@energy-economics/core` (calculateStorageBenefit), so the page
 * contains no second financial model and no physics.
 *
 * The reference system is a generic anonymous reference point (Munich city
 * centre, the same point as the B7 benchmark and the sample report), not a
 * customer. Weather replay: the PVGIS responses recorded for the B7 benchmark
 * (research/speicherwert-benchmark/pvgis-fixtures). An unknown PVGIS request
 * fails; nothing is substituted or scaled.
 *
 * The file contains no timestamp, so identical inputs give identical bytes.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

import {
  CAPACITY_SWEEP_ID,
  DEFAULT_WEATHER_DATABASE,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
  STEPS_PER_DAY_15,
  TIME_STEP_HOURS_15,
  BATTERY_MODEL_VERSION,
  nonLeapQuarterHourDayStart,
  findKernelYear,
  findKernelYearBattery,
} from "../../packages/pv-core/src/index";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  prepareScenario,
  runScenarioKernel,
  simulateMultiYearSpeicherGrenz,
  simulateOperatingYears,
} from "../../packages/energy-simulation/src/index";
import {
  BENEFIT_METHOD_REGISTRY_ID,
  PRICE_GROWTH_REGISTRY_ID,
} from "../../packages/energy-economics/src/index";
import {
  PLANNING_REMAINING_CAPACITY_FRACTION,
  SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
  deriveDcFullCycleTechnicalSize,
  deriveRecommendedInitialCapacityKwh,
} from "../../apps/speicher-physik/src/lib/speicherRecommendation";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../apps/speicherwert/src/landing/solar/reference/referenceDataset.json");
const FIXTURES = join(HERE, "../speicherwert-benchmark/pvgis-fixtures");

const args = process.argv.slice(2).filter((a) => a !== "--");
const LIVE = args.includes("--live");
const CHECK = args.includes("--check");

/**
 * The reference system. Location and roof are the generic reference of the B7
 * benchmark (single roof 35° / south, the one PVGIS request recorded for
 * 6 kWp). The consumption is the figure of the approved landing example.
 */
const SYSTEM = {
  locationLabel: "München, Stadtzentrum (anonymer Referenzpunkt)",
  latitude: 48.1374,
  longitude: 11.5755,
  pvSystemKwP: 6,
  tiltDeg: 35,
  azimuthDeg: 180,
  annualConsumptionKwh: 6200,
  backupReserveKwh: 0,
} as const;

/** Prices of the approved example (EUR/kWh). Defaults of the page; the browser re-prices. */
const PRICES = { importCtPerKwh: 32, feedInCtPerKwh: 8 } as const;

const SUMMER_DAY = { month: 6, day: 20 } as const;

function installReplayFetch(): { finish: () => { requests: number; responsesSha256: string } } {
  const index: Record<string, string> = JSON.parse(readFileSync(join(FIXTURES, "index.json"), "utf8"));
  const hash = createHash("sha256");
  let requests = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const file = index[url];
    if (!file) throw new Error(`replay: no recorded PVGIS response for ${url}`);
    const body = gunzipSync(readFileSync(join(FIXTURES, file)));
    requests += 1;
    hash.update(url).update("\0").update(body);
    return new Response(body.toString("utf8"), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { finish: () => ({ requests, responsesSha256: hash.digest("hex") }) };
}

async function build() {
  const replayHandle = LIVE ? null : installReplayFetch();
  const scenario = await prepareScenario({
    latitude: SYSTEM.latitude,
    longitude: SYSTEM.longitude,
    pvSystemKwP: SYSTEM.pvSystemKwP,
    tiltDeg: SYSTEM.tiltDeg,
    azimuthDeg: SYSTEM.azimuthDeg,
    annualConsumptionKWh: SYSTEM.annualConsumptionKwh,
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    pvgisRoofFetchConcurrency: PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  });

  // 1. SPEICHERGRENZE sizing on the production sweep (3-30 kWh, 15 weather years, new battery).
  const kernel = await runScenarioKernel(scenario, { backupReserveKwh: SYSTEM.backupReserveKwh });
  const sizing = deriveDcFullCycleTechnicalSize({
    batterySizes: kernel.batterySizes,
    averageBatteryDischargedKwh: kernel.averageBatteryDischargedKwh,
    averageDischargeLossBatteryToAcKwh: kernel.averageDischargeLossBatteryToAcKwh,
  });
  if (sizing.status !== "selected") throw new Error(`technical sizing status ${sizing.status}`);
  const planningCapacityKwh = deriveRecommendedInitialCapacityKwh({
    technicalSizeKwh: sizing.technicalSizeKwh,
    backupReserveKwh: SYSTEM.backupReserveKwh,
  });
  if (!kernel.batterySizes.includes(planningCapacityKwh)) {
    throw new Error(`planning capacity ${planningCapacityKwh} kWh is outside the simulated sweep`);
  }

  // 2. Meter ledger for the display: 28 capacities × 15 operating years (weather-year means).
  const ledger = await simulateOperatingYears(scenario, { backupReserveKwh: SYSTEM.backupReserveKwh });
  if (ledger.batteryModelVersion !== BATTERY_MODEL_VERSION) throw new Error("battery model version mismatch");
  if (ledger.capacityCurveId !== USABLE_CAPACITY_LINEAR_100_80_70_V1.id) throw new Error("unexpected capacity curve");

  const capacities = ledger.nominalCapacitiesKwh;
  const operatingYears = ledger.operatingYears;
  const rowOf = new Map(ledger.results.map((r) => [`${r.nominalCapacityKwh}/${r.operatingYear}`, r]));
  const avoidedImportKwh: number[][] = [];
  const lostExportKwh: number[][] = [];
  for (const c of capacities) {
    avoidedImportKwh.push(operatingYears.map((t) => rowOf.get(`${c}/${t}`)!.mean.avoidedImportKwh));
    lostExportKwh.push(operatingYears.map((t) => rowOf.get(`${c}/${t}`)!.mean.lostExportKwh));
  }

  // 3. One authentic summer day for the process illustration: the weather year whose PV yield is closest to the
  //    multi-year mean (same rule as the SPEICHERGRENZE day diagram), 20 June, planning capacity, new battery.
  const pvMean = kernel.years.reduce((s, y) => s + y.pvYieldKwh, 0) / kernel.years.length;
  // Same rule as selectClosestPvWeatherYear (apps/speicher-physik technicalDayProfiles.ts; not imported, that module
  // pulls server-only app code): smallest |yield - mean|, earlier year on a tie.
  const dayYear = [...kernel.years]
    .sort((a, b) => Math.abs(a.pvYieldKwh - pvMean) - Math.abs(b.pvYieldKwh - pvMean) || a.year - b.year)[0].year;
  const detail = await simulateMultiYearSpeicherGrenz({
    getLoadForYear: (year) => scenario.loadByYear[year],
    getPvForYear: scenario.getPvForYear,
    latitude: scenario.latitude,
    longitude: scenario.longitude,
    pvSurfaces: scenario.pvSurfaces,
    years: [dayYear],
    batterySizes: [planningCapacityKwh],
    backupReserveKwh: SYSTEM.backupReserveKwh,
    includeHourly: true,
    hourlyBatterySizes: [planningCapacityKwh],
    timeStepHours: TIME_STEP_HOURS_15,
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
  });
  const detailYear = findKernelYear(detail, dayYear)!;
  const battery = findKernelYearBattery(detailYear, planningCapacityKwh)!;
  const series = battery.hourly;
  const pv = detailYear.hourlyPvKwh;
  const load = detailYear.hourlyLoadKwh;
  if (!series || !pv || !load) throw new Error("hourly series missing in the day run");
  // The day run must reproduce the annual figures of the main sweep for the same year and size.
  const mainBattery = findKernelYearBattery(findKernelYear(kernel, dayYear)!, planningCapacityKwh)!;
  if (mainBattery.gridImportKwh !== battery.gridImportKwh || mainBattery.gridExportKwh !== battery.gridExportKwh) {
    throw new Error("day run differs from the main sweep");
  }
  const start = nonLeapQuarterHourDayStart(SUMMER_DAY.month, SUMMER_DAY.day);
  const sum4 = (a: readonly number[], hour: number) => {
    let s = 0;
    for (let q = 0; q < 4; q += 1) s += a[start + hour * 4 + q];
    return s;
  };
  const hours = Array.from({ length: 24 }, (_, h) => ({
    pvKwh: sum4(pv, h),
    loadKwh: sum4(load, h),
    batteryChargeKwh: sum4(series.batteryChargeKwh, h),
    batteryDischargeKwh: sum4(series.batteryDischargeKwh, h),
  }));
  if (STEPS_PER_DAY_15 !== 96) throw new Error("unexpected steps per day");

  const replay = replayHandle ? replayHandle.finish() : null;
  const dataset = {
    kind: "speicherwert-landing-reference/v1",
    generator: "research/speicherwert-landing-reference/generate.ts",
    anonymised: true,
    system: SYSTEM,
    prices: PRICES,
    versions: {
      batteryModel: ledger.batteryModelVersion,
      physicalKernelSchema: PHYSICAL_KERNEL_SCHEMA_VERSION,
      capacitySweepId: CAPACITY_SWEEP_ID,
      capacityCurveId: ledger.capacityCurveId,
      zeroStorageBaseline: ledger.zeroStorageBaselineVersion ?? null,
      householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
      weatherDatabase: DEFAULT_WEATHER_DATABASE,
      sizingRule: SIZING_RULE_DC_FULL_CYCLES_RESERVE_ADDITIVE,
      benefitMethod: BENEFIT_METHOD_REGISTRY_ID,
      priceGrowthSet: PRICE_GROWTH_REGISTRY_ID,
    },
    weatherYears: ledger.weatherYears,
    weatherSource: replay ? { mode: "replay", pvgisRequests: replay.requests, responsesSha256: replay.responsesSha256 } : { mode: "live" },
    sizing: {
      minimumFullCyclesPerYear: 250,
      planningRemainingFraction: PLANNING_REMAINING_CAPACITY_FRACTION,
      technicalBoundaryKwh: sizing.technicalSizeKwh,
      planningCapacityKwh,
      sweepKwh: kernel.batterySizes,
      fullCyclesBySize: kernel.batterySizes.map((c) => sizing.cyclesBySize[c]),
    },
    baseline: {
      meanPvYieldKwh: pvMean,
      meanGridImportKwh: ledger.baseline.mean.gridImportKwh,
      meanGridExportKwh: ledger.baseline.mean.gridExportKwh,
    },
    ledger: {
      capacitiesKwh: capacities,
      operatingYears,
      /** [capacity index][operating year index], kWh/year, mean over the weather years, full precision. */
      avoidedImportKwh,
      lostExportKwh,
    },
    day: {
      date: `${dayYear}-${String(SUMMER_DAY.month).padStart(2, "0")}-${String(SUMMER_DAY.day).padStart(2, "0")}`,
      weatherYear: dayYear,
      capacityKwh: planningCapacityKwh,
      selection: "weather year with the PV yield closest to the 15-year mean; 20 June; planning capacity, new battery",
      unit: "kWh per clock hour (= mean kW)",
      hours,
    },
  };
  return `${JSON.stringify(dataset, null, 1)}\n`;
}

async function main() {
  const t0 = performance.now();
  const text = await build();
  const sha = createHash("sha256").update(text).digest("hex");
  const seconds = ((performance.now() - t0) / 1000).toFixed(1);
  if (CHECK) {
    if (!existsSync(OUT)) throw new Error(`no dataset at ${OUT}`);
    const existing = readFileSync(OUT, "utf8");
    const same = existing === text;
    console.log(`${same ? "IDENTICAL" : "DIFFERENT"} regenerated sha256 ${sha} vs file ${createHash("sha256").update(existing).digest("hex")} (${seconds} s)`);
    process.exit(same ? 0 : 1);
  }
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, text);
  console.log(`wrote ${OUT} (${(text.length / 1024).toFixed(1)} KiB, sha256 ${sha}, ${seconds} s)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
