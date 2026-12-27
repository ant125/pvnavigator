/**
 * C1 presentation and stored-report compatibility: result page, PDF display
 * model and frozen snapshots read the same sizing; stored reports before C1
 * keep their frozen sizes and their own reserve wording.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/components/SpeicherChart", () => ({
  default: () => <div>speicher-chart</div>,
}));

import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import type { HouseholdCalculationPayload } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import { SpeicherReportView } from "@/app/(speicher)/components/SpeicherReportView";
import type { SpeicherGrenzPayload } from "@/lib/calculateSpeicherResult";
import { deriveSpeicherBusinessMetrics } from "@/lib/deriveSpeicherBusinessMetrics";
import {
  resolveHistoricalSpeicherReport,
  type CalculationHistoryRow,
} from "@/lib/historicalSpeicherReport";
import { HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED } from "@/lib/householdLoadPipeline";
import { mapCompletedCalculation } from "@/lib/persistCompletedCalculation";
import { buildSpeicherPdfModel, PdfSourceError } from "@/pdf/buildDisplayModel";
import {
  dcEnergyUnavailableSentence,
  dcLargestInvestigatedSentence,
  dcPlanningFormula,
} from "@/lib/speicherSizingCopy";
import {
  SIMULATED_BATTERY_MAX_KWH,
  SIMULATED_BATTERY_MIN_KWH,
} from "@/lib/speicherRecommendation";
import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "../../../../packages/pv-core";
import {
  SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V1,
  SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V2,
} from "@/lib/persistCompletedCalculation";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CALC_ID = "22222222-2222-4222-8222-222222222222";
const NBSP = " ";
const SIZES = [5, 6, 7, 8, 9, 10, 11, 12];
const RESERVE = 2;

function bySize(f: (size: number) => number): Record<number, number> {
  return Object.fromEntries(SIZES.map((size) => [size, f(size)]));
}

/** Main sweep: battery with a 2 kWh reserve. */
const mainSweep: SpeicherGrenzPayload = {
  batterySizes: SIZES,
  average: bySize((s) => 1800 + 90 * s),
  averageBatteryChargedKwh: bySize((s) => 120 * s),
  averageBatteryDischargedKwh: bySize((s) => (s < 7 ? 230 : 200) * s),
  averageDirectPvToHouseholdKwh: bySize(() => 1700),
  averageDirectPvToAuxiliaryKwh: bySize(() => 0),
  averageBatteryToHouseholdKwh: bySize((s) => 90 * s),
  averageBatteryToAuxiliaryKwh: bySize(() => 0),
  averageGridToHouseholdKwh: bySize((s) => 2300 - 90 * s),
  averageGridToAuxiliaryKwh: bySize(() => 0),
  averageGridExportKwh: bySize((s) => 7700 - 85 * s),
  averageAuxiliaryConsumptionKwh: bySize(() => 0),
  averageChargeLossKwh: bySize(() => 20),
  averageDischargeLossKwh: bySize(() => 20),
  averageChargeLossPvToBatteryKwh: bySize(() => 10),
  averageChargeLossChemicalKwh: bySize(() => 10),
  averageDischargeLossChemicalKwh: bySize(() => 10),
  averageDischargeLossBatteryToAcKwh: bySize(() => 10),
  averageSocStartKwh: bySize(() => RESERVE),
  averageSocEndKwh: bySize(() => RESERVE),
  averageSocEndPct: bySize((s) => (RESERVE / s) * 100),
  averageEnergyBalanceErrorKwh: bySize(() => 0),
  averageSelfDischargeLossKwh: bySize(() => 0.5),
  averageSelfConsumptionWithoutStorageKwh: 1800,
  averagePvYieldKwhAnnual: 9500,
  averageLoadKwhAnnual: 4000,
  batteryModelVersion: "1.2.0",
};

/** Reserve-free sizing sweep: 5 and 6 kWh reach 250 DC full cycles, 7 kWh not. */
const technicalSizingSweep = {
  backupReserveKwh: 0 as const,
  batterySizes: SIZES,
  averageBatteryDischargedKwh: bySize((s) => (s <= 6 ? 255 * s : 240 * s)),
  averageDischargeLossBatteryToAcKwh: bySize(() => 0),
};

