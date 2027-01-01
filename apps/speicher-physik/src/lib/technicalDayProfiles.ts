/**
 * Two civil days from the SPEICHERGRENZE battery simulation, kept for a
 * later day diagram. Display only: the slices are not fed back into
 * Speichergrenze, planning size, annual KPIs, or robustness.
 *
 * The extra pass calls `simulateMultiYearSpeicherGrenz`, which calls
 * `runPhysicalKernel` and `calculateBatterySimulation` with the same
 * load, PV, reserve, timestep, and default battery spec as the main run.
 * Only the technical Speichergrenze is simulated again, and only for the
 * one weather year whose annual PV yield is closest to the multi-year mean.
 */

import {
  DEFAULT_BATTERY_SPEC,
  STEPS_PER_DAY_15,
  STEPS_PER_NON_LEAP_YEAR_15,
  TIME_STEP_HOURS_15,
  findKernelYear,
  findKernelYearBattery,
  nonLeapQuarterHourDayStart,
  type PhysicalKernelBatteryYearResult,
  type PhysicalKernelHourlySeries,
  type PhysicalKernelResult,
} from "../../../../packages/pv-core";
import {
  simulateMultiYearSpeicherGrenz,
  type SimulateMultiYearSpeicherGrenzParams,
} from "@/lib/multiYearSimulation";

export const TECHNICAL_DAY_PROFILE_NOTE =
  "Zwei Kalendertage aus einem konkreten Simulationsjahr. Kein Mittel über die Wetterjahre 2006–2020.";

/**
 * Units of every stored interval. Energies are per simulation step.
 * Mean power in kW is `kWh / 0.25`. SOC is the fraction after the step.
 */
export const TECHNICAL_DAY_PROFILE_UNITS = {
  pvKwh:
    "kWh PV-Erzeugung in diesem 15-Minuten-Schritt (PVGIS-Stunde, energieerhaltend geviertelt).",
  loadKwh:
    "kWh Gesamtverbrauch in diesem 15-Minuten-Schritt. Enthält Haushaltslast sowie Wärmepumpe und Heimladung des Elektroautos, sofern sie in der Berechnung aktiv sind. Die ständige Hilfsleistung des Speichers ist hier nicht enthalten.",
  householdLoadKwh:
    "kWh Haushaltsverbrauch in diesem 15-Minuten-Schritt (BDEW-Profil). Optional; fehlt bei älteren Snapshots.",
  heatPumpLoadKwh:
    "kWh Wärmepumpenverbrauch in diesem 15-Minuten-Schritt. 0 wenn keine Wärmepumpe aktiv. Optional; fehlt bei älteren Snapshots.",
  evLoadKwh:
    "kWh Heimladung des Elektroautos in diesem 15-Minuten-Schritt. 0 wenn kein Elektroauto aktiv. Optional; fehlt bei älteren Snapshots.",
  batteryChargeKwh:
    "kWh AC-Energie, die in diesem Schritt in den Ladepfad geht (toChargeRaw).",
  batteryDischargeKwh:
    "kWh AC-Energie, die der Speicher in diesem Schritt an Haushalt und Hilfsverbrauch abgibt.",
  soc: "Ladezustand nach dem Schritt als Anteil der nutzbaren Kapazität (gleiche Konvention wie socHourly). Prozent = soc × 100.",
  gridImportKwh:
    "kWh Netzbezug in diesem Schritt für den verbleibenden Haushalt und die Hilfsleistung.",
  gridExportKwh: "kWh Netzeinspeisung des nicht gespeicherten PV-Überschusses in diesem Schritt.",
  socStartKwh:
    "kWh im Speicher zu Beginn des Kalendertags, übernommen vom Ende des vorherigen Schritts derselben Jahressimulation.",
} as const;

export const TECHNICAL_DAY_DATES = {
  summer: { month: 6, day: 20, label: "20. Juni" },
  winter: { month: 12, day: 20, label: "20. Dezember" },
} as const;

export type TechnicalDayProfileReason =
  | "technical-capacity-missing"
  | "technical-capacity-not-in-simulation"
  | "unsupported-time-step"
  | "weather-year-missing";

export type TechnicalDayInterval = {
  /** 0–95 inside the civil day. */
  index: number;
  /** Index on the 35 040-step non-leap year. */
  yearIndex: number;
  /** Start clock on the simulation grid, HH:MM. */
  start: string;
  pvKwh: number;
  loadKwh: number;
  /**
   * Optional load split from the same merge that produced `loadKwh`.
   * Absent on older snapshots — UI must not invent values.
   */
  householdLoadKwh?: number;
  heatPumpLoadKwh?: number;
  evLoadKwh?: number;
  batteryChargeKwh: number;
  batteryDischargeKwh: number;
  soc: number;
  gridImportKwh: number;
  gridExportKwh: number;
};

