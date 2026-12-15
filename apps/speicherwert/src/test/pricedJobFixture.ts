import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
} from "@energy-simulation/core";
import { calculateStorageBenefitScenarios } from "@energy-economics/core";
import type { PricedJob } from "@speicherwert/store";

/** Synthetic priced job (6 capacities × 15 years, linear fade) for report tests. */
const CAPACITIES = [3, 4, 5, 6, 9, 30];
const YEARS = Array.from({ length: 15 }, (_, i) => i + 1);

export function pricedJob(
  overrides: { evFirst?: boolean; input?: Record<string, unknown>; reserveKwh?: number } = {},
): PricedJob {
  const reserve = overrides.reserveKwh ?? 1;
  const ledger = {
    capacityCurveId: USABLE_CAPACITY_LINEAR_100_80_70_V1.id,
    capacitySampling: "mid-year",
    batteryModelVersion: "1.2.0",
    backupReserveKwh: reserve,
    nominalCapacitiesKwh: CAPACITIES,
    operatingYears: YEARS,
    weatherYears: Array.from({ length: 15 }, (_, i) => 2006 + i),
    baseline: { weatherYears: [], mean: { gridImportKwh: 0, gridExportKwh: 0 } },
    results: YEARS.flatMap((t) =>
      CAPACITIES.map((c) => ({
        nominalCapacityKwh: c,
        operatingYear: t,
        stateOfHealth: USABLE_CAPACITY_LINEAR_100_80_70_V1.stateOfHealth(t),
        effectiveCapacityKwh: c * USABLE_CAPACITY_LINEAR_100_80_70_V1.stateOfHealth(t),
        // Kernel rule (maxSoc 1): reserve / C_eff ≥ 1.
        reserveCoversCapacity: reserve / (c * USABLE_CAPACITY_LINEAR_100_80_70_V1.stateOfHealth(t)) >= 1,
        mean: { avoidedImportKwh: 180 * Math.sqrt(c) * (1 - 0.02 * t), lostExportKwh: 170 * Math.sqrt(c) * (1 - 0.02 * t) },
      })),
    ),
  } as unknown as PricedJob["ledger"];
  const scenarios = calculateStorageBenefitScenarios(ledger, {
    importTariff: { grossVariablePriceEurPerKwh: 0.35 },
    feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.08 }] },
  });
  return {
    pricingId: "p",
    status: "stored",
    document: { ledgerSha256: "sha", scenarios } as unknown as PricedJob["document"],
    ledger,
    job: {
      job_id: "33333333-3333-4333-8333-333333333333",
      status: "complete",
      ledger_sha256: "sha",
      source_ev_first: overrides.evFirst ?? false,
      source_household_load_pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
      source_input: overrides.input ?? {
        pvSystemKwP: 12,
        tiltDeg: 35,
        azimuthDeg: 180,
        pvSurfaces: [{}, {}, {}],
        annualConsumptionKWh: 5000,
        heatPumpEnabled: true,
        heatPumpTechnology: "luftwasser",
        heatPumpConsumptionKWh: 4000,
        ev: { enabled: true, annualKm: 15000, chargingStrategy: "pv-surplus", phaseMode: "automatic" },
        backupReserveKwh: reserve,
      },
    } as unknown as PricedJob["job"],
  };
}

export const PRICES = { importCtPerKwh: 35, feedInCtPerKwh: 8 };
export const VALID = { summaryAddress: "Marienplatz 8, 80331 München", presentation: { recommendedPlanningSize: 9, recommendedTechnicalSize: 6 }, provenanceValid: true };