const verifiedResult = {
  energy: { year: { selfConsumptionWithoutStorage: 1800, pvYieldKwhAnnual: 9500 } },
  batteryModelVersion: "1.2.0",
  backupReserveKwh: RESERVE,
} as const;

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
  backupReserveKwh: RESERVE,
};

const payload: HouseholdCalculationPayload = {
  displayAddress: "Musterstraße 1, 80331 München",
  verifiedResult,
  speicherGrenz: { ...mainSweep, technicalSizingSweep },
  robustness: null,
  wasserWasserRobustness: null,
  heatPump: null,
  ev: null,
  householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
} as unknown as HouseholdCalculationPayload;

function c1Row(): CalculationHistoryRow {
  const mapped = mapCompletedCalculation({ userId: USER_ID, input, payload });
  return {
    id: CALC_ID,
    product_key: mapped.product_key,
    input: mapped.input,
    result_snapshot: mapped.result_snapshot,
    input_schema_version: mapped.input_schema_version,
    result_schema_version: mapped.result_schema_version,
    battery_model_version: mapped.battery_model_version,
    created_at: "2026-12-27T10:00:00.000Z",
  };
}

/** A v3 report stored before C1: reserve inside the sweep, frozen 5 → 7 kWh. */
function preC1Row(sizingRule: unknown = "dc-full-cycles-v1"): CalculationHistoryRow {
  const row = c1Row();
  const snapshot = row.result_snapshot as Record<string, unknown>;
  return {
    ...row,
    created_at: "2026-12-20T10:00:00.000Z",
    result_snapshot: {
      ...snapshot,
      speicherGrenz: mainSweep,
      presentation: {
        recommendedTechnicalSize: 5,
        recommendedPlanningSize: 7,
        energyKpiCapacityKwh: 7,
        sizingRule,
        planningRemainingFraction: 0.8,
      },
    },
  };
}

describe("C1 frozen presentation", () => {
  it("freezes C_tech without reserve and ⌈(C_tech + R) / 0,8⌉ under the C1 rule id", () => {
    const presentation = (c1Row().result_snapshot as Record<string, unknown>)
      .presentation;
    expect(presentation).toEqual({
      recommendedTechnicalSize: 6,
      recommendedPlanningSize: 10,
      energyKpiCapacityKwh: 10,
      sizingRule: "dc-full-cycles-reserve-additive-v1",
      planningRemainingFraction: 0.8,
    });
  });

  it("reopens a C1 report with its frozen sizes and the reserve-free sizing sweep", () => {
    const outcome = resolveHistoricalSpeicherReport({ requestedId: CALC_ID, row: c1Row() });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    expect(outcome.report.presentationOverride?.sizingRule).toBe(
      "dc-full-cycles-reserve-additive-v1",
    );
    expect(outcome.report.speicherGrenz.technicalSizingSweep).toEqual(technicalSizingSweep);
    const metrics = deriveSpeicherBusinessMetrics({
      verifiedResult: outcome.report.verifiedResult,
      speicherGrenz: outcome.report.speicherGrenz,
      annualConsumptionKwh: 4000,
      heatPumpEnabled: false,
      heatPumpConsumptionKwh: undefined,
      backupReserveKwh: outcome.report.input.backupReserveKwh,
      totalKwPConfigured: 10,
      presentationOverride: outcome.report.presentationOverride,
      sizingMethodology: outcome.report.sizingMethodology,
    });
    expect(metrics.reserveTreatment).toBe("reserve-additive");
    expect(metrics.recommendedTechnicalSize).toBe(6);
    expect(metrics.recommendedPlanningSize).toBe(10);
    expect(metrics.requiredRemainingCapacityKwh).toBe(8);
    expect(metrics.eigenverbrauchMitSpeicher).toBe(mainSweep.average[10]);
  });

  it("keeps a pre-C1 report on its frozen sizes and reserve semantics", () => {
    const outcome = resolveHistoricalSpeicherReport({ requestedId: CALC_ID, row: preC1Row() });
    expect(outcome.status).toBe("ok");
    if (outcome.status !== "ok") return;
    const metrics = deriveSpeicherBusinessMetrics({
      verifiedResult: outcome.report.verifiedResult,
      speicherGrenz: outcome.report.speicherGrenz,
      annualConsumptionKwh: 4000,
      heatPumpEnabled: false,
      heatPumpConsumptionKwh: undefined,
      backupReserveKwh: outcome.report.input.backupReserveKwh,
      totalKwPConfigured: 10,
      presentationOverride: outcome.report.presentationOverride,
      sizingMethodology: outcome.report.sizingMethodology,
    });
    // Not reinterpreted as C1 (which would give ⌈(5 + 2) / 0,8⌉ = 9).
    expect(metrics.reserveTreatment).toBe("reserve-in-sweep");
    expect(metrics.recommendedTechnicalSize).toBe(5);
    expect(metrics.recommendedPlanningSize).toBe(7);
    expect(metrics.requiredRemainingCapacityKwh).toBeNull();
    expect(metrics.eigenverbrauchMitSpeicher).toBe(mainSweep.average[7]);
  });

  it("does not open a v3 report with an unknown sizing rule", () => {
    const outcome = resolveHistoricalSpeicherReport({
      requestedId: CALC_ID,
      row: preC1Row("dc-full-cycles-v9"),
    });
    expect(outcome.status).toBe("incompatible");
  });
});

