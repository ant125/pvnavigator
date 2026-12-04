import "server-only";

import { buildAddressString, geocodeAddress } from "@geocoding/core";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import {
  prepareEvSurplusYear,
  type EvSurplusYearContext,
} from "@ev-profile/loader";
import { toGermanGeocodeError } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import type { HouseholdCalculationInput } from "@/app/(speicher)/calculate/runHouseholdCalculation";
import {
  buildHeatPumpLoadComponent,
  type HeatPumpTechnologyProduction,
  type HeatPumpDhwService,
} from "@/load/resolveHeatPumpLoadComponent";
import {
  resolveEnabledEvConfig,
  resolveStorageFirstEvAllocation,
} from "@/load/resolveEvLoadComponent";
import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  loadHourlyPvByYear,
} from "@/lib/multiYearSimulation";
import { simulateWpuqHouseholdRobustness } from "@/lib/wpuqRobustness";
import {
  foldHouseholdRobustnessWindow,
  mergeRowsByKey,
  readRobustnessContinuation,
  type RobustnessContinuation,
  type WpuqHouseKpis,
  type WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import { simulateWpuqWasserWasserRobustness } from "@/lib/wpuqWwRobustness";
import {
  buildWwRobustnessPayload,
  type WwRobustnessPayload,
  type WwRobustnessProfileKpis,
} from "@/lib/wpuqWwRobustnessStats";
import type { PvSurfaceInput } from "@/app/(speicher)/types/speicher";

export type RobustnessBatchKind = "household" | "wasserwasser";

export type RobustnessBatchResult = {
  completed: number;
  total: number;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
};

type Snapshot = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseStoredInput(value: unknown): HouseholdCalculationInput | null {
  if (!isRecord(value)) return null;
  const annual = finite(value.annualConsumptionKWh);
  const pv = finite(value.pvSystemKwP);
  const tilt = finite(value.tiltDeg);
  const azimuth = finite(value.azimuthDeg);
  if (
    annual == null ||
    pv == null ||
    tilt == null ||
    azimuth == null ||
    typeof value.street !== "string" ||
    typeof value.houseNumber !== "string" ||
    typeof value.postalCode !== "string" ||
    typeof value.city !== "string"
  ) {
    return null;
  }
  const surfaces = Array.isArray(value.pvSurfaces)
    ? (value.pvSurfaces as PvSurfaceInput[])
    : undefined;
  return {
    annualConsumptionKWh: annual,
    pvSystemKwP: pv,
    street: value.street,
    houseNumber: value.houseNumber,
    postalCode: value.postalCode,
    city: value.city,
    tiltDeg: tilt,
    azimuthDeg: azimuth,
    pvSurfaces: surfaces,
    heatPumpEnabled: value.heatPumpEnabled === true,
    heatPumpConsumptionKWh: finite(value.heatPumpConsumptionKWh),
    heatPumpTechnology: value.heatPumpTechnology as HeatPumpTechnologyProduction | undefined,
    heatPumpDhwService: value.heatPumpDhwService as HeatPumpDhwService | undefined,
    ev: value.ev as HouseholdCalculationInput["ev"],
    backupReserveKwh: finite(value.backupReserveKwh),
  };
}

function asHouseList(value: unknown): WpuqHouseKpis[] {
  return Array.isArray(value) ? (value as WpuqHouseKpis[]) : [];
}

function asWwList(value: unknown): WwRobustnessProfileKpis[] {
  return Array.isArray(value) ? (value as WwRobustnessProfileKpis[]) : [];
}

/**
 * One window of a deferred robustness cohort. The physics match the main
 * calculation: same roof, same charging strategy, same capacity.
 * Houses already stored for this window are replaced, not duplicated.
 */
export async function runStoredRobustnessBatch(args: {
  input: unknown;
  snapshot: unknown;
  kind: RobustnessBatchKind;
  offset: number;
}): Promise<{ snapshot: Snapshot; result: RobustnessBatchResult }> {
  const continuation = isRecord(args.snapshot)
    ? readRobustnessContinuation(args.snapshot.robustnessContinuation)
    : null;
  const snapshot: Snapshot = isRecord(args.snapshot) ? { ...args.snapshot } : {};
  if (!continuation) {
    throw new Error("Für diese Berechnung liegt keine offene Robustheitsanalyse vor.");
  }
  if (!Number.isInteger(args.offset) || args.offset < 0 || args.offset % continuation.batchSize !== 0) {
    throw new Error("Der Abschnitt der Robustheitsanalyse ist ungültig.");
  }

  const total =
    args.kind === "household" ? continuation.householdCount : continuation.wasserWasserCount;
  if (args.kind === "wasserwasser" && total === 0) {
    throw new Error("Diese Berechnung hat keine Wasser/Wasser-Robustheitsanalyse.");
  }
  if (args.offset >= total) {
    throw new Error("Der Abschnitt der Robustheitsanalyse liegt außerhalb der Profile.");
  }

  const input = parseStoredInput(args.input);
  if (!input) {
    throw new Error("Die gespeicherte Berechnung ist unvollständig.");
  }
  const evConfig = resolveEnabledEvConfig(input.ev);
  if (
    !evConfig ||
    evConfig.chargingStrategy !== "pv-surplus" ||
    evConfig.phaseMode == null
  ) {
    throw new Error("Die Robustheitsanalyse gehört nicht zu dieser Ladestrategie.");
  }

  const address = buildAddressString({
    street: input.street,
    houseNumber: input.houseNumber,
    postalCode: input.postalCode,
    city: input.city,
  });
  let latitude: number;
  let longitude: number;
  try {
    const geocoded = await geocodeAddress(address, {
      requireExactAddress: true,
      expectedPostalCode: input.postalCode,
    });
    latitude = geocoded.latitude;
    longitude = geocoded.longitude;
  } catch (error) {
    throw toGermanGeocodeError(error);
  }

  const years = [...DEFAULT_MULTI_YEAR_YEARS];
  const hourly = await loadHourlyPvByYear({
    latitude,
    longitude,
    years,
    pvSurfaces: input.pvSurfaces,
    pvSystemKwP: input.pvSystemKwP,
    tiltDeg: input.tiltDeg,
    azimuthDeg: input.azimuthDeg,
  });
  const getPvForYear = (year: number) => {
    const profile = hourly[year];
    if (!profile) throw new Error(`Missing PV profile for year ${year}`);
    return profile;
  };
  const surplusYearContext = new Map<number, EvSurplusYearContext>();
  const applyStorageFirstEv = (request: {
    year: number;
    usableCapacityKwh: number | null;
    residualKwh: readonly number[];
  }) => {
    let preparation = surplusYearContext.get(request.year);
    if (!preparation) {
      preparation = prepareEvSurplusYear({ ...evConfig, year: request.year });
      surplusYearContext.set(request.year, preparation);
    }
    const resolved = resolveStorageFirstEvAllocation({
      evInput: evConfig,
      year: request.year,
      residualKwh: request.residualKwh,
      preparation,
    });
    return { surplusKwh: resolved.surplusKwh, gridKwh: resolved.gridKwh };
  };

  const heatPump =
    input.heatPumpEnabled === true &&
    typeof input.heatPumpConsumptionKWh === "number" &&
    input.heatPumpConsumptionKWh > 0
      ? buildHeatPumpLoadComponent({
          annualElectricalKwh: input.heatPumpConsumptionKWh,
          year: years[0] ?? 2019,
          technology: input.heatPumpTechnology,
          dhwService: input.heatPumpDhwService,
        })
      : null;

  const partial = isRecord(snapshot.robustnessPartial) ? snapshot.robustnessPartial : {};
  const shared = {
    householdAnnualKwh: input.annualConsumptionKWh,
    applyStorageFirstEv,
    getPvForYear,
    energyCapacityKwh: continuation.energyCapacityKwh,
    years,
    batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
    backupReserveKwh: input.backupReserveKwh,
    profileOffset: args.offset,
    profileLimit: continuation.batchSize,
  };

  if (args.kind === "household") {
    const incoming = await simulateWpuqHouseholdRobustness({
      ...shared,
      heatPumpComponent: heatPump?.component ?? null,
      bdewTechnicalSizeKwh: continuation.bdewTechnicalSizeKwh,
    });
    const folded = foldHouseholdRobustnessWindow({
      existing: asHouseList(partial.houses),
      incoming,
      householdCount: continuation.householdCount,
      householdAnnualKwh: input.annualConsumptionKWh,
      bdewTechnicalSizeKwh: continuation.bdewTechnicalSizeKwh,
      energyCapacityKwh: continuation.energyCapacityKwh,
    });
    const robustness = folded.robustness;
    snapshot.robustnessPartial = { ...partial, houses: folded.houses };
    if (robustness) snapshot.robustness = robustness;
    else delete snapshot.robustness;
    return {
      snapshot: finishSnapshot(snapshot, continuation),
      result: {
        completed: Math.min(folded.houses.length, continuation.householdCount),
        total: continuation.householdCount,
        robustness,
        wasserWasserRobustness: isRecord(snapshot.wasserWasserRobustness)
          ? (snapshot.wasserWasserRobustness as WwRobustnessPayload)
          : null,
      },
    };
  }

  if (
    continuation.productionTechnicalSizeKwh == null ||
    typeof input.heatPumpConsumptionKWh !== "number"
  ) {
    throw new Error("Die Wasser/Wasser-Robustheitsanalyse ist unvollständig.");
  }
  const householdByYear: Record<number, number[]> = {};
  for (const year of years) {
    householdByYear[year] = createUserLoadProfile15MinForYear(
      input.annualConsumptionKWh,
      year,
    );
  }
  const incoming = await simulateWpuqWasserWasserRobustness({
    ...shared,
    heatPumpAnnualKwh: input.heatPumpConsumptionKWh,
    getHouseholdForYear: (year) => {
      const household = householdByYear[year];
      if (!household) throw new Error(`Missing household profile for year ${year}`);
      return household;
    },
    productionTechnicalSizeKwh: continuation.productionTechnicalSizeKwh,
  });
  const profiles = mergeRowsByKey(
    asWwList(partial.wwProfiles),
    incoming,
    (profile) => profile.profileId,
  );
  if (profiles.length > continuation.wasserWasserCount) {
    throw new Error("Die Robustheitsanalyse enthält ein Wasser/Wasser-Profil doppelt.");
  }
  const done = profiles.length === continuation.wasserWasserCount;
  const wasserWasserRobustness = done
    ? buildWwRobustnessPayload({
        profiles,
        heatPumpAnnualKwh: input.heatPumpConsumptionKWh,
        productionTechnicalSizeKwh: continuation.productionTechnicalSizeKwh,
        energyCapacityKwh: continuation.energyCapacityKwh,
      })
    : null;
  snapshot.robustnessPartial = { ...partial, wwProfiles: profiles };
  if (wasserWasserRobustness) snapshot.wasserWasserRobustness = wasserWasserRobustness;
  else delete snapshot.wasserWasserRobustness;
  return {
    snapshot: finishSnapshot(snapshot, continuation),
    result: {
      completed: Math.min(profiles.length, continuation.wasserWasserCount),
      total: continuation.wasserWasserCount,
      robustness: isRecord(snapshot.robustness)
        ? (snapshot.robustness as WpuqRobustnessPayload)
        : null,
      wasserWasserRobustness,
    },
  };
}

function storedRows(snapshot: Snapshot, key: string): number {
  const partial = isRecord(snapshot.robustnessPartial) ? snapshot.robustnessPartial : {};
  const rows = partial[key];
  return Array.isArray(rows) ? rows.length : 0;
}

function finishSnapshot(snapshot: Snapshot, continuation: RobustnessContinuation): Snapshot {
  const householdDone =
    storedRows(snapshot, "houses") >= continuation.householdCount &&
    isRecord(snapshot.robustness);
  const wwDone =
    continuation.wasserWasserCount === 0 ||
    (storedRows(snapshot, "wwProfiles") >= continuation.wasserWasserCount &&
      isRecord(snapshot.wasserWasserRobustness));
  if (householdDone && wwDone) {
    delete snapshot.robustnessContinuation;
    delete snapshot.robustnessPartial;
  }
  return snapshot;
}
