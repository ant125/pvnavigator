import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  linearUsableCapacityFraction,
} from "@energy-simulation/core";
import { PRICE_GROWTH_SCENARIOS_V1, benefitHorizonTotals } from "@energy-economics/core";
import { modelVersionHasReserveMaintenance } from "@pv-core/calculations";
import type { PricedJob } from "@speicherwert/store";

import {
  ANNUAL_COLUMNS,
  JOB_REPORT_KIND,
  ReportDataError,
  assertReport,
  type AnnualTuple,
  type ReserveCoverage,
  type SpeicherwertReport,
} from "@/report/model";

import { sizeOnAxis, sourceSummaryOf } from "./sourceSummary";

/** Prices as the user entered them (ct/kWh); the job is priced with ct / 100 EUR/kWh. */
export type EnteredPrices = { importCtPerKwh: number; feedInCtPerKwh: number };

/** Display-only facts of the live source row, read with the user's session. */
export type SourceDisplay = {
  summaryAddress: string | null;
  /** `result_snapshot.presentation` of the source row. */
  presentation: unknown;
  /** Server-written provenance still valid: the sizing figures are the ones SPEICHERGRENZE computed. */
  provenanceValid: boolean;
};

const LOAD_PROFILE_LABEL: Record<string, string> = {
  [HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1]: "BDEW H25, dynamisiert",
  [HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED]: "BDEW H25, nicht dynamisiert",
};

