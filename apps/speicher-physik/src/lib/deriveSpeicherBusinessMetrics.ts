import { modelVersionHasReserveMaintenance } from "../../../../packages/pv-core";
import { requireZeroStorageBaselineLoadKwh } from "./zeroStorageBaseline";
import type { SpeicherGrenzPayload } from "./calculateSpeicherResult";
import {
  buildSpeicherChartData,
  type BuildSpeicherChartDataResult,
} from "./speicherChartData";
import {
  deriveDcFullCycleTechnicalSize,
  deriveRecommendedInitialCapacityKwh,
  deriveRecommendedPlanningSize,
  deriveRecommendedTechnicalSize,
  LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION,
  PLANNING_REMAINING_CAPACITY_FRACTION,
  requireBackupReserveKwh,
  reserveTreatmentOfSizingRule,
  resolveReportedEnergyCapacity,
  SIMULATED_BATTERY_MAX_KWH,
  type DcCycleSizingStatus,
  type DcFullCycleSizing,
  type ReserveSizingTreatment,
  type SizingMethodology,
  type SizingRuleId,
} from "./speicherRecommendation";

/** Matches VerifiedResult from verifiedResultStore — structural, no store import. */
export type SpeicherVerifiedResultInput = {
  energy: {
    year: {
      selfConsumptionWithoutStorage: number;
      pvYieldKwhAnnual: number;
    };
  };
  backupReserveKwh?: number;
  batteryModelVersion?: string;
};

export type DeriveSpeicherBusinessMetricsInput = {
  verifiedResult: SpeicherVerifiedResultInput | null;
  speicherGrenz: SpeicherGrenzPayload | null;
  /** Form fields used for totalConsumption and backup-reserve fallback. */
  annualConsumptionKwh: number | undefined;
  heatPumpEnabled: boolean | undefined;
  heatPumpConsumptionKwh: number | undefined;
  /**
   * When EV is enabled, the fallback annual load must include home charging.
   * Pass the explicit multi-year mean — do not use a single weather year.
   */
  evEnabled?: boolean;
  evAverageHomeChargedKwh?: number;
  backupReserveKwh: number | undefined;
  /** From sumSurfaceKwP(surfaces) — computed in page, passed in. */
  totalKwPConfigured: number;
  /**
   * Frozen headline sizes. When set, technical and planning sizes are not
   * re-derived. `energyKpiCapacityKwh` is the v3 capacity of the stored
   * energy figures. Without it, energies stay on the technical boundary.
   */
  presentationOverride?: {
    recommendedTechnicalSize: number;
    recommendedPlanningSize: number;
    energyKpiCapacityKwh?: number;
    planningRemainingFraction?: number;
    sizingRule?: SizingRuleId;
  } | null;
  /**
   * Live calculations use the DC full-cycle rule.
   * Stored v1 and v2 reports pass the legacy plateau rule.
   */
  sizingMethodology?: SizingMethodology;
};

