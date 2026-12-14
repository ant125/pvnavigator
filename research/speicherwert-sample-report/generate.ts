/**
 * Generates the labelled SAMPLE report for the Speicherwert results page.
 *
 *   npx vite-node research/speicherwert-sample-report/generate.ts
 *
 * Output: apps/speicherwert/src/report/sampleReport.json
 *
 * The sample is a real run of the shared engine (prepareScenario +
 * simulateOperatingYears, live PVGIS) priced with @energy-economics/core, for
 * a generic reference point (Munich city centre), not a customer. Prices and
 * the feed-in tariff are illustrative values, not official or forecast
 * values. The page only displays this file; it computes nothing.
 *
 * The planning size is NOT recomputed here. It comes from a local
 * SPEICHERGRENZE run with the same inputs (2026-12-14: technical boundary
 * 7 kWh, planning size 9 kWh) and is passed in below.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  linearUsableCapacityFraction,
  prepareScenario,
  simulateOperatingYears,
} from "../../packages/energy-simulation/src/index";
import {
  PRICE_GROWTH_SCENARIOS_V1,
  calculateStorageBenefitScenarios,
} from "../../packages/energy-economics/src/index";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "../../apps/speicherwert/src/report/sampleReport.json");

const SOURCE = {
  latitude: 48.1374,
  longitude: 11.5755,
  locationLabel: "80331 München (Referenzpunkt)",
  pvSystemKwP: 9.6,
  tiltDeg: 30,
  azimuthDeg: 180,
  annualConsumptionKWh: 4500,
  backupReserveKwh: 0,
  /** From the local SPEICHERGRENZE reference run with the same inputs. */
  technicalBoundaryKwh: 7,
  planningCapacityKwh: 9,
};

/** Illustrative prices (EUR/kWh). Not official, not a forecast. */
const IMPORT_PRICE_EUR_PER_KWH = 0.35;
const FEED_IN_EUR_PER_KWH = 0.08;
const COMMISSIONING_YEAR = 2027;