/** Which optional load components were active when the day profiles were built. */
export type TechnicalDayLoadComponentsMeta = {
  heatPumpEnabled: boolean;
  evEnabled: boolean;
};

export type TechnicalDaySlice = {
  label: string;
  month: number;
  day: number;
  /** Civil date in the selected weather year, YYYY-MM-DD. */
  date: string;
  yearIndexStart: number;
  socStartKwh: number;
  intervals: TechnicalDayInterval[];
};

export type TechnicalDayProfilesReady = {
  status: "ready";
  note: typeof TECHNICAL_DAY_PROFILE_NOTE;
  units: typeof TECHNICAL_DAY_PROFILE_UNITS;
  weatherYear: number;
  weatherDatabase: string;
  /** Annual PV yield of `weatherYear`, kWh. */
  pvYieldKwh: number;
  /** Multi-year mean PV yield the weather year was chosen against, kWh. */
  averagePvYieldKwhAnnual: number;
  technicalCapacityKwh: number;
  batteryModelVersion: string;
  timeStepHours: typeof TIME_STEP_HOURS_15;
  backupReserveKwh: number;
  /**
   * Present when intervals carry the household / heat-pump / EV split.
   * Older snapshots omit this — hide the Verbrauchsaufteilung.
   */
  loadComponents?: TechnicalDayLoadComponentsMeta;
  days: {
    summer: TechnicalDaySlice;
    winter: TechnicalDaySlice;
  };
};

/** Full-year series used only to annotate day-profile intervals. */
export type TechnicalDayLoadComponentSeries = {
  householdKwh: readonly number[];
  /** Null when the heat pump was not part of the calculation. */
  heatPumpKwh: readonly number[] | null;
  /** Null when home EV charging was not part of the calculation. */
  evKwh: readonly number[] | null;
};

export type TechnicalDayProfilesUnavailable = {
  status: "unavailable";
  reason: TechnicalDayProfileReason;
  note: typeof TECHNICAL_DAY_PROFILE_NOTE;
  technicalCapacityKwh: number | null;
  simulatedBatterySizesKwh: number[];
  weatherDatabase: string | null;
};

export type TechnicalDayProfiles =
  | TechnicalDayProfilesReady
  | TechnicalDayProfilesUnavailable;

/**
 * Arrays from the single `includeHourly` pass that also slices the two
 * representative days. Absent when that pass is refused.
 * Combined PV only: per-roof series are summed before this pass.
 */
export type TechnicalYearSeriesCapture = {
  weatherYear: number;
  weatherDatabase: string;
  batteryModelVersion: string;
  technicalCapacityKwh: number;
  timeStepHours: typeof TIME_STEP_HOURS_15;
  backupReserveKwh: number;
  /** Usable-capacity fraction before the first quarter-hour. */
  socStartFraction: number;
  householdKwh: readonly number[] | null;
  heatPumpKwh: readonly number[] | null;
  evKwh: readonly number[] | null;
  loadKwh: readonly number[];
  pvKwh: readonly number[];
  batteryChargeKwh: readonly number[];
  batteryDischargeKwh: readonly number[];
  soc: readonly number[];
  gridImportKwh: readonly number[];
  gridExportKwh: readonly number[];
  ledger: {
    pvYieldKwh: number;
    loadKwh: number;
    batteryChargedKwh: number;
    batteryDischargedKwh: number;
    gridImportKwh: number;
    gridExportKwh: number;
    energyBalanceErrorKwh: number;
    socStartKwh: number;
    socEndKwh: number;
  };
};

export type TechnicalYearDetail = {
  profiles: TechnicalDayProfiles;
  series: TechnicalYearSeriesCapture | null;
};

export function selectClosestPvWeatherYear(
  years: readonly { year: number; pvYieldKwh: number }[],
  averagePvYieldKwh: number
): number | null {
  if (!Number.isFinite(averagePvYieldKwh)) return null;
  let best: { year: number; distance: number } | null = null;
  for (const row of years) {
    if (!Number.isInteger(row.year) || !Number.isFinite(row.pvYieldKwh)) {
      continue;
    }
    const distance = Math.abs(row.pvYieldKwh - averagePvYieldKwh);
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && row.year < best.year)
    ) {
      best = { year: row.year, distance };
    }
  }
  return best?.year ?? null;
}

