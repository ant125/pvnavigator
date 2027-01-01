/**
 * Shared SpeicherGrenze scenario preparation (B4 extraction).
 *
 * Moved unchanged from `apps/speicher-physik/src/lib/calculateSpeicherResult.ts`:
 * PV loading (PVGIS or injected), H25 household per weather year, heat-pump
 * component, EV wiring for all three strategies (Standardladen, EV-first
 * PV-surplus with grid-only top-up, storage-first PV-surplus), then the main
 * kernel call. Sizing, day profiles, robustness, solar days, progress
 * mapping, persistence and German UI messages stay in the app.
 *
 * Every consumer (SpeicherGrenze today, Speicherwert later) must use this
 * module so there is one scenario definition and one physics engine.
 */
import {
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  TIME_STEP_HOURS_15,
  type BatterySpec,
  type EvFirstWithoutStorageYear,
  type PhysicalKernelResult,
} from "@pv-core/calculations";
import {
  prepareEvSurplusYear,
  type EvSurplusYearContext,
} from "@ev-profile/loader";
import {
  buildHouseholdLoadForPipeline,
  type HouseholdLoadPipeline,
} from "./householdLoadPipeline";
import {
  mergeHouseholdLoadComponents,
  type LoadComponent,
} from "./load/merge";
import {
  buildHeatPumpLoadComponent,
  type HeatPumpCalculationMeta,
  type HeatPumpDhwService,
  type HeatPumpTechnologyProduction,
} from "./load/resolveHeatPumpLoadComponent";
import {
  preflightEvLoadForYears,
  resolveEnabledEvConfig,
  resolveEvLoadComponentForYear,
  resolveEvSurplusLoadForYear,
  resolveStorageFirstEvAllocation,
  type EvCalculationInput,
  type EvProfileMeta,
} from "./load/resolveEvLoadComponent";
import {
  adaptPvToTimeStep,
  loadHourlyPvByYear,
  simulateMultiYearSpeicherGrenz,
  type SpeicherPvSurfaceUi,
} from "./multiYearSimulation";

type EnabledEvConfig = NonNullable<ReturnType<typeof resolveEnabledEvConfig>>;

export type ScenarioPvSurface = SpeicherPvSurfaceUi;

export type ScenarioStage = "pv" | "load" | "ev";

export type PrepareScenarioInput = {
  annualConsumptionKWh: number;
  pvSystemKwP: number;
  latitude: number;
  longitude: number;
  tiltDeg: number;
  /** UI rooftop azimuth 0–359 (converted to the PVGIS aspect internally). */
  azimuthDeg: number;
  pvSurfaces?: readonly ScenarioPvSurface[] | undefined;
  heatPumpEnabled?: boolean;
  heatPumpConsumptionKWh?: number;
  heatPumpTechnology?: HeatPumpTechnologyProduction;
  heatPumpDhwService?: HeatPumpDhwService;
  ev?: EvCalculationInput;
  years?: readonly number[];
  /** Injected PV (tests). Omit to fetch PVGIS for `latitude`/`longitude`. */
  getPvForYear?: (year: number) => number[] | Promise<number[]>;
  /** H25 variant. Required: a missing token must not silently pick one. */
  householdLoadPipeline: HouseholdLoadPipeline;
  /** PVGIS roof-fetch concurrency, resolved by the caller (env). */
  pvgisRoofFetchConcurrency?: number;
  /** Report-only hook, awaited after PV, load and EV preparation. */
  onStage?: (stage: ScenarioStage) => void | Promise<void>;
};

export type StorageFirstEvRequest = {
  year: number;
  usableCapacityKwh: number | null;
  residualKwh: readonly number[];
};

/**
 * Storage-first PV-surplus allocation per weather year and capacity.
 * `retain` stores the per-(year, capacity) metadata; profiles are kept only
 * after {@link StorageFirstEvAllocator.retainProfiles} (day profiles).
 */
export type StorageFirstEvAllocator = {
  apply: (
    request: StorageFirstEvRequest,
    retain: boolean,
  ) => { surplusKwh: number[]; gridKwh: number[] };
  retainProfiles: () => void;
  /** Key `${year}:${usableCapacityKwh ?? "none"}`. */
  meta: Map<string, EvProfileMeta>;
  profiles: Map<string, number[]>;
};