const round = (value: number, digits: number) => {
  const f = 10 ** digits;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

async function main() {
  const t0 = performance.now();
  const scenario = await prepareScenario({
    latitude: SOURCE.latitude,
    longitude: SOURCE.longitude,
    pvSystemKwP: SOURCE.pvSystemKwP,
    tiltDeg: SOURCE.tiltDeg,
    azimuthDeg: SOURCE.azimuthDeg,
    annualConsumptionKWh: SOURCE.annualConsumptionKWh,
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    pvgisRoofFetchConcurrency: PVGIS_ROOF_FETCH_CONCURRENCY_DEFAULT,
  });
  const ledger = await simulateOperatingYears(scenario, {
    backupReserveKwh: SOURCE.backupReserveKwh,
  });
  const priced = calculateStorageBenefitScenarios(ledger, {
    importTariff: { grossVariablePriceEurPerKwh: IMPORT_PRICE_EUR_PER_KWH },
    feedInTariff: {
      segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: FEED_IN_EUR_PER_KWH }],
    },
  });

  // End-of-year capacity is read from the same locked curve the ledger used.
  if (ledger.capacityCurveId !== USABLE_CAPACITY_LINEAR_100_80_70_V1.id) {
    throw new Error(`unexpected capacity curve ${ledger.capacityCurveId}`);
  }

  const sohByYear = new Map<number, number>();
  for (const row of ledger.results) sohByYear.set(row.operatingYear, row.stateOfHealth);

  const scenarios = priced.map((result) => {
    const scenarioDef = PRICE_GROWTH_SCENARIOS_V1.find((s) => s.id === result.priceGrowthScenarioId)!;
    return {
      id: scenarioDef.id,
      annualGrowthPct: round(result.annualPriceGrowth * 100, 2),
      isDefault: result.isDefaultScenario,
      /** Per operating year; identical for every capacity in this scenario. */
      years: result.capacities[0].annual.map((a) => ({
        operatingYear: a.operatingYear,
        /** Modelled capacity of year t: mid-year value = annual mean of the linear fade. */
        usableCapacityPct: round((sohByYear.get(a.operatingYear) ?? Number.NaN) * 100, 1),
        /** Capacity at the end of year t on the same curve (display only, not simulated). */
        usableCapacityEndOfYearPct: round(linearUsableCapacityFraction(a.operatingYear) * 100, 1),
        importPriceCtPerKwh: round(a.importPriceEurPerKwh * 100, 2),
        feedInCtPerKwh: round(a.feedInTariffEurPerKwh * 100, 2),
      })),
      capacities: result.capacities.map((capacity) => {
        const sum = (to: number, key: "avoidedImportCostEur" | "lostFeedInRevenueEur" | "avoidedImportKwh" | "lostExportKwh") =>
          capacity.annual.filter((a) => a.operatingYear <= to).reduce((s, a) => s + a[key], 0);
        const horizon = (to: number) => ({
          benefitEur: round(to === 10 ? capacity.cumulativeBenefit10Eur : capacity.cumulativeBenefit15Eur, 2),
          avoidedImportCostEur: round(sum(to, "avoidedImportCostEur"), 2),
          lostFeedInRevenueEur: round(sum(to, "lostFeedInRevenueEur"), 2),
          avoidedImportKwh: round(sum(to, "avoidedImportKwh"), 1),
          lostExportKwh: round(sum(to, "lostExportKwh"), 1),
        });
        return {
          nominalCapacityKwh: capacity.nominalCapacityKwh,
          after10Years: horizon(10),
          after15Years: horizon(15),
          /** One tuple per operating year, columns in `annualColumns`. */
          annual: capacity.annual.map((a) => [
            round(a.avoidedImportKwh, 1),
            round(a.avoidedImportCostEur, 2),
            round(a.lostExportKwh, 1),
            round(a.lostFeedInRevenueEur, 2),
            round(a.benefitEur, 2),
            round(a.cumulativeBenefitEur, 2),
          ]),
        };
      }),
    };
  });

  const report = {
    kind: "speicherwert-sample-report/v2",
    sample: true,
    generatedAt: new Date().toISOString().slice(0, 10),
    generator: "research/speicherwert-sample-report/generate.ts",
    source: {
      locationLabel: SOURCE.locationLabel,
      pvSystemKwP: SOURCE.pvSystemKwP,
      tiltDeg: SOURCE.tiltDeg,
      azimuthDeg: SOURCE.azimuthDeg,
      annualConsumptionKwh: SOURCE.annualConsumptionKWh,
      backupReserveKwh: SOURCE.backupReserveKwh,
      technicalBoundaryKwh: SOURCE.technicalBoundaryKwh,
      planningCapacityKwh: SOURCE.planningCapacityKwh,
      weatherYears: { first: Math.min(...ledger.weatherYears), last: Math.max(...ledger.weatherYears), count: ledger.weatherYears.length },
      loadProfile: "BDEW H25, dynamisiert",
      batteryModelVersion: ledger.batteryModelVersion,
      capacityCurveId: ledger.capacityCurveId,
    },
    inputs: {
      importPriceCtPerKwh: round(IMPORT_PRICE_EUR_PER_KWH * 100, 2),
      feedInCtPerKwh: round(FEED_IN_EUR_PER_KWH * 100, 2),
      commissioningYear: COMMISSIONING_YEAR,
    },
    annualColumns: [
      "avoidedImportKwh",
      "avoidedImportCostEur",
      "lostExportKwh",
      "lostFeedInRevenueEur",
      "benefitEur",
      "cumulativeBenefitEur",
    ],
    scenarios,
  };
  writeFileSync(OUT, `${JSON.stringify(report)}\n`);
  const s2 = scenarios.find((s) => s.isDefault)!;
  const pick = (c: number) => s2.capacities.find((x) => x.nominalCapacityKwh === c)!;
  console.log(
    `wrote ${OUT} (${((performance.now() - t0) / 1000).toFixed(1)} s)`,
    [3, 5, 6, 9, 15, 30].map((c) => `${c} kWh: K10 ${pick(c).after10Years.benefitEur} € / K15 ${pick(c).after15Years.benefitEur} €`),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