function unavailable(args: {
  reason: TechnicalDayProfileReason;
  technicalCapacityKwh: number | null;
  kernel: PhysicalKernelResult;
}): TechnicalDayProfilesUnavailable {
  return {
    status: "unavailable",
    reason: args.reason,
    note: TECHNICAL_DAY_PROFILE_NOTE,
    technicalCapacityKwh: args.technicalCapacityKwh,
    simulatedBatterySizesKwh: args.kernel.batterySizes.slice(),
    weatherDatabase: args.kernel.meta.weatherDatabase ?? null,
  };
}

function clockLabel(indexInDay: number): string {
  const minutes = indexInDay * 15;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function dateStamp(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function sliceDay(args: {
  year: number;
  month: number;
  day: number;
  label: string;
  pvKwh: readonly number[];
  loadKwh: readonly number[];
  loadComponents: TechnicalDayLoadComponentSeries | null;
  hourly: PhysicalKernelHourlySeries;
  capacityKwh: number;
}): TechnicalDaySlice {
  const yearIndexStart = nonLeapQuarterHourDayStart(args.month, args.day);
  if (yearIndexStart <= 0) {
    throw new Error(
      `Day slice for ${args.label} has no previous step to carry SOC`
    );
  }
  const end = yearIndexStart + STEPS_PER_DAY_15;
  if (end > args.pvKwh.length || end > args.hourly.soc.length) {
    throw new Error(`Day slice for ${args.label} exceeds the simulation year`);
  }
  const components = args.loadComponents;
  if (components) {
    if (
      components.householdKwh.length < end ||
      (components.heatPumpKwh !== null && components.heatPumpKwh.length < end) ||
      (components.evKwh !== null && components.evKwh.length < end)
    ) {
      throw new Error(
        `Day slice for ${args.label} exceeds the load-component year`
      );
    }
  }
  const intervals: TechnicalDayInterval[] = [];
  for (let index = 0; index < STEPS_PER_DAY_15; index++) {
    const yearIndex = yearIndexStart + index;
    const interval: TechnicalDayInterval = {
      index,
      yearIndex,
      start: clockLabel(index),
      pvKwh: args.pvKwh[yearIndex],
      loadKwh: args.loadKwh[yearIndex],
      batteryChargeKwh: args.hourly.batteryChargeKwh[yearIndex],
      batteryDischargeKwh: args.hourly.batteryDischargeKwh[yearIndex],
      soc: args.hourly.soc[yearIndex],
      gridImportKwh: args.hourly.gridImportKwh[yearIndex],
      gridExportKwh: args.hourly.gridExportKwh[yearIndex],
    };
    if (components) {
      interval.householdLoadKwh = components.householdKwh[yearIndex];
      interval.heatPumpLoadKwh =
        components.heatPumpKwh?.[yearIndex] ?? 0;
      interval.evLoadKwh = components.evKwh?.[yearIndex] ?? 0;
    }
    intervals.push(interval);
  }
  return {
    label: args.label,
    month: args.month,
    day: args.day,
    date: dateStamp(args.year, args.month, args.day),
    yearIndexStart,
    socStartKwh: args.hourly.soc[yearIndexStart - 1] * args.capacityKwh,
    intervals,
  };
}

const LEDGER_FIELDS = [
  "selfConsumptionWithStorageKwh",
  "gridImportKwh",
  "gridExportKwh",
  "batteryChargedKwh",
  "batteryDischargedKwh",
  "socStartKwh",
  "socEndKwh",
] as const satisfies readonly (keyof PhysicalKernelBatteryYearResult)[];

function assertSameYearLedger(
  main: PhysicalKernelBatteryYearResult,
  detail: PhysicalKernelBatteryYearResult
): void {
  for (const field of LEDGER_FIELDS) {
    if (main[field] !== detail[field]) {
      throw new Error(
        `Day-profile simulation diverged from the main kernel (${field})`
      );
    }
  }
}

/**
 * One includeHourly simulation for the representative weather year.
 * Day profiles and the year-series capture are slices of that same result.
 */
export async function captureTechnicalYearDetail(params: {
  kernel: PhysicalKernelResult;
  technicalCapacityKwh: number;
  backupReserveKwh: number;
  latitude: number;
  longitude: number;
  getLoadForYear: SimulateMultiYearSpeicherGrenzParams["getLoadForYear"];
  getPvForYear: SimulateMultiYearSpeicherGrenzParams["getPvForYear"];
  getEvGridOnlyForYear?: SimulateMultiYearSpeicherGrenzParams["getEvGridOnlyForYear"];
  getEvFirstWithoutStorageForYear?: SimulateMultiYearSpeicherGrenzParams["getEvFirstWithoutStorageForYear"];
  applyStorageFirstEv?: SimulateMultiYearSpeicherGrenzParams["applyStorageFirstEv"];
  /**
   * The simulation load does not contain the car. Add the EV component
   * to the displayed load so household + heat pump + EV equals `loadKwh`.
   */
  addEvToDisplayedLoad?: boolean;
  /**
   * Optional split of the merged load into household / heat pump / EV.
   * When omitted, intervals keep only `loadKwh` (older callers / snapshots).
   */
  getLoadComponentsForYear?: (
    year: number
  ) => TechnicalDayLoadComponentSeries | Promise<TechnicalDayLoadComponentSeries>;
}): Promise<TechnicalYearDetail> {
  const { kernel } = params;
  if (kernel.meta.timeStepHours !== TIME_STEP_HOURS_15) {
    return {
      profiles: unavailable({
        reason: "unsupported-time-step",
        technicalCapacityKwh: Number.isFinite(params.technicalCapacityKwh)
          ? params.technicalCapacityKwh
          : null,
        kernel,
      }),
      series: null,
    };
  }

  if (!Number.isFinite(params.technicalCapacityKwh)) {
    return {
      profiles: unavailable({
        reason: "technical-capacity-missing",
        technicalCapacityKwh: null,
        kernel,
      }),
      series: null,
    };
  }

  if (
    params.technicalCapacityKwh <= 0 ||
    !kernel.batterySizes.includes(params.technicalCapacityKwh)
  ) {
    return {
      profiles: unavailable({
        reason: "technical-capacity-not-in-simulation",
        technicalCapacityKwh: params.technicalCapacityKwh,
        kernel,
      }),
      series: null,
    };
  }

  const weatherYear = selectClosestPvWeatherYear(
    kernel.years.map((year) => ({
      year: year.year,
      pvYieldKwh: year.pvYieldKwh,
    })),
    kernel.averagePvYieldKwhAnnual
  );
  if (weatherYear === null) {
    return {
      profiles: unavailable({
        reason: "weather-year-missing",
        technicalCapacityKwh: params.technicalCapacityKwh,
        kernel,
      }),
      series: null,
    };
  }

  const mainYear = findKernelYear(kernel, weatherYear);
  const mainBattery = mainYear
    ? findKernelYearBattery(mainYear, params.technicalCapacityKwh)
    : undefined;
  if (!mainYear || !mainBattery) {
    return {
      profiles: unavailable({
        reason: "technical-capacity-not-in-simulation",
        technicalCapacityKwh: params.technicalCapacityKwh,
        kernel,
      }),
      series: null,
    };
  }

  const detail = await simulateMultiYearSpeicherGrenz({
    years: [weatherYear],
    batterySizes: [params.technicalCapacityKwh],
    getLoadForYear: params.getLoadForYear,
    getPvForYear: params.getPvForYear,
    getEvGridOnlyForYear: params.getEvGridOnlyForYear,
    getEvFirstWithoutStorageForYear: params.getEvFirstWithoutStorageForYear,
    applyStorageFirstEv: params.applyStorageFirstEv,
    latitude: params.latitude,
    longitude: params.longitude,
    backupReserveKwh: params.backupReserveKwh,
    includeHourly: true,
    hourlyBatterySizes: [params.technicalCapacityKwh],
    timeStepHours: TIME_STEP_HOURS_15,
    weatherDatabase: kernel.meta.weatherDatabase,
  });

  const detailYear = detail.years[0];
  const detailBattery = detailYear?.batteries[0];
  const hourly = detailBattery?.hourly;
  const pvKwh = detailYear?.hourlyPvKwh;
  const loadKwh = detailYear?.hourlyLoadKwh;
  if (
    !detailYear ||
    !detailBattery ||
    !hourly ||
    !pvKwh ||
    !loadKwh ||
    pvKwh.length !== STEPS_PER_NON_LEAP_YEAR_15 ||
    loadKwh.length !== STEPS_PER_NON_LEAP_YEAR_15 ||
    hourly.soc.length !== STEPS_PER_NON_LEAP_YEAR_15
  ) {
    throw new Error(
      "Day-profile simulation did not return a full 15-minute year"
    );
  }

  assertSameYearLedger(mainBattery, detailBattery);

  const loadComponents = params.getLoadComponentsForYear
    ? await params.getLoadComponentsForYear(weatherYear)
    : null;
  if (loadComponents) {
    if (loadComponents.householdKwh.length !== STEPS_PER_NON_LEAP_YEAR_15) {
      throw new Error(
        "Day-profile load components did not return a full 15-minute year"
      );
    }
  }

  let displayedLoadKwh = loadKwh;
  let displayedLoadAnnual = detailYear.loadKwh;
  if (params.addEvToDisplayedLoad && loadComponents?.evKwh) {
    const evKwh = loadComponents.evKwh;
    displayedLoadKwh = loadKwh.map((value, index) => value + (evKwh[index] ?? 0));
    let evSum = 0;
    for (let i = 0; i < evKwh.length; i++) evSum += evKwh[i];
    displayedLoadAnnual += evSum;
  }

  const capacityKwh = params.technicalCapacityKwh;
  const profiles: TechnicalDayProfilesReady = {
    status: "ready",
    note: TECHNICAL_DAY_PROFILE_NOTE,
    units: TECHNICAL_DAY_PROFILE_UNITS,
    weatherYear,
    weatherDatabase: kernel.meta.weatherDatabase,
    pvYieldKwh: mainYear.pvYieldKwh,
    averagePvYieldKwhAnnual: kernel.averagePvYieldKwhAnnual,
    technicalCapacityKwh: capacityKwh,
    batteryModelVersion: detail.batteryModelVersion,
    timeStepHours: TIME_STEP_HOURS_15,
    backupReserveKwh: params.backupReserveKwh,
    ...(loadComponents
      ? {
          loadComponents: {
            heatPumpEnabled: loadComponents.heatPumpKwh !== null,
            evEnabled: loadComponents.evKwh !== null,
          },
        }
      : {}),
    days: {
      summer: sliceDay({
        year: weatherYear,
        ...TECHNICAL_DAY_DATES.summer,
        pvKwh,
        loadKwh: displayedLoadKwh,
        loadComponents,
        hourly,
        capacityKwh,
      }),
      winter: sliceDay({
        year: weatherYear,
        ...TECHNICAL_DAY_DATES.winter,
        pvKwh,
        loadKwh: displayedLoadKwh,
        loadComponents,
        hourly,
        capacityKwh,
      }),
    },
  };
  return {
    profiles,
    series: {
      weatherYear,
      weatherDatabase: kernel.meta.weatherDatabase,
      batteryModelVersion: detail.batteryModelVersion,
      technicalCapacityKwh: capacityKwh,
      timeStepHours: TIME_STEP_HOURS_15,
      backupReserveKwh: params.backupReserveKwh,
      socStartFraction: detailBattery.socStartKwh / capacityKwh,
      householdKwh: loadComponents?.householdKwh ?? null,
      heatPumpKwh: loadComponents?.heatPumpKwh ?? null,
      evKwh: loadComponents?.evKwh ?? null,
      loadKwh: displayedLoadKwh,
      pvKwh,
      batteryChargeKwh: hourly.batteryChargeKwh,
      batteryDischargeKwh: hourly.batteryDischargeKwh,
      soc: hourly.soc,
      gridImportKwh: hourly.gridImportKwh,
      gridExportKwh: hourly.gridExportKwh,
      ledger: {
        pvYieldKwh: detailYear.pvYieldKwh,
        loadKwh: displayedLoadAnnual,
        batteryChargedKwh: detailBattery.batteryChargedKwh,
        batteryDischargedKwh: detailBattery.batteryDischargedKwh,
        gridImportKwh: detailBattery.gridImportKwh,
        gridExportKwh: detailBattery.gridExportKwh,
        energyBalanceErrorKwh: detailBattery.energyBalanceErrorKwh,
        socStartKwh: detailBattery.socStartKwh,
        socEndKwh: detailBattery.socEndKwh,
      },
    },
  };
}

/** Day slices only. The hourly year stays inside {@link captureTechnicalYearDetail}. */
export async function extractTechnicalDayProfiles(
  params: Parameters<typeof captureTechnicalYearDetail>[0]
): Promise<TechnicalDayProfiles> {
  return (await captureTechnicalYearDetail(params)).profiles;
}

/** AC balance of one stored step, including the battery auxiliary draw. */
export function technicalDayStepAuxiliaryKwh(
  timeStepHours: number = TIME_STEP_HOURS_15
): number {
  return ((DEFAULT_BATTERY_SPEC.auxiliaryPowerW ?? 0) / 1000) * timeStepHours;
}