export function createStorageFirstEvAllocator(
  evConfig: EnabledEvConfig,
): StorageFirstEvAllocator {
  const meta = new Map<string, EvProfileMeta>();
  const profiles = new Map<string, number[]>();
  const surplusYearContext = new Map<number, EvSurplusYearContext>();
  let retainStorageFirstProfiles = false;
  return {
    meta,
    profiles,
    retainProfiles: () => {
      retainStorageFirstProfiles = true;
    },
    apply: (request, retain) => {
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
      if (retain) {
        const key = `${request.year}:${request.usableCapacityKwh ?? "none"}`;
        meta.set(key, resolved.meta);
        if (retainStorageFirstProfiles) {
          profiles.set(key, resolved.profile);
        }
      }
      return {
        surplusKwh: resolved.surplusKwh,
        gridKwh: resolved.gridKwh,
      };
    },
  };
}

/** EV-first EV component and the part of it that only the grid may serve. */
export type EvFirstDispatch = {
  component: LoadComponent;
  gridOnlyKwh: number[];
};

/** EV-first series of every weather year for one battery standby power. */
export type EvFirstPlan = {
  /** Standby power reserved from PV before the car is offered surplus (W). */
  auxiliaryPowerW: number;
  /** Household + heat pump + EV. */
  loadByYear: Record<number, number[]>;
  evComponentByYear: Record<number, LoadComponent>;
  evMetaByYear: Record<number, EvProfileMeta>;
  evGridOnlyByYear: Record<number, number[]>;
};

/** Without a battery system there is no standby demand to reserve PV for. */
const WITHOUT_STORAGE_STANDBY_W = 0;

/** Same reading as the battery simulation (`calculateBatterySimulation`). */
function standbyPowerW(spec: BatterySpec): number {
  return spec.auxiliaryPowerW ?? 0;
}

function auxiliaryKwhPerStep(auxiliaryPowerW: number): number {
  return (auxiliaryPowerW / 1000) * TIME_STEP_HOURS_15;
}

function evFirstSeriesForYear(
  plan: EvFirstPlan,
  year: number,
): { loadKwh: number[]; evGridOnlyKwh: number[] } {
  const loadKwh = plan.loadByYear[year];
  const evGridOnlyKwh = plan.evGridOnlyByYear[year];
  if (!loadKwh || !evGridOnlyKwh) {
    throw new Error(`Missing EV-first plan for year ${year}`);
  }
  return { loadKwh, evGridOnlyKwh };
}

export type PreparedScenario = {
  years: number[];
  latitude: number;
  longitude: number;
  pvSurfaces: ScenarioPvSurface[];
  annualConsumptionKWh: number;
  householdLoadPipeline: HouseholdLoadPipeline;
  evConfig: EnabledEvConfig | null;
  heatPump: { component: LoadComponent; meta: HeatPumpCalculationMeta } | null;
  /** True for PV-Überschussladen (EV-first and storage-first). */
  surplusStrategy: boolean;
  /** True for storage-first PV-surplus (`phaseMode` set). */
  storageFirst: boolean;
  householdByYear: Record<number, number[]>;
  /** Merged household + heat pump (+ EV unless storage-first) per year. */
  loadByYear: Record<number, number[]>;
  evComponentByYear: Record<number, LoadComponent>;
  evMetaByYear: Record<number, EvProfileMeta>;
  /** EV-first PV-surplus only: grid-only top-up per year. */
  evGridOnlyByYear: Record<number, number[]>;
  /** PV series actually used, filled on first read per year. */
  capturedPvByYear: Record<number, number[]>;
  /** Capturing PV reader (fills `capturedPvByYear`). */
  getPvForYear: (year: number) => Promise<number[]>;
  /** Grid-only lookup for the kernel; throws when a year is missing. */
  getEvGridOnlyForYear?: (year: number) => number[];
  /** EV-first: load and grid top-up of the 0 kWh case, for the kernel baseline. */
  getEvFirstWithoutStorageForYear?: (year: number) => EvFirstWithoutStorageYear;
  /**
   * EV-first: EV plan of all years for a battery standby power (memoised).
   * `loadByYear`, `evComponentByYear`, `evMetaByYear` and `evGridOnlyByYear`
   * hold the plan of `DEFAULT_BATTERY_SPEC`; `runScenarioKernel` takes the
   * plan that matches the battery specification it simulates.
   */
  evFirstPlan?: (auxiliaryPowerW: number) => EvFirstPlan;
  /** EV-first surplus dispatch for other inflexible loads (robustness). */
  dispatchEvSurplus?: (args: {
    year: number;
    inflexibleLoadKwh: readonly number[];
    pvKwh: readonly number[];
  }) => EvFirstDispatch & {
    /** The same demand planned without a battery system (0 kWh case). */
    withoutStorage: EvFirstDispatch;
  };
  /** Standardladen / EV-first component per year. */
  getEvForYear?: (year: number) => LoadComponent;
  storageFirstEv: StorageFirstEvAllocator | null;
};

