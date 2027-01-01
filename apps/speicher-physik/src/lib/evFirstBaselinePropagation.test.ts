/**
 * B2/v3 propagation check: the EV-first PV-surplus 0 kWh baseline (EV planned
 * without battery standby reservation, grid-only EV top-up counted entirely
 * as grid import) must reach every
 * SpeicherGrenze consumer: the stored payload, the report metrics, the PDF
 * model and the household robustness kernels.
 *
 * The kernel is wrapped, not replaced: every call runs the production
 * `runPhysicalKernel`, and the wrapper only records params and result.
 */
import { describe, expect, it, vi } from "vitest";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import type {
  PhysicalKernelResult,
  RunPhysicalKernelParams,
} from "../../../../packages/pv-core";
import {
  STEPS_PER_NON_LEAP_YEAR_15,
  calculateEigenverbrauch,
} from "../../../../packages/pv-core";
import type {
  HouseholdCalculationInput,
  HouseholdCalculationPayload,
} from "@/app/(speicher)/calculate/runHouseholdCalculation";
import { buildSpeicherPdfModel } from "@/pdf/buildDisplayModel";
import { formatQuantityWithUnit } from "@/lib/formatQuantityDe";
import type { CalculationHistoryRow } from "@/lib/historicalSpeicherReport";
import { mapCompletedCalculation } from "@/lib/persistCompletedCalculation";
import { commuterEvInput } from "@/test/evFixtures";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { deriveSpeicherBusinessMetrics } from "./deriveSpeicherBusinessMetrics";
import { energyKpisAtSize } from "./robustnessSimHelpers";
import { WPUQ_COHORT_SIZE } from "./wpuqCohort";

type KernelCall = {
  params: RunPhysicalKernelParams;
  result: PhysicalKernelResult;
};

const calls = vi.hoisted(() => [] as KernelCall[]);

vi.mock("../../../../packages/pv-core", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../packages/pv-core")>();
  return {
    ...actual,
    runPhysicalKernel: (params: RunPhysicalKernelParams) => {
      const result = actual.runPhysicalKernel(params);
      calls.push({ params, result });
      return result;
    },
  };
});

const YEAR = 2019;

/** 0.15 kWh per step (0.6 kW) from 08:00 to 16:00, zero otherwise. */
function syntheticPv15(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < STEPS_PER_NON_LEAP_YEAR_15; i++) {
    const hourOfDay = Math.floor(i / 4) % 24;
    out[i] = hourOfDay >= 8 && hourOfDay < 16 ? 0.15 : 0;
  }
  return out;
}

/**
 * EV-first PV-surplus (no `phaseMode`), at home during the day with
 * departure 16:00 and 3.7 kW (B1 setup S8). Pre-departure grid top-up then
 * lands in daylight slots, so the legacy baseline differs from the
 * corrected one.
 *
 * With the flat 0.6 kW PV block (08:00–16:00, every day) all grid top-up
 * falls in PV hours and most affected steps hit the 3.75 Wh per-step cap,
 * so δ ≈ 9.97 kWh here versus ≤ 0.86 kWh/a on real PVGIS series in B1.
 * Only δ > 0 is asserted. Breakdown:
 * research/ev-first-baseline-discrepancy/REPORT.md (Addendum B2/B3).
 */
function evFirstInput() {
  const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
  return commuterEvInput({
    chargingStrategy: "pv-surplus",
    homeWindow: { WD: window, SA: window, SU: window },
    workplace: { enabled: false },
    maxHomeChargePowerKw: 3.7,
    reserveKwh: 10,
  });
}