const viewProps = {
  verifiedResult,
  robustness: null,
  wasserWasserRobustness: null,
  ev: null,
  heatPumpCitation: null,
  displayAddress: "Musterstraße 1, 80331 München",
  surfaces: [{ systemSizeKwP: 10, tiltDeg: 35, azimuthDeg: 180 }],
  input: {
    annualConsumptionKwh: 4000,
    heatPumpEnabled: false,
    heatPumpConsumptionKwh: undefined,
    backupReserveKwh: RESERVE,
  },
  totalKwPConfigured: 10,
};

describe("C1 result page", () => {
  const html = renderToStaticMarkup(
    <SpeicherReportView
      mode="live"
      variant="workspace"
      {...viewProps}
      speicherGrenz={{ ...mainSweep, technicalSizingSweep }}
    />,
  );

  it("separates technical limit, additional reserve and initial capacity", () => {
    expect(html).toContain("Technische Speichergrenze");
    expect(html).toContain(`Zusätzliche Notstromreserve: 2${NBSP}kWh`);
    expect(html).toContain("Empfohlene Anfangskapazität");
    expect(html).toContain("ohne Notstromreserve bestimmt");
    expect(html).toContain(`einschließlich 2${NBSP}kWh Notstromreserve`);
    expect(html).toContain(
      `Empfohlene Anfangskapazität = (6${NBSP}kWh + 2${NBSP}kWh) / 0,80 = 10${NBSP}kWh`,
    );
    expect(html).toContain(
      `also 8${NBSP}kWh nutzbare Kapazität: 2${NBSP}kWh Notstromreserve und 6${NBSP}kWh für den täglichen Betrieb`,
    );
  });

  it("states the approved reserve explanation and no general 'slight' reduction", () => {
    expect(html).toContain(
      "Die Notstromreserve ist ein zusätzlicher Kapazitätsbedarf, der nicht zur täglichen Eigenverbrauchsoptimierung vorgesehen ist.",
    );
    expect(html).toContain(
      "Eine Notstrom- oder Ersatzstromfunktion wird in dieser Simulation nicht geprüft.",
    );
    expect(html).not.toMatch(/\bleicht\b/);
    expect(html).not.toContain("frühere Regel");
  });

  it("keeps the wording of a pre-C1 report", () => {
    const old = renderToStaticMarkup(
      <SpeicherReportView
        mode="historical"
        variant="page"
        {...viewProps}
        speicherGrenz={mainSweep}
        presentationOverride={{
          recommendedTechnicalSize: 5,
          recommendedPlanningSize: 7,
          energyKpiCapacityKwh: 7,
          sizingRule: "dc-full-cycles-v1",
          planningRemainingFraction: 0.8,
        }}
        sizingMethodology="dc-full-cycles"
      />,
    );
    expect(old).toContain("frühere Regel");
    expect(old).not.toContain("Zusätzliche Notstromreserve");
    expect(old).not.toContain("ohne Notstromreserve bestimmt");
    expect(old).toContain(`Empfohlene Anfangskapazität = 5${NBSP}kWh / 0,80 = 6,25${NBSP}kWh`);
    expect(old).not.toMatch(/\bleicht\b/);
  });
});