export type DeriveSpeicherBusinessMetricsOutput = {
  chart: BuildSpeicherChartDataResult;
  recommendedTechnicalSize: number;
  recommendedPlanningSize: number;
  sizingMethodology: SizingMethodology;
  sizingStatus: DcCycleSizingStatus | "legacy";
  /**
   * `reserve-additive` (C1): the technical limit is reserve-free and the
   * reserve is added before the planning division. `reserve-in-sweep`:
   * stored reports before C1 and legacy reports.
   */
  reserveTreatment: ReserveSizingTreatment;
  /**
   * C1 only, with a technical limit: usable capacity required after the
   * planning horizon, technical limit + reserve. Null otherwise.
   */
  requiredRemainingCapacityKwh: number | null;
  /**
   * C1 only: usable capacity above the reserve after the planning horizon,
   * planning remainder × initial capacity − reserve. Null otherwise.
   */
  remainingOperatingKwh: number | null;
  planningRemainingFraction: number;
  /** Usable capacity left after the planning horizon. Null when there is no purchase size. */
  remainingUsableKwh: number | null;
  /** Intended capacity of the headline energies, even when it was not simulated. */
  energyKpiCapacityKwh: number;
  energyKpiAvailable: boolean;
  energyKpiRole: "none" | "initial-usable" | "technical-boundary";
  /**
   * Size used to read headline energies.
   * `-1` when the intended capacity is outside the sweep: no other size is substituted.
   */
  physicalKpiLookupSize: number;
  planningExceedsSimulatedRange: boolean;
  /** Eigenverbrauch at the technical boundary, for the robustness comparison. */
  boundaryEigenverbrauchKwh: number | undefined;
  boundaryAutarkiePct: number | null;
  boundaryEigenverbrauchsquotePct: number | null;
  recommendedEV: number | undefined;
  batteryGeladenAvgKwh: number | undefined;
  batteryAnVerbrauchAvgKwh: number | undefined;
  batteryTotalDischargedAvgKwh: number | undefined;
  avgChargeLossKwh: number | undefined;
  avgDischargeLossKwh: number | undefined;
  batterieverlusteModellGesamtKwh: number | null;
  avgSelfDischargeLossDisplayKwh: number | undefined;
  avgAuxiliaryConsumptionDisplayKwh: number | undefined;
  totalConsumption: number;
  eigenverbrauchOhneSpeicher: number | undefined;
  eigenverbrauchMitSpeicher: number | undefined;
  /**
   * Autarkie in percent before display rounding.
   * Null when household load or Eigenverbrauch is missing — never coerced to 0.
   */
  autarkieOhneUnroundedPct: number | null;
  autarkieMitUnroundedPct: number | null;
  autarkieOhnePct: number | null;
  autarkieMitPct: number | null;
  /** Percentage-point change from unrounded ratios, then rounded. */
  deltaAutarkiePctPoints: number | null;
  deltaEigenverbrauch: number | null;
  resolvedBackupReserveKwh: number;
  pvYieldKwhAnnual: number | undefined;
  specificYieldKwhPerKwp: number | null;
  ledgerGridImportAvgKwh: number | undefined;
  ledgerGridExportAvgKwh: number | undefined;
  netzbezugMitSpeicherKwhYear: number | null;
  /** Battery model ≥ 1.3.0: the reserve is maintained automatically (PV first, then grid). */
  reserveMaintenance: boolean;
  /**
   * Model grid energy that restores the reserve (`averageGridToReserveKwh` at
   * the KPI capacity). Null without reserve, for older models or when the
   * KPI capacity is not simulated.
   */
  reserveGridImportKwhYear: number | null;
  /**
   * Total modelled grid import = household + auxiliary + reserve, each a
   * separate model flow at the KPI capacity (counted once). Set for every
   * report of model ≥ 1.3.0 (the reserve term is 0 without a reserve).
   * Null for older models, when the KPI capacity is not simulated or when a
   * stored flow is missing (never filled with zero).
   */
  meterGridImportKwhYear: number | null;
  /** Explicit multi-year ledger export at technical Speichergrenze; null if unavailable. */
  einspeisungRechnerischKwhYear: number | null;
  eigenverbrauchsquoteMitSpeicherPct: number | null;
};