function baselines(call: KernelCall, year: number) {
  const load = call.params.getLoadForYear(year);
  const pv = call.params.getPvForYear(year);
  const plan = call.params.getEvFirstWithoutStorageForYear?.(year);
  if (!plan) throw new Error("expected an EV-first plan without storage");
  let corrected = 0;
  let gridSum = 0;
  let loadSum = 0;
  for (let i = 0; i < plan.loadKwh.length; i++) {
    corrected += Math.min(pv[i], plan.loadKwh[i] - plan.evGridOnlyKwh[i]);
    gridSum += plan.evGridOnlyKwh[i];
    loadSum += plan.loadKwh[i];
  }
  // Former rules, both on the EV plan of the battery runs.
  const grid = call.params.getEvGridOnlyForYear?.(year);
  if (!grid) throw new Error("expected an EV-first grid-only series");
  let v2 = 0;
  for (let i = 0; i < load.length; i++) v2 += Math.min(pv[i], load[i] - grid[i]);
  return {
    corrected,
    v2,
    legacy: calculateEigenverbrauch(load, pv),
    gridSum,
    loadSum,
  };
}

function findLabelValue(node: unknown, label: string): string[] {
  const found: string[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      if (record.label === label && typeof record.value === "string") {
        found.push(record.value);
      }
      Object.values(record).forEach(visit);
    }
  };
  visit(node);
  return found;
}