describe("C1 PDF display model", () => {
  it("matches the result page", () => {
    const model = buildSpeicherPdfModel(c1Row());
    expect(model.technical.value).toBe("6");
    expect(model.planning.value).toBe("10");
    expect(model.reserve).toEqual({
      title: "Zusätzliche Notstromreserve",
      value: `2${NBSP}kWh`,
      caption: expect.stringContaining("nicht für die tägliche Eigenverbrauchsoptimierung"),
    });
    // The PDF prints the label on its own line; the fonts have no ⌈ ⌉.
    expect(model.chart.formulaExpression).toBe(
      `(6${NBSP}kWh + 2${NBSP}kWh) / 0,80 = 10${NBSP}kWh`,
    );
    expect(model.chart.formulaRounding).toBe(
      `Auf volle kWh aufgerundet: 10${NBSP}kWh. Kein weiterer Sicherheitsaufschlag.`,
    );
    expect(model.chart.formulaExpression).not.toMatch(/[⌈⌉]/);
    expect(model.chart.ageing).toContain("unabhängig von der gewählten Notstromreserve");
    expect(model.chart.ageing).toContain(`6${NBSP}kWh für den täglichen Betrieb`);
    expect(model.chart.caveat).toContain("Ersatzstromfunktion wird in dieser Simulation nicht geprüft");
    expect(JSON.stringify(model)).not.toMatch(/\bleicht\b/);
  });

  it("keeps a pre-C1 report on its frozen sizes without the C1 reserve block", () => {
    const model = buildSpeicherPdfModel(preC1Row());
    expect(model.technical.value).toBe("5");
    expect(model.planning.value).toBe("7");
    expect(model.reserve).toBeNull();
    expect(model.chart.formulaExpression).toBe(`5${NBSP}kWh / 0,80 = 6,25${NBSP}kWh`);
    expect(model.chart.formulaRounding).toContain(`aufgerundet: 7${NBSP}kWh`);
    expect(model.chart.caveat).toContain("frühere Regel");
  });
});

/**
 * Stored reports are historical snapshots. Every writer of schema v3 stored a
 * sizing rule (since b14b84d, 2026-11-25) and every reader required one, so a
 * v3 snapshot without it is not a legitimate report and stays refused, as
 * before C1. Snapshots that legitimately have no rule id are v1/v2: they keep
 * the 50 kWh plateau rule and the 75 % assumption and are not re-sized.
 */