/**
 * Select the heat-pump component once per scenario. The same series is
 * reused for every weather year and for all 27 WPuQ robustness households.
 */
export function resolveProductionHeatPump(params: {
  heatPumpEnabled: boolean | undefined;
  heatPumpConsumptionKWh: number | undefined;
  heatPumpTechnology: HeatPumpTechnologyProduction | undefined;
  heatPumpDhwService: HeatPumpDhwService | undefined;
  year: number;
}): { component: LoadComponent; meta: HeatPumpCalculationMeta } | null {
  if (
    params.heatPumpEnabled !== true ||
    typeof params.heatPumpConsumptionKWh !== "number" ||
    params.heatPumpConsumptionKWh <= 0
  ) {
    return null;
  }

  const result = buildHeatPumpLoadComponent({
    annualElectricalKwh: params.heatPumpConsumptionKWh,
    year: params.year,
    technology: params.heatPumpTechnology,
    dhwService: params.heatPumpDhwService,
  });
  return { component: result.component, meta: result.meta };
}

export function normalizePvSurfacesForSpeicherAction(params: {
  pvSurfaces?: readonly ScenarioPvSurface[] | undefined;
  pvSystemKwP: number;
  tiltDeg: number;
  /** UI rooftop azimuth 0–359 */
  azimuthDeg: number;
}): ScenarioPvSurface[] {
  if (
    params.pvSurfaces &&
    Array.isArray(params.pvSurfaces) &&
    params.pvSurfaces.length > 0
  ) {
    return params.pvSurfaces.map((s) => ({
      systemSizeKwP: s.systemSizeKwP,
      tiltDeg: s.tiltDeg,
      azimuthDeg: s.azimuthDeg,
    }));
  }
  return [
    {
      systemSizeKwP: params.pvSystemKwP,
      tiltDeg: params.tiltDeg,
      azimuthDeg: params.azimuthDeg,
    },
  ];
}

/**
 * Build PV, household, heat-pump and EV series for every weather year.
 * Order of work and failure points are those of the former inline code:
 * EV preflight runs before any PVGIS request.
 */