export function deriveSpeicherBusinessMetrics(
  input: DeriveSpeicherBusinessMetricsInput
): DeriveSpeicherBusinessMetricsOutput {
  const { verifiedResult, speicherGrenz } = input;

  const chart = buildSpeicherChartData({
    selfConsumptionWithoutStorage:
      speicherGrenz && verifiedResult
        ? verifiedResult.energy.year.selfConsumptionWithoutStorage
        : 0,
    batterySizes: speicherGrenz?.batterySizes ?? [],
    average: speicherGrenz?.average ?? {},
  });

  const sizingMethodology = input.sizingMethodology ?? "dc-full-cycles";
  const frozenTechnical = input.presentationOverride?.recommendedTechnicalSize;
  const frozenPlanning = input.presentationOverride?.recommendedPlanningSize;
  const hasFrozenSizes =
    typeof frozenTechnical === "number" &&
    Number.isFinite(frozenTechnical) &&
    typeof frozenPlanning === "number" &&
    Number.isFinite(frozenPlanning);

  const reserveKwh = requireBackupReserveKwh(
    verifiedResult?.backupReserveKwh ?? input.backupReserveKwh
  );
  const reserveTreatment: ReserveSizingTreatment = hasFrozenSizes
    ? reserveTreatmentOfSizingRule(input.presentationOverride?.sizingRule)
    : sizingMethodology === "legacy-plateau"
      ? "reserve-in-sweep"
      : "reserve-additive";

  // C1: with a reserve the technical limit comes from the reserve-free sizing
  // sweep. A payload without it yields no limit; the sweep with reserve is
  // never used as a substitute.
  const sizingSweep =
    reserveKwh > 0 && reserveTreatment === "reserve-additive"
      ? speicherGrenz?.technicalSizingSweep?.backupReserveKwh === 0
        ? speicherGrenz.technicalSizingSweep
        : null
      : speicherGrenz;
  const dcSizing: DcFullCycleSizing =
    speicherGrenz && !sizingSweep
      ? { status: "incomplete", technicalSizeKwh: 0, cyclesBySize: {} }
      : deriveDcFullCycleTechnicalSize({
          batterySizes: sizingSweep?.batterySizes ?? [],
          averageBatteryDischargedKwh: sizingSweep?.averageBatteryDischargedKwh,
          averageDischargeLossBatteryToAcKwh:
            sizingSweep?.averageDischargeLossBatteryToAcKwh,
        });
  const legacyTechnicalSize = deriveRecommendedTechnicalSize({
    data: chart.data,
  });

  const recommendedTechnicalSize = hasFrozenSizes
    ? frozenTechnical
    : sizingMethodology === "legacy-plateau"
      ? legacyTechnicalSize
      : dcSizing.technicalSizeKwh;
  const planningRemainingFraction = hasFrozenSizes
    ? input.presentationOverride?.planningRemainingFraction ??
      (sizingMethodology === "legacy-plateau"
        ? LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION
        : PLANNING_REMAINING_CAPACITY_FRACTION)
    : sizingMethodology === "legacy-plateau"
      ? LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION
      : PLANNING_REMAINING_CAPACITY_FRACTION;
  const recommendedPlanningSize = hasFrozenSizes
    ? frozenPlanning
    : sizingMethodology === "legacy-plateau"
      ? deriveRecommendedPlanningSize(
          recommendedTechnicalSize,
          planningRemainingFraction
        )
      : deriveRecommendedInitialCapacityKwh({
          technicalSizeKwh: recommendedTechnicalSize,
          backupReserveKwh: reserveKwh,
          remainingFraction: planningRemainingFraction,
        });
  const sizingStatus: DcCycleSizingStatus | "legacy" = hasFrozenSizes
    ? sizingMethodology === "legacy-plateau"
      ? "legacy"
      : recommendedTechnicalSize > 0
        ? "selected"
        : "none"
    : sizingMethodology === "legacy-plateau"
      ? "legacy"
      : dcSizing.status;
  const storedEnergyKpiCapacityKwh = hasFrozenSizes
    ? input.presentationOverride?.energyKpiCapacityKwh
    : undefined;
  const energyCapacity = resolveReportedEnergyCapacity({
    sizingMethodology:
      hasFrozenSizes && typeof storedEnergyKpiCapacityKwh !== "number"
        ? "legacy-plateau"
        : sizingMethodology,
    recommendedTechnicalSize,
    recommendedPlanningSize,
    batterySizes: speicherGrenz?.batterySizes ?? [],
    storedEnergyKpiCapacityKwh,
  });
  const physicalKpiLookupSize = energyCapacity.availableInSweep
    ? energyCapacity.capacityKwh
    : -1;
  const planningExceedsSimulatedRange =
    recommendedPlanningSize > SIMULATED_BATTERY_MAX_KWH ||
    (sizingMethodology === "dc-full-cycles" &&
      recommendedPlanningSize > 0 &&
      energyCapacity.role === "initial-usable" &&
      !energyCapacity.availableInSweep);
  const remainingUsableKwh =
    recommendedPlanningSize > 0
      ? recommendedPlanningSize * planningRemainingFraction
      : null;
  const reserveAdditive =
    reserveTreatment === "reserve-additive" &&
    sizingMethodology === "dc-full-cycles";
  const requiredRemainingCapacityKwh =
    reserveAdditive && recommendedTechnicalSize > 0
      ? recommendedTechnicalSize + reserveKwh
      : null;
  const remainingOperatingKwh =
    reserveAdditive && remainingUsableKwh !== null
      ? remainingUsableKwh - reserveKwh
      : null;
  const boundaryEigenverbrauchKwh =
    recommendedTechnicalSize > 0
      ? chart.data.find((point) => point.size === recommendedTechnicalSize)
          ?.eigenverbrauch
      : undefined;

  const recommendedEV = chart.data.find(
    (p) => p.size === physicalKpiLookupSize
  )?.eigenverbrauch;

  const batteryGeladenAvgKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageBatteryChargedKwh[physicalKpiLookupSize]
      : undefined;
  const batteryAnVerbrauchAvgKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageBatteryToHouseholdKwh[physicalKpiLookupSize]
      : undefined;
  const batteryTotalDischargedAvgKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageBatteryDischargedKwh[physicalKpiLookupSize]
      : undefined;

  const avgChargeLossKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageChargeLossKwh[physicalKpiLookupSize]
      : undefined;
  const avgDischargeLossKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageDischargeLossKwh[physicalKpiLookupSize]
      : undefined;
  const avgSelfDischargeLossDisplayKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageSelfDischargeLossKwh[physicalKpiLookupSize]
      : undefined;
  /** Charge-path + discharge-path + self-discharge; round only the final total. */
  const batterieverlusteModellGesamtKwh =
    typeof avgChargeLossKwh === "number" &&
    Number.isFinite(avgChargeLossKwh) &&
    typeof avgDischargeLossKwh === "number" &&
    Number.isFinite(avgDischargeLossKwh) &&
    typeof avgSelfDischargeLossDisplayKwh === "number" &&
    Number.isFinite(avgSelfDischargeLossDisplayKwh)
      ? Math.round(
          avgChargeLossKwh +
            avgDischargeLossKwh +
            avgSelfDischargeLossDisplayKwh
        )
      : null;

  const avgAuxiliaryConsumptionDisplayKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageAuxiliaryConsumptionKwh[physicalKpiLookupSize]
      : undefined;

  const evFallbackHomeChargedKwh =
    input.evEnabled === true &&
    typeof input.evAverageHomeChargedKwh === "number" &&
    Number.isFinite(input.evAverageHomeChargedKwh)
      ? input.evAverageHomeChargedKwh
      : 0;

  const formTotalConsumption =
    (input.annualConsumptionKwh ?? 0) +
    (input.heatPumpEnabled === true
      ? input.heatPumpConsumptionKwh ?? 0
      : 0) +
    evFallbackHomeChargedKwh;

  /** Prefer multi-year modeled load mean when available (same years as EV KPIs). */
  const modeledLoadAnnual = speicherGrenz?.averageLoadKwhAnnual;
  const storageFirst = speicherGrenz?.storageFirstEv;
  const homeWithoutStorage = storageFirst?.averageHomeWithoutStorageKwh ?? 0;
  const homeWithStorage =
    storageFirst && physicalKpiLookupSize > 0
      ? storageFirst.averageHomeKwh[physicalKpiLookupSize] ?? 0
      : storageFirst
        ? homeWithoutStorage
        : 0;
  const inflexibleLoad =
    typeof modeledLoadAnnual === "number" && Number.isFinite(modeledLoadAnnual)
      ? modeledLoadAnnual
      : formTotalConsumption;
  const loadWithStorage =
    inflexibleLoad > 0 ? inflexibleLoad : formTotalConsumption;
  // EV-first (baseline v3): the case without storage has its own EV plan and
  // therefore its own load. Older reports have one load for both cases. A
  // present but invalid load throws; it never falls back to the other load.
  const storedLoadWithoutStorage = speicherGrenz?.averageLoadWithoutStorageKwhAnnual;
  const loadWithoutStorage =
    storedLoadWithoutStorage !== undefined
      ? requireZeroStorageBaselineLoadKwh(storedLoadWithoutStorage)
      : loadWithStorage;
  const autarkieDenominatorOhneKwh = storageFirst
    ? inflexibleLoad + homeWithoutStorage
    : loadWithoutStorage;
  const autarkieDenominatorMitKwh = storageFirst
    ? inflexibleLoad + homeWithStorage
    : physicalKpiLookupSize === 0
      ? loadWithoutStorage
      : loadWithStorage;
  const autarkieDenominatorKwh = autarkieDenominatorMitKwh;

  /** Form-entered house (+ HP) total, plus explicit EV home-charging mean. */
  const totalConsumption = formTotalConsumption;

  const eigenverbrauchOhneSpeicher =
    verifiedResult?.energy.year.selfConsumptionWithoutStorage;
  const eigenverbrauchMitSpeicher = recommendedEV;

  const autarkieOhneUnroundedPct =
    autarkieDenominatorOhneKwh > 0 &&
    typeof eigenverbrauchOhneSpeicher === "number" &&
    Number.isFinite(eigenverbrauchOhneSpeicher)
      ? (eigenverbrauchOhneSpeicher / autarkieDenominatorOhneKwh) * 100
      : null;

  const autarkieMitUnroundedPct =
    autarkieDenominatorMitKwh > 0 &&
    typeof eigenverbrauchMitSpeicher === "number" &&
    Number.isFinite(eigenverbrauchMitSpeicher)
      ? (eigenverbrauchMitSpeicher / autarkieDenominatorMitKwh) * 100
      : null;

  const autarkieOhnePct =
    autarkieOhneUnroundedPct === null
      ? null
      : Math.round(autarkieOhneUnroundedPct);

  const autarkieMitPct =
    autarkieMitUnroundedPct === null
      ? null
      : Math.round(autarkieMitUnroundedPct);

  const deltaAutarkiePctPoints =
    autarkieOhneUnroundedPct != null && autarkieMitUnroundedPct != null
      ? Math.round(autarkieMitUnroundedPct - autarkieOhneUnroundedPct)
      : null;

  const deltaEigenverbrauch =
    typeof eigenverbrauchMitSpeicher === "number" &&
    Number.isFinite(eigenverbrauchMitSpeicher) &&
    typeof eigenverbrauchOhneSpeicher === "number" &&
    Number.isFinite(eigenverbrauchOhneSpeicher)
      ? Math.round(
          eigenverbrauchMitSpeicher - eigenverbrauchOhneSpeicher
        )
      : null;

  const resolvedBackupReserveKwh = reserveKwh;

  const pvYieldKwhAnnual = verifiedResult?.energy.year.pvYieldKwhAnnual;

  const totalKwPConfigured = input.totalKwPConfigured;

  const specificYieldKwhPerKwp =
    typeof pvYieldKwhAnnual === "number" &&
    Number.isFinite(pvYieldKwhAnnual) &&
    totalKwPConfigured > 0 &&
    Number.isFinite(totalKwPConfigured)
      ? pvYieldKwhAnnual / totalKwPConfigured
      : null;

  const ledgerGridImportAvgKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageGridToHouseholdKwh[physicalKpiLookupSize]
      : undefined;
  const ledgerGridExportAvgKwh =
    speicherGrenz && physicalKpiLookupSize > 0
      ? speicherGrenz.averageGridExportKwh[physicalKpiLookupSize]
      : undefined;

  const netzbezugMitSpeicherKwhYear =
    typeof ledgerGridImportAvgKwh === "number" &&
    Number.isFinite(ledgerGridImportAvgKwh)
      ? ledgerGridImportAvgKwh
      : typeof eigenverbrauchMitSpeicher === "number" &&
          Number.isFinite(eigenverbrauchMitSpeicher) &&
          Number.isFinite(autarkieDenominatorKwh)
        ? autarkieDenominatorKwh - eigenverbrauchMitSpeicher
        : null;

  const storedModel = speicherGrenz?.batteryModelVersion;
  const reserveMaintenance =
    typeof storedModel === "string" && modelVersionHasReserveMaintenance(storedModel);
  const reserveFlowAt = (map: Record<number, number> | undefined): number | null => {
    const v = map?.[physicalKpiLookupSize];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };
  const reserveGridImportKwhYear =
    reserveMaintenance && reserveKwh > 0 && speicherGrenz && physicalKpiLookupSize > 0
      ? reserveFlowAt(speicherGrenz.averageGridToReserveKwh)
      : null;
  const auxGridKwhYear =
    speicherGrenz && physicalKpiLookupSize > 0
      ? reserveFlowAt(speicherGrenz.averageGridToAuxiliaryKwh)
      : null;
  // The reserve flow is a stored model flow in every result of model ≥ 1.3.0 (zero
  // without a reserve); a missing field means no total, not a zero.
  const reserveFlowForTotalKwhYear =
    reserveMaintenance && speicherGrenz && physicalKpiLookupSize > 0
      ? reserveFlowAt(speicherGrenz.averageGridToReserveKwh)
      : null;
  const meterGridImportKwhYear =
    reserveFlowForTotalKwhYear !== null &&
    auxGridKwhYear !== null &&
    typeof ledgerGridImportAvgKwh === "number" &&
    Number.isFinite(ledgerGridImportAvgKwh)
      ? ledgerGridImportAvgKwh + auxGridKwhYear + reserveFlowForTotalKwhYear
      : null;

  /** Ledger-only: never reconstruct as PV − Eigenverbrauch. */
  const einspeisungRechnerischKwhYear =
    typeof ledgerGridExportAvgKwh === "number" &&
    Number.isFinite(ledgerGridExportAvgKwh)
      ? ledgerGridExportAvgKwh
      : null;

  const eigenverbrauchsquoteMitSpeicherPct =
    typeof pvYieldKwhAnnual === "number" &&
    pvYieldKwhAnnual > 0 &&
    typeof eigenverbrauchMitSpeicher === "number" &&
    Number.isFinite(eigenverbrauchMitSpeicher)
      ? Math.round((eigenverbrauchMitSpeicher / pvYieldKwhAnnual) * 100)
      : null;

  const boundaryAutarkiePct =
    autarkieDenominatorKwh > 0 &&
    typeof boundaryEigenverbrauchKwh === "number" &&
    Number.isFinite(boundaryEigenverbrauchKwh)
      ? Math.round((boundaryEigenverbrauchKwh / autarkieDenominatorKwh) * 100)
      : null;
  const boundaryEigenverbrauchsquotePct =
    typeof pvYieldKwhAnnual === "number" &&
    pvYieldKwhAnnual > 0 &&
    typeof boundaryEigenverbrauchKwh === "number" &&
    Number.isFinite(boundaryEigenverbrauchKwh)
      ? Math.round((boundaryEigenverbrauchKwh / pvYieldKwhAnnual) * 100)
      : null;

  return {
    chart,
    recommendedTechnicalSize,
    recommendedPlanningSize,
    sizingMethodology,
    sizingStatus,
    reserveTreatment,
    requiredRemainingCapacityKwh,
    remainingOperatingKwh,
    planningRemainingFraction,
    remainingUsableKwh,
    energyKpiCapacityKwh: energyCapacity.capacityKwh,
    energyKpiAvailable: energyCapacity.availableInSweep,
    energyKpiRole: energyCapacity.role,
    physicalKpiLookupSize,
    planningExceedsSimulatedRange,
    boundaryEigenverbrauchKwh,
    boundaryAutarkiePct,
    boundaryEigenverbrauchsquotePct,
    recommendedEV,
    batteryGeladenAvgKwh,
    batteryAnVerbrauchAvgKwh,
    batteryTotalDischargedAvgKwh,
    avgChargeLossKwh,
    avgDischargeLossKwh,
    batterieverlusteModellGesamtKwh,
    avgSelfDischargeLossDisplayKwh,
    avgAuxiliaryConsumptionDisplayKwh,
    totalConsumption,
    eigenverbrauchOhneSpeicher,
    eigenverbrauchMitSpeicher,
    autarkieOhneUnroundedPct,
    autarkieMitUnroundedPct,
    autarkieOhnePct,
    autarkieMitPct,
    deltaAutarkiePctPoints,
    deltaEigenverbrauch,
    resolvedBackupReserveKwh,
    pvYieldKwhAnnual,
    specificYieldKwhPerKwp,
    ledgerGridImportAvgKwh,
    ledgerGridExportAvgKwh,
    netzbezugMitSpeicherKwhYear,
    reserveMaintenance,
    reserveGridImportKwhYear,
    meterGridImportKwhYear,
    einspeisungRechnerischKwhYear,
    eigenverbrauchsquoteMitSpeicherPct,
  };
}