describe("historical reports without a C1 sizing rule", () => {
  function snapshotOf(row: CalculationHistoryRow): Record<string, unknown> {
    return row.result_snapshot as Record<string, unknown>;
  }
  function legacyRow(version: string, presentation?: unknown): CalculationHistoryRow {
    const row = c1Row();
    const { presentation: _p, ...rest } = snapshotOf(row);
    void _p;
    return {
      ...row,
      created_at: "2026-10-01T10:00:00.000Z",
      result_schema_version: version,
      result_snapshot: {
        ...rest,
        speicherGrenz: mainSweep,
        ...(presentation === undefined ? {} : { presentation }),
      },
    };
  }
  function metricsOf(row: CalculationHistoryRow) {
    const outcome = resolveHistoricalSpeicherReport({ requestedId: CALC_ID, row });
    if (outcome.status !== "ok") throw new Error(`not ok: ${outcome.status}`);
    return {
      report: outcome.report,
      metrics: deriveSpeicherBusinessMetrics({
        verifiedResult: outcome.report.verifiedResult,
        speicherGrenz: outcome.report.speicherGrenz,
        annualConsumptionKwh: 4000,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        backupReserveKwh: outcome.report.input.backupReserveKwh,
        totalKwPConfigured: 10,
        presentationOverride: outcome.report.presentationOverride,
        sizingMethodology: outcome.report.sizingMethodology,
      }),
    };
  }

  it("refuses a v3 snapshot whose presentation has no sizing rule (unchanged from before C1)", () => {
    const row = preC1Row(undefined);
    delete (snapshotOf(row).presentation as Record<string, unknown>).sizingRule;
    expect(resolveHistoricalSpeicherReport({ requestedId: CALC_ID, row }).status).toBe(
      "incompatible",
    );
    expect(() => buildSpeicherPdfModel(row)).toThrow(PdfSourceError);
  });

  it("keeps a v2 report with reserve on its frozen plateau sizes and 75 %", () => {
    const { report, metrics } = metricsOf(
      legacyRow(SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V2, {
        recommendedTechnicalSize: 5,
        recommendedPlanningSize: 12,
      }),
    );
    expect(report.sizingMethodology).toBe("legacy-plateau");
    expect(report.presentationOverride).toEqual({
      recommendedTechnicalSize: 5,
      recommendedPlanningSize: 12,
    });
    expect(metrics.reserveTreatment).toBe("reserve-in-sweep");
    expect(metrics.recommendedTechnicalSize).toBe(5);
    expect(metrics.recommendedPlanningSize).toBe(12);
    expect(metrics.planningRemainingFraction).toBe(0.75);
    expect(metrics.requiredRemainingCapacityKwh).toBeNull();
    expect(metrics.remainingOperatingKwh).toBeNull();
    expect(metrics.sizingStatus).toBe("legacy");
  });

  it("derives a v1 report (no presentation) with the plateau rule, never with C1", () => {
    const { report, metrics } = metricsOf(legacyRow(SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V1));
    expect(report.presentationOverride).toBeNull();
    expect(report.sizingMethodology).toBe("legacy-plateau");
    expect(metrics.reserveTreatment).toBe("reserve-in-sweep");
    expect(metrics.planningRemainingFraction).toBe(0.75);
    expect(metrics.requiredRemainingCapacityKwh).toBeNull();
    // The plateau rule on the stored sweep with reserve (not the reserve-free
    // sizing sweep, which v1 never had): no "incomplete" substitute.
    expect(metrics.sizingStatus).not.toBe("incomplete");
  });

  it("renders a v2 report with reserve without the C1 reserve block, in page and PDF", () => {
    const row = legacyRow(SPEICHER_GRENZE_RESULT_SCHEMA_VERSION_V2, {
      recommendedTechnicalSize: 5,
      recommendedPlanningSize: 12,
    });
    const { report } = metricsOf(row);
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="historical"
        variant="page"
        {...viewProps}
        speicherGrenz={report.speicherGrenz}
        presentationOverride={report.presentationOverride}
        sizingMethodology={report.sizingMethodology}
      />,
    );
    expect(html).not.toContain("Zusätzliche Notstromreserve");
    expect(html).not.toContain("Planungsmethodik von SPEICHERGRENZE");
    expect(html).not.toContain("ohne Notstromreserve bestimmt");
    expect(html).not.toMatch(/\bleicht\b/);
    const model = buildSpeicherPdfModel(row);
    expect(model.technical.value).toBe("5");
    expect(model.planning.value).toBe("12");
    expect(model.reserve).toBeNull();
    expect(JSON.stringify(model)).not.toContain("Planungsmethodik von SPEICHERGRENZE");
  });

  it("refuses a stored negative reserve explicitly instead of failing while deriving", () => {
    const row = preC1Row();
    (row.input as Record<string, unknown>).backupReserveKwh = -1;
    expect(resolveHistoricalSpeicherReport({ requestedId: CALC_ID, row }).status).toBe(
      "incompatible",
    );
  });
});