export async function prepareScenario(
  input: PrepareScenarioInput,
): Promise<PreparedScenario> {
  const pvSurfaces = normalizePvSurfacesForSpeicherAction({
    pvSurfaces: input.pvSurfaces,
    pvSystemKwP: input.pvSystemKwP,
    tiltDeg: input.tiltDeg,
    azimuthDeg: input.azimuthDeg,
  });

  const years = (input.years ?? DEFAULT_MULTI_YEAR_YEARS).slice();
  const onStage = input.onStage;

  const evConfig = resolveEnabledEvConfig(input.ev);
  if (evConfig) {
    preflightEvLoadForYears({ evInput: evConfig, years });
  }

  let getPvForYear = input.getPvForYear;
  if (!getPvForYear) {
    const hourlyByYear = await loadHourlyPvByYear({
      latitude: input.latitude,
      longitude: input.longitude,
      years,
      pvSurfaces,
      concurrency: input.pvgisRoofFetchConcurrency,
    });
    const pv15ByYear: Record<number, number[]> = {};
    for (const year of years) {
      const hourly = hourlyByYear[year];
      if (!hourly) {
        throw new Error(`Missing prefetched PV profile for year ${year}`);
      }
      pv15ByYear[year] = adaptPvToTimeStep(hourly, TIME_STEP_HOURS_15);
    }
    getPvForYear = (year: number) => {
      const profile = pv15ByYear[year];
      if (!profile) {
        throw new Error(`Missing expanded PV profile for year ${year}`);
      }
      return profile;
    };
  }
  const capturedPvByYear: Record<number, number[]> = {};
  const readPvForYear = getPvForYear;
  const capturingGetPvForYear = async (year: number) => {
    const profile = await readPvForYear(year);
    if (!capturedPvByYear[year]) {
      capturedPvByYear[year] = profile;
    }
    return profile;
  };
  await onStage?.("pv");

  const heatPump = resolveProductionHeatPump({
    heatPumpEnabled: input.heatPumpEnabled,
    heatPumpConsumptionKWh: input.heatPumpConsumptionKWh,
    heatPumpTechnology: input.heatPumpTechnology,
    heatPumpDhwService: input.heatPumpDhwService,
    year: years[0] ?? 2019,
  });
  const heatPumpComponent = heatPump?.component ?? null;

  const householdLoadPipeline = input.householdLoadPipeline;
  const householdByYear: Record<number, number[]> = {};
  const loadByYear: Record<number, number[]> = {};
  const evComponentByYear: Record<number, LoadComponent> = {};
  const evMetaByYear: Record<number, EvProfileMeta> = {};
  for (const year of years) {
    const household = buildHouseholdLoadForPipeline({
      annualConsumptionKWh: input.annualConsumptionKWh,
      year,
      pipeline: householdLoadPipeline,
    });
    householdByYear[year] = household;
    const extras: LoadComponent[] = [];
    if (heatPumpComponent) {
      extras.push(heatPumpComponent);
    }
    loadByYear[year] = mergeHouseholdLoadComponents({
      householdProfile: household,
      householdAnnualKwh: input.annualConsumptionKWh,
      extras,
    });
  }
  await onStage?.("load");

  const surplusStrategy = evConfig?.chargingStrategy === "pv-surplus";
  const storageFirst = surplusStrategy && evConfig?.phaseMode != null;
  const evFirst = surplusStrategy && !storageFirst;
  const storageFirstEv =
    storageFirst && evConfig ? createStorageFirstEvAllocator(evConfig) : null;
  const inflexibleByYear: Record<number, number[]> = { ...loadByYear };
  const planEvFirst = (auxiliaryPowerW: number): EvFirstPlan => {
    const plan: EvFirstPlan = {
      auxiliaryPowerW,
      loadByYear: {},
      evComponentByYear: {},
      evMetaByYear: {},
      evGridOnlyByYear: {},
    };
    for (const year of years) {
      const household = householdByYear[year];
      const inflexible = inflexibleByYear[year];
      const pv = capturedPvByYear[year];
      if (!household || !inflexible || !pv) {
        throw new Error(`Missing household or PV profile for year ${year}`);
      }
      const evForYear = resolveEvSurplusLoadForYear({
        evInput: evConfig!,
        year,
        pvKwh: pv,
        inflexibleLoadKwh: inflexible,
        auxiliaryKwhPerStep: auxiliaryKwhPerStep(auxiliaryPowerW),
      });
      plan.evComponentByYear[year] = evForYear.component;
      plan.evMetaByYear[year] = evForYear.meta;
      plan.evGridOnlyByYear[year] = evForYear.gridOnlyKwh;
      const extras: LoadComponent[] = [];
      if (heatPumpComponent) {
        extras.push(heatPumpComponent);
      }
      extras.push(evForYear.component);
      plan.loadByYear[year] = mergeHouseholdLoadComponents({
        householdProfile: household,
        householdAnnualKwh: input.annualConsumptionKWh,
        extras,
      });
    }
    return plan;
  };
  const evFirstPlans = new Map<number, EvFirstPlan>();
  const evFirstPlan = evFirst
    ? (auxiliaryPowerW: number): EvFirstPlan => {
        let plan = evFirstPlans.get(auxiliaryPowerW);
        if (!plan) {
          plan = planEvFirst(auxiliaryPowerW);
          evFirstPlans.set(auxiliaryPowerW, plan);
        }
        return plan;
      }
    : undefined;
  let evGridOnlyByYear: Record<number, number[]> = {};
  if (evFirstPlan) {
    for (const year of years) {
      await capturingGetPvForYear(year);
    }
    const plan = evFirstPlan(standbyPowerW(DEFAULT_BATTERY_SPEC));
    Object.assign(loadByYear, plan.loadByYear);
    Object.assign(evComponentByYear, plan.evComponentByYear);
    Object.assign(evMetaByYear, plan.evMetaByYear);
    evGridOnlyByYear = plan.evGridOnlyByYear;
  } else if (evConfig && !storageFirst) {
    for (const year of years) {
      const household = householdByYear[year];
      if (!household) {
        throw new Error(`Missing household profile for year ${year}`);
      }
      const evForYear = resolveEvLoadComponentForYear({
        evInput: evConfig,
        year,
      });
      evComponentByYear[year] = evForYear.component;
      evMetaByYear[year] = evForYear.meta;
      const extras: LoadComponent[] = [];
      if (heatPumpComponent) {
        extras.push(heatPumpComponent);
      }
      extras.push(evForYear.component);
      loadByYear[year] = mergeHouseholdLoadComponents({
        householdProfile: household,
        householdAnnualKwh: input.annualConsumptionKWh,
        extras,
      });
    }
  }
  if (evConfig) {
    await onStage?.("ev");
  }

  const dispatchEvSurplus: PreparedScenario["dispatchEvSurplus"] = evFirst
    ? (args) => {
        const planFor = (auxiliaryPowerW: number): EvFirstDispatch => {
          const resolved = resolveEvSurplusLoadForYear({
            evInput: evConfig!,
            year: args.year,
            pvKwh: args.pvKwh,
            inflexibleLoadKwh: args.inflexibleLoadKwh,
            auxiliaryKwhPerStep: auxiliaryKwhPerStep(auxiliaryPowerW),
          });
          return {
            component: resolved.component,
            gridOnlyKwh: resolved.gridOnlyKwh,
          };
        };
        return {
          ...planFor(standbyPowerW(DEFAULT_BATTERY_SPEC)),
          withoutStorage: planFor(WITHOUT_STORAGE_STANDBY_W),
        };
      }
    : undefined;

  const getEvForYear = evConfig
    ? (year: number): LoadComponent => {
        const component = evComponentByYear[year];
        if (!component) {
          throw new Error(`Missing EV profile for year ${year}`);
        }
        return component;
      }
    : undefined;

  return {
    years,
    latitude: input.latitude,
    longitude: input.longitude,
    pvSurfaces,
    annualConsumptionKWh: input.annualConsumptionKWh,
    householdLoadPipeline,
    evConfig,
    heatPump,
    surplusStrategy,
    storageFirst,
    householdByYear,
    loadByYear,
    evComponentByYear,
    evMetaByYear,
    evGridOnlyByYear,
    capturedPvByYear,
    getPvForYear: capturingGetPvForYear,
    getEvGridOnlyForYear: evFirst
      ? (year) => {
          const grid = evGridOnlyByYear[year];
          if (!grid) {
            throw new Error(`Missing EV grid top-up for year ${year}`);
          }
          return grid;
        }
      : undefined,
    getEvFirstWithoutStorageForYear: evFirstPlan
      ? (year) => evFirstSeriesForYear(evFirstPlan(WITHOUT_STORAGE_STANDBY_W), year)
      : undefined,
    evFirstPlan,
    dispatchEvSurplus,
    getEvForYear,
    storageFirstEv,
  };
}