describe("EV-first PV-surplus corrected baseline propagation (B2)", () => {
  it(
    "reaches payload, report metrics, PDF model and robustness kernels",
    async () => {
      calls.length = 0;
      const pv = syntheticPv15();
      const ev = evFirstInput();
      const output = await calculateSpeicherResult({
        annualConsumptionKWh: 4000,
        pvSystemKwP: 10,
        latitude: 48.14,
        longitude: 11.58,
        tiltDeg: 35,
        azimuthDeg: 180,
        batterySizes: [5, 10],
        ev,
        getPvForYear: () => pv,
        years: [YEAR],
        householdRobustness: "included",
      });

      // Every kernel call with an EV-first grid-only series uses the
      // corrected baseline: main run, day profiles, all robustness houses.
      const evFirstCalls = calls.filter(
        (call) => call.params.getEvGridOnlyForYear !== undefined,
      );
      expect(evFirstCalls.length).toBe(calls.length);
      expect(evFirstCalls.length).toBeGreaterThanOrEqual(1 + WPUQ_COHORT_SIZE);
      for (const call of evFirstCalls) {
        const year = call.result.years[0];
        expect(year.year).toBe(YEAR);
        const b = baselines(call, YEAR);
        expect(year.selfConsumptionWithoutStorageKwh).toBe(b.corrected);
        expect(call.result.averageSelfConsumptionWithoutStorageKwh).toBe(
          b.corrected,
        );
        // Baseline import = load0 − SC0 contains all grid-only EV energy.
        expect(year.loadWithoutStorageKwh).toBe(b.loadSum);
        expect(b.loadSum - b.corrected).toBeGreaterThanOrEqual(
          b.gridSum - 1e-9,
        );
      }

      // The main run (first call) shows a nonzero legacy discrepancy.
      const main = calls[0];
      const mainBaselines = baselines(main, YEAR);
      expect(mainBaselines.gridSum).toBeGreaterThan(0);
      expect(mainBaselines.legacy).toBeGreaterThan(mainBaselines.v2);
      // v3: the car takes the PV that the battery runs reserve for standby.
      expect(mainBaselines.corrected).toBeGreaterThan(mainBaselines.v2);
      const corrected = main.result.averageSelfConsumptionWithoutStorageKwh;
      expect(corrected).toBe(mainBaselines.corrected);

      // Payload handed to the report, persistence and PDF.
      expect(output.speicherGrenz.averageSelfConsumptionWithoutStorageKwh).toBe(
        corrected,
      );
      expect(output.verifiedResult.energy.year.selfConsumptionWithoutStorage).toBe(
        corrected,
      );

      // Report metrics (SpeicherReportView and PDF use the same derivation).
      const metrics = deriveSpeicherBusinessMetrics({
        verifiedResult: output.verifiedResult,
        speicherGrenz: output.speicherGrenz,
        annualConsumptionKwh: 4000,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        evEnabled: true,
        evAverageHomeChargedKwh: output.ev?.averageHomeChargedKwh,
        backupReserveKwh: 0,
        totalKwPConfigured: 10,
      });
      expect(metrics.chart.data[0].size).toBe(0);
      expect(metrics.chart.data[0].eigenverbrauch).toBe(corrected);
      expect(metrics.eigenverbrauchOhneSpeicher).toBe(corrected);
      // Autarky without storage pairs SC0 with the load of the same plan.
      expect(output.speicherGrenz.averageLoadWithoutStorageKwhAnnual).toBe(
        mainBaselines.loadSum,
      );
      expect(metrics.autarkieOhneUnroundedPct).toBeCloseTo(
        (corrected / mainBaselines.loadSum) * 100,
        9,
      );

      // Robustness at 0 kWh (used when a house's technical size is 0):
      // import = load − corrected baseline, export = pv − corrected baseline.
      const robustnessCall = calls[calls.length - 1];
      const robustnessKpis = energyKpisAtSize(robustnessCall.result, 0);
      const robustnessBaseline = baselines(robustnessCall, YEAR).corrected;
      expect(robustnessKpis?.eigenverbrauchKwh).toBe(robustnessBaseline);
      expect(robustnessKpis?.netzbezugKwh).toBe(
        baselines(robustnessCall, YEAR).loadSum - robustnessBaseline,
      );
      expect(robustnessKpis?.einspeisungKwh).toBe(
        robustnessCall.result.averagePvYieldKwhAnnual - robustnessBaseline,
      );
      expect(output.robustness?.houses.length).toBe(WPUQ_COHORT_SIZE);

      // Stored snapshot → PDF model.
      const input: HouseholdCalculationInput = {
        annualConsumptionKWh: 4000,
        pvSystemKwP: 10,
        street: "Musterstraße",
        houseNumber: "1",
        postalCode: "80331",
        city: "München",
        tiltDeg: 35,
        azimuthDeg: 180,
        pvSurfaces: [{ systemSizeKwP: 10, tiltDeg: 35, azimuthDeg: 180 }],
        heatPumpEnabled: false,
        ev,
        backupReserveKwh: 0,
      };
      const payload: HouseholdCalculationPayload = {
        verifiedResult: output.verifiedResult,
        speicherGrenz: output.speicherGrenz,
        robustness: output.robustness,
        wasserWasserRobustness: output.wasserWasserRobustness,
        displayAddress: "Musterstraße 1, 80331 München",
        heatPump: output.heatPump,
        ev: output.ev,
        dayProfiles: output.dayProfiles,
        householdLoadPipeline: output.householdLoadPipeline,
      };
      const mapped = mapCompletedCalculation({
        userId: "11111111-1111-4111-8111-111111111111",
        input,
        payload,
      });
      const row: CalculationHistoryRow = {
        id: "22222222-2222-4222-8222-222222222222",
        product_key: mapped.product_key,
        input: mapped.input,
        result_snapshot: mapped.result_snapshot,
        input_schema_version: mapped.input_schema_version,
        result_schema_version: mapped.result_schema_version,
        battery_model_version: mapped.battery_model_version,
        created_at: "2026-12-13T10:00:00.000Z",
      };
      const pdf = buildSpeicherPdfModel(row);
      const expectedLabel = formatQuantityWithUnit(corrected, "kWh", 0);
      const legacyLabel = formatQuantityWithUnit(mainBaselines.legacy, "kWh", 0);
      const shown = findLabelValue(pdf, "Direktverbrauch ohne Speicher");
      expect(shown.length).toBeGreaterThan(0);
      for (const value of shown) expect(value).toBe(expectedLabel);
      // Only informative: the rounded label may coincide with the legacy one.
      if (Math.round(corrected) !== Math.round(mainBaselines.legacy)) {
        expect(shown).not.toContain(legacyLabel);
      }
    },
    180_000,
  );
});