describe("two-stage formula, sweep boundary and out-of-range wording", () => {
  it("shows the exact quotient and the rounding as two stages, with the actual values", () => {
    expect(dcPlanningFormula(7, 12, 2)).toEqual({
      expression: `(7${NBSP}kWh + 2${NBSP}kWh) / 0,80 = 11,25${NBSP}kWh`,
      rounding: `Auf volle kWh aufgerundet: 12${NBSP}kWh`,
    });
    expect(dcPlanningFormula(10, 15, 1.5)).toEqual({
      expression: `(10${NBSP}kWh + 1,5${NBSP}kWh) / 0,80 = 14,375${NBSP}kWh`,
      rounding: `Auf volle kWh aufgerundet: 15${NBSP}kWh`,
    });
    expect(dcPlanningFormula(8, 10)).toEqual({
      expression: `8${NBSP}kWh / 0,80 = 10${NBSP}kWh`,
      rounding: `Auf volle kWh aufgerundet: 10${NBSP}kWh`,
    });
  });

  it("derives the simulated range from the capacity sweep", () => {
    expect(SIMULATED_BATTERY_MIN_KWH).toBe(Math.min(...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH));
    expect(SIMULATED_BATTERY_MAX_KWH).toBe(Math.max(...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH));
    expect(dcEnergyUnavailableSentence()).toBe(
      "Die empfohlene Anfangskapazität liegt außerhalb des simulierten Kapazitätsbereichs von 3 bis 30 kWh. Für diese Speichergröße stehen daher keine Simulationsergebnisse zur Verfügung.",
    );
  });

  // Every size reaches 250 cycles: C_tech = 12 (largest simulated), C_init = ⌈14 / 0,8⌉ = 18.
  const edgeSweep = {
    ...technicalSizingSweep,
    averageBatteryDischargedKwh: bySize((s) => 255 * s),
  };
  const edgeSpeicherGrenz = { ...mainSweep, technicalSizingSweep: edgeSweep };
  const edgeRow = (): CalculationHistoryRow => {
    const edgePayload = { ...payload, speicherGrenz: edgeSpeicherGrenz } as HouseholdCalculationPayload;
    const mapped = mapCompletedCalculation({ userId: USER_ID, input, payload: edgePayload });
    return {
      id: CALC_ID,
      product_key: mapped.product_key,
      input: mapped.input,
      result_snapshot: mapped.result_snapshot,
      input_schema_version: mapped.input_schema_version,
      result_schema_version: mapped.result_schema_version,
      battery_model_version: mapped.battery_model_version,
      created_at: "2026-12-27T10:00:00.000Z",
    };
  };

  it("web page and PDF carry the same boundary and out-of-range sentences", () => {
    const model = buildSpeicherPdfModel(edgeRow());
    expect(model.technical.value).toBe("12");
    expect(model.planning.value).toBe("18");
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...viewProps}
        speicherGrenz={edgeSpeicherGrenz}
      />,
    ).replace(/&nbsp;| /g, " ");
    const edge = dcLargestInvestigatedSentence(12).replace(/ /g, " ");
    const unavailable = dcEnergyUnavailableSentence();
    expect(html).toContain(edge);
    expect(html).toContain(unavailable);
    expect(model.chart.ageing).toContain(dcLargestInvestigatedSentence(12));
    expect(model.chart.caveat).toContain(unavailable);
    expect(model.chart.planningExceedsSimulatedRange).toBe(true);
    // No size-specific wording that would imply a substitute.
    expect(model.chart.caveat).not.toContain("außerhalb der simulierten Kapazitäten.");
  });

  it("does not print the boundary sentence when the technical limit is inside the sweep", () => {
    const model = buildSpeicherPdfModel(c1Row());
    expect(model.chart.ageing).not.toContain("Darüber wurde nicht simuliert");
  });
});

/**
 * Battery model 1.3.0 grid-import presentation. Household import, total meter
 * import (household + auxiliary + reserve) and the reserve share are separate
 * model flows. The web report shows them as separate rows; the PDF condenses
 * total and reserve share into one row. Historical reports keep their
 * original semantics (no total row).
 */