const round = (value: number, digits: number) => {
  const f = 10 ** digits;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

const germanDate = (at: Date) =>
  at.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * Display model of a priced, completed Speicherwert job. Every figure comes
 * from the stored ledger and the pricing computed by @energy-economics/core
 * (`priced.document`); this function only selects, sums per horizon through
 * `benefitHorizonTotals` and rounds for display. Source facts come from the
 * frozen job input; sizing figures only from a source with valid provenance.
 */
export function buildJobReport(
  priced: PricedJob,
  prices: EnteredPrices,
  source: SourceDisplay,
  at: Date = new Date(),
): SpeicherwertReport {
  const { job, ledger, document } = priced;
  if (job.status !== "complete" || document.ledgerSha256 !== job.ledger_sha256) {
    throw new ReportDataError("Preisberechnung gehört nicht zum abgeschlossenen Ledger.");
  }
  if (ledger.capacityCurveId !== USABLE_CAPACITY_LINEAR_100_80_70_V1.id) {
    throw new ReportDataError(`Unbekannte Kapazitätskurve ${ledger.capacityCurveId}.`);
  }
  const loadProfile = LOAD_PROFILE_LABEL[job.source_household_load_pipeline];
  if (!loadProfile) throw new ReportDataError("Unbekanntes Lastprofil der Quelle.");

  const sohByYear = new Map<number, number>();
  for (const row of ledger.results) {
    const known = sohByYear.get(row.operatingYear);
    if (known !== undefined && !Object.is(known, row.stateOfHealth)) {
      throw new ReportDataError(`Betriebsjahr ${row.operatingYear}: uneinheitliche Kapazität.`);
    }
    sohByYear.set(row.operatingYear, row.stateOfHealth);
  }

  // Years in which the reserve takes all remaining usable capacity (ledger
  // flag, validated against reserve / C_eff ≥ maxSoc when the block was stored).
  const coverageByCapacity = new Map<number, { years: number[]; maxUsableKwh: number }>();
  for (const row of ledger.results) {
    if (typeof row.reserveCoversCapacity !== "boolean") {
      throw new ReportDataError(`Betriebsjahr ${row.operatingYear}: Angabe zur Notstromreserve fehlt.`);
    }
    if (!row.reserveCoversCapacity) continue;
    const entry = coverageByCapacity.get(row.nominalCapacityKwh) ?? { years: [], maxUsableKwh: 0 };
    entry.years.push(row.operatingYear);
    entry.maxUsableKwh = Math.max(entry.maxUsableKwh, row.effectiveCapacityKwh);
    coverageByCapacity.set(row.nominalCapacityKwh, entry);
  }
  const reserveCoverage: ReserveCoverage[] = [...coverageByCapacity.entries()]
    .sort(([a], [b]) => a - b)
    .map(([nominalCapacityKwh, entry]) => ({
      nominalCapacityKwh,
      operatingYears: entry.years.sort((a, b) => a - b),
      maxUsableCapacityKwh: round(entry.maxUsableKwh, 1),
    }));

  const scenarios = document.scenarios.map((result) => {
    const definition = PRICE_GROWTH_SCENARIOS_V1.find((s) => s.id === result.priceGrowthScenarioId);
    if (!definition) throw new ReportDataError(`Unbekanntes Preisszenario ${result.priceGrowthScenarioId}.`);
    return {
      id: definition.id,
      annualGrowthPct: round(result.annualPriceGrowth * 100, 2),
      isDefault: result.isDefaultScenario,
      years: result.capacities[0].annual.map((a) => {
        const soh = sohByYear.get(a.operatingYear);
        if (soh === undefined) throw new ReportDataError(`Betriebsjahr ${a.operatingYear} fehlt im Ledger.`);
        return {
          operatingYear: a.operatingYear,
          usableCapacityPct: round(soh * 100, 1),
          // End of year t on the same locked curve; display only, not simulated.
          usableCapacityEndOfYearPct: round(linearUsableCapacityFraction(a.operatingYear) * 100, 1),
          importPriceCtPerKwh: round(a.importPriceEurPerKwh * 100, 2),
          feedInCtPerKwh: round(a.feedInTariffEurPerKwh * 100, 2),
        };
      }),
      capacities: result.capacities.map((capacity) => {
        const horizon = (to: number) => {
          const t = benefitHorizonTotals(capacity, to);
          return {
            benefitEur: round(t.benefitEur, 2),
            avoidedImportCostEur: round(t.avoidedImportCostEur, 2),
            lostFeedInRevenueEur: round(t.lostFeedInRevenueEur, 2),
            avoidedImportKwh: round(t.avoidedImportKwh, 1),
            lostExportKwh: round(t.lostExportKwh, 1),
          };
        };
        return {
          nominalCapacityKwh: capacity.nominalCapacityKwh,
          after10Years: horizon(10),
          after15Years: horizon(15),
          annual: capacity.annual.map(
            (a): AnnualTuple => [
              round(a.avoidedImportKwh, 1),
              round(a.avoidedImportCostEur, 2),
              round(a.lostExportKwh, 1),
              round(a.lostFeedInRevenueEur, 2),
              round(a.benefitEur, 2),
              round(a.cumulativeBenefitEur, 2),
            ],
          ),
        };
      }),
    };
  });

  const axis = scenarios[0]?.capacities.map((c) => c.nominalCapacityKwh) ?? [];
  const presentation = source.provenanceValid ? source.presentation : null;
  const summary = sourceSummaryOf({
    input: job.source_input,
    summaryAddress: source.summaryAddress,
    presentation,
    capacityAxis: axis,
  });
  if ((summary.ev?.strategy === "pv-surplus-ev-first") !== job.source_ev_first) {
    throw new ReportDataError("Quelle: Ladestrategie widerspricht dem Auftrag.");
  }
  if (!Object.is(summary.backupReserveKwh, ledger.backupReserveKwh)) {
    throw new ReportDataError("Quelle: Notstromreserve widerspricht dem Ledger.");
  }

  return assertReport({
    kind: JOB_REPORT_KIND,
    sample: false,
    generatedAt: germanDate(at),
    generator: `speicherwert-job:${job.job_id}`,
    source: {
      ...summary,
      technicalBoundaryKwh: sizeOnAxis(presentation, "recommendedTechnicalSize", axis),
      weatherYears: {
        first: Math.min(...ledger.weatherYears),
        last: Math.max(...ledger.weatherYears),
        count: ledger.weatherYears.length,
      },
      loadProfile,
      batteryModelVersion: ledger.batteryModelVersion,
      reserveMaintenance: modelVersionHasReserveMaintenance(ledger.batteryModelVersion),
      capacityCurveId: ledger.capacityCurveId,
    },
    inputs: {
      importPriceCtPerKwh: prices.importCtPerKwh,
      feedInCtPerKwh: prices.feedInCtPerKwh,
      commissioningYear: null,
    },
    annualColumns: [...ANNUAL_COLUMNS],
    scenarios,
    reserveCoverage,
  });
}