export type RunScenarioKernelOptions = {
  /** Default: the 3–30 kWh sweep. */
  batterySizes?: readonly number[];
  /** Default: `DEFAULT_BATTERY_SPEC`. */
  batterySpec?: BatterySpec;
  backupReserveKwh?: number;
  /**
   * Storage-first only: keep per-(year, capacity) metadata (and profiles
   * after `retainProfiles()`). SpeicherGrenze main run: true.
   */
  retainStorageFirst?: boolean;
};

/**
 * Main multi-year kernel run on a prepared scenario (15-minute grid).
 * Identical parameters to the former inline SpeicherGrenze call.
 *
 * EV-first: battery sizes use the EV plan that reserves the standby power of
 * the simulated battery specification; the 0 kWh case uses the plan without
 * any reservation, whatever specification is supplied.
 */
export async function runScenarioKernel(
  scenario: PreparedScenario,
  options: RunScenarioKernelOptions = {},
): Promise<PhysicalKernelResult> {
  const storageFirstEv = scenario.storageFirstEv;
  const retain = options.retainStorageFirst ?? true;
  const evFirst = scenario.evFirstPlan?.(
    standbyPowerW(options.batterySpec ?? DEFAULT_BATTERY_SPEC),
  );
  return simulateMultiYearSpeicherGrenz({
    getLoadForYear: (year) => (evFirst ?? scenario).loadByYear[year],
    getPvForYear: scenario.getPvForYear,
    latitude: scenario.latitude,
    longitude: scenario.longitude,
    pvSurfaces: scenario.pvSurfaces,
    years: scenario.years,
    batterySizes: options.batterySizes,
    ...(options.batterySpec ? { batterySpec: options.batterySpec } : {}),
    backupReserveKwh: options.backupReserveKwh ?? 0,
    includeHourly: false,
    timeStepHours: TIME_STEP_HOURS_15,
    weatherDatabase: DEFAULT_WEATHER_DATABASE,
    getEvGridOnlyForYear: evFirst
      ? (year) => evFirstSeriesForYear(evFirst, year).evGridOnlyKwh
      : undefined,
    getEvFirstWithoutStorageForYear: scenario.getEvFirstWithoutStorageForYear,
    applyStorageFirstEv: storageFirstEv
      ? (request) => storageFirstEv.apply(request, retain)
      : undefined,
  });
}