describe("Battery model 1.3.0 grid import presentation", () => {
  const AUX_GRID = 3;
  const RESERVE_GRID = 0.12;

  function sweep130(overrides: Partial<SpeicherGrenzPayload> = {}): SpeicherGrenzPayload {
    return {
      ...mainSweep,
      technicalSizingSweep,
      batteryModelVersion: "1.3.0",
      averageGridToAuxiliaryKwh: bySize(() => AUX_GRID),
      averageGridToReserveKwh: bySize(() => RESERVE_GRID),
      ...overrides,
    } as SpeicherGrenzPayload;
  }

  function rowFor(reserveKwh: number, grenz: SpeicherGrenzPayload): CalculationHistoryRow {
    const mapped = mapCompletedCalculation({
      userId: USER_ID,
      input: { ...input, backupReserveKwh: reserveKwh },
      payload: {
        ...payload,
        verifiedResult: { ...verifiedResult, batteryModelVersion: "1.3.0", backupReserveKwh: reserveKwh },
        speicherGrenz: { ...grenz, technicalSizingSweep: { ...technicalSizingSweep } },
      } as unknown as HouseholdCalculationPayload,
    });
    return {
      id: CALC_ID,
      product_key: mapped.product_key,
      input: mapped.input,
      result_snapshot: mapped.result_snapshot,
      input_schema_version: mapped.input_schema_version,
      result_schema_version: mapped.result_schema_version,
      battery_model_version: mapped.battery_model_version,
      created_at: "2026-12-28T10:00:00.000Z",
    };
  }

  const pdfRows = (row: CalculationHistoryRow) => {
    const m = buildSpeicherPdfModel(row);
    return [...m.balance.rowsLeft, ...m.balance.rowsRight];
  };
  const web = (grenz: SpeicherGrenzPayload, reserveKwh: number) =>
    renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...viewProps}
        input={{ ...viewProps.input, backupReserveKwh: reserveKwh }}
        verifiedResult={{ ...verifiedResult, batteryModelVersion: "1.3.0", backupReserveKwh: reserveKwh }}
        speicherGrenz={grenz}
      />,
    );

  it("with reserve: web shows household, reserve share and total as separate rows", () => {
    const html = web(sweep130(), RESERVE);
    expect(html).toContain("Netzbezug Haushalt mit Speicher");
    expect(html).toContain("Netzbezug Reservenerhaltung");
    expect(html).toContain("Netzbezug gesamt");
    expect(html).toContain(`0,12${NBSP}kWh/Jahr`);
  });

  it("with reserve: the PDF has one compact total row naming the reserve share", () => {
    const rows = pdfRows(rowFor(RESERVE, sweep130()));
    expect(rows.filter((r) => r.label === "Netzbezug Haushalt mit Speicher")).toHaveLength(1);
    expect(rows.some((r) => r.label === "Netzbezug Reservenerhaltung")).toBe(false);
    const total = rows.filter((r) => r.label === "Netzbezug gesamt");
    expect(total).toHaveLength(1);
    expect(total[0].help).toContain(`Reservenerhaltung (0,12${NBSP}kWh/Jahr)`);
    // Planning size 10 kWh: household 2300 − 900 = 1400; + 3 + 0,12 → 1403 (counted once).
    expect(total[0].value).toMatch(/^1\s403\skWh\/Jahr$/);
    const household = rows.find((r) => r.label === "Netzbezug Haushalt mit Speicher");
    expect(household?.value).toMatch(/^1\s400\skWh\/Jahr$/);
    expect(rows.find((r) => r.label === "PV-Energie zur Batterieladung")?.help).toContain(
      "Reservenerhaltung",
    );
  });

  it("without reserve: a 1.3.0 report still shows the total, no reserve row", () => {
    // Without reserve the main sweep is the sizing sweep: let 5 and 6 kWh reach 250 cycles.
    const grenz = sweep130({
      averageGridToReserveKwh: bySize(() => 0),
      averageBatteryDischargedKwh: technicalSizingSweep.averageBatteryDischargedKwh,
    });
    const html = web(grenz, 0);
    expect(html).toContain("Netzbezug gesamt");
    expect(html).not.toContain("Netzbezug Reservenerhaltung");
    const rows = pdfRows(rowFor(0, grenz));
    const total = rows.find((r) => r.label === "Netzbezug gesamt");
    expect(total).toBeDefined();
    expect(total?.help).not.toContain("Reservenerhaltung");
    expect(rows.some((r) => r.label === "Netzbezug Reservenerhaltung")).toBe(false);
  });

  it("does not invent a total when the stored reserve flow is missing", () => {
    const grenz = sweep130({ averageGridToReserveKwh: undefined });
    const metrics = deriveSpeicherBusinessMetrics({
      input: { ...viewProps.input, totalKwPConfigured: 10, backupReserveKwh: RESERVE } as never,
      verifiedResult: { ...verifiedResult, batteryModelVersion: "1.3.0" } as never,
      speicherGrenz: grenz,
      sizingMethodology: "dc-full-cycles",
      presentationOverride: {
        recommendedTechnicalSize: 6,
        recommendedPlanningSize: 10,
        energyKpiCapacityKwh: 10,
        sizingRule: "dc-full-cycles-reserve-additive-v1",
        planningRemainingFraction: 0.8,
      },
    } as never);
    expect(metrics.meterGridImportKwhYear).toBeNull();
    expect(metrics.reserveGridImportKwhYear).toBeNull();
  });

  it("keeps historical 1.2.0 reports on their original semantics (no total row)", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...viewProps}
        speicherGrenz={{ ...mainSweep, technicalSizingSweep }}
      />,
    );
    expect(html).not.toContain("Netzbezug gesamt");
    expect(html).not.toContain("Netzbezug Reservenerhaltung");
    const rows = pdfRows(c1Row());
    expect(rows.some((r) => r.label === "Netzbezug gesamt")).toBe(false);
    expect(rows.some((r) => r.label === "Netzbezug Reservenerhaltung")).toBe(false);
  });
});
