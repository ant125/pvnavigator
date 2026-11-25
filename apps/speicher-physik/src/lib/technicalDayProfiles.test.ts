import { describe, expect, it } from "vitest";
import { nonLeapCivilHourIndex } from "../../../../packages/pvgis-adapter";
import {
  calculateBatterySimulation,
  DEFAULT_BATTERY_SPEC,
  runPhysicalKernel,
  STEPS_PER_DAY_15,
  STEPS_PER_HOUR_15,
  STEPS_PER_NON_LEAP_YEAR_15,
  STEPS_PER_NON_LEAP_YEAR_HOURLY,
  TIME_STEP_HOURS_15,
  nonLeapQuarterHourDayStart,
  type PhysicalKernelResult,
} from "../../../../packages/pv-core";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import { mergeHouseholdLoadComponents } from "@/load/merge";
import { buildHeatPumpLoadComponent } from "@/load/resolveHeatPumpLoadComponent";
import { resolveEvLoadComponentForYear } from "@/load/resolveEvLoadComponent";
import { commuterEvInput } from "@/test/evFixtures";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import { deriveRecommendedPlanningSize } from "./speicherRecommendation";
import {
  extractTechnicalDayProfiles,
  selectClosestPvWeatherYear,
  TECHNICAL_DAY_DATES,
  TECHNICAL_DAY_PROFILE_NOTE,
  technicalDayStepAuxiliaryKwh,
  type TechnicalDayInterval,
  type TechnicalDayProfilesReady,
} from "./technicalDayProfiles";

const NON_LEAP_MONTH_LENGTHS = [
  31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
];

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function syntheticPv(scale: number): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const day = Math.floor(i / STEPS_PER_DAY_15);
    const hour = Math.floor((i % STEPS_PER_DAY_15) / 4);
    const season = day >= 120 && day < 250 ? 1 : 0.2;
    out[i] = hour >= 9 && hour < 16 ? 0.4 * season * scale : 0;
  }
  return out;
}

function syntheticLoad(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const hour = Math.floor((i % STEPS_PER_DAY_15) / 4);
    out[i] = hour >= 17 && hour < 22 ? 0.12 : 0.03;
  }
  return out;
}

function kernelFor(params: {
  years: number[];
  scales: Record<number, number>;
  batterySizes: number[];
  load?: number[];
  backupReserveKwh?: number;
}): { kernel: PhysicalKernelResult; load: number[]; pvByYear: Record<number, number[]> } {
  const load = params.load ?? syntheticLoad();
  const pvByYear: Record<number, number[]> = {};
  for (const year of params.years) {
    pvByYear[year] = syntheticPv(params.scales[year] ?? 1);
  }
  const kernel = runPhysicalKernel({
    years: params.years,
    batterySizes: params.batterySizes,
    getLoadForYear: () => load,
    getPvForYear: (year) => pvByYear[year],
    timeStepHours: TIME_STEP_HOURS_15,
    backupReserveKwh: params.backupReserveKwh ?? 0,
    weatherDatabase: "PVGIS-SARAH2",
  });
  return { kernel, load, pvByYear };
}

function readyOf(
  profiles: Awaited<ReturnType<typeof extractTechnicalDayProfiles>>
): TechnicalDayProfilesReady {
  expect(profiles.status).toBe("ready");
  if (profiles.status !== "ready") {
    throw new Error(profiles.reason);
  }
  return profiles;
}

describe("selectClosestPvWeatherYear", () => {
  it("picks the earlier year when the distance to the mean is equal", () => {
    expect(
      selectClosestPvWeatherYear(
        [
          { year: 2018, pvYieldKwh: 1100 },
          { year: 2010, pvYieldKwh: 900 },
        ],
        1000
      )
    ).toBe(2010);
  });

  it("picks the closer year even when it is later", () => {
    expect(
      selectClosestPvWeatherYear(
        [
          { year: 2008, pvYieldKwh: 800 },
          { year: 2017, pvYieldKwh: 1010 },
        ],
        1000
      )
    ).toBe(2017);
  });
});

describe("technical day profile grid", () => {
  it("matches the PVGIS civil-day index for every non-leap day", () => {
    for (let month = 1; month <= 12; month++) {
      for (let day = 1; day <= NON_LEAP_MONTH_LENGTHS[month - 1]; day++) {
        expect(nonLeapQuarterHourDayStart(month, day)).toBe(
          nonLeapCivilHourIndex(month, day, 0) * STEPS_PER_HOUR_15
        );
      }
    }
  });

  it("places 20 June and 20 December on 96-step days", () => {
    expect(nonLeapQuarterHourDayStart(6, 20)).toBe(16320);
    expect(nonLeapQuarterHourDayStart(12, 20)).toBe(33888);
    expect(TECHNICAL_DAY_DATES.summer).toMatchObject({ month: 6, day: 20 });
    expect(TECHNICAL_DAY_DATES.winter).toMatchObject({ month: 12, day: 20 });
  });
});

describe("extractTechnicalDayProfiles", () => {
  const years = [2012, 2014, 2016];
  const scales = { 2012: 0.7, 2014: 1, 2016: 1.4 };
  const built = kernelFor({
    years,
    scales,
    batterySizes: [5, 10, 15],
    backupReserveKwh: 1.5,
  });

  async function extractAt(technicalCapacityKwh: number) {
    return extractTechnicalDayProfiles({
      kernel: built.kernel,
      technicalCapacityKwh,
      backupReserveKwh: 1.5,
      latitude: 48.14,
      longitude: 11.58,
      getLoadForYear: () => built.load,
      getPvForYear: (year) => built.pvByYear[year],
    });
  }

  it("slices both days from the technical capacity of one weather year", async () => {
    const started = performance.now();
    const profiles = readyOf(await extractAt(10));
    const extraMs = performance.now() - started;
    const snapshotBytes = Buffer.byteLength(JSON.stringify(profiles));

    expect(profiles.weatherYear).toBe(2014);
    expect(profiles.weatherDatabase).toBe("PVGIS-SARAH2");
    expect(profiles.technicalCapacityKwh).toBe(10);
    expect(profiles.technicalCapacityKwh).not.toBe(
      deriveRecommendedPlanningSize(10)
    );
    expect(profiles.note).toBe(TECHNICAL_DAY_PROFILE_NOTE);
    expect(profiles.days.summer.date).toBe("2014-06-20");
    expect(profiles.days.winter.date).toBe("2014-12-20");
    expect(profiles.days.summer.intervals).toHaveLength(96);
    expect(profiles.days.winter.intervals).toHaveLength(96);
    expect(profiles.days.summer.yearIndexStart).toBe(16320);
    expect(profiles.days.winter.yearIndexStart).toBe(33888);
    expect(profiles.pvYieldKwh).toBeCloseTo(sum(built.pvByYear[2014]), 8);
    expect(profiles.averagePvYieldKwhAnnual).toBe(
      built.kernel.averagePvYieldKwhAnnual
    );
    expect(profiles.pvYieldKwh).not.toBe(profiles.averagePvYieldKwhAnnual);

    const full = calculateBatterySimulation(
      built.load,
      built.pvByYear[2014],
      10,
      DEFAULT_BATTERY_SPEC,
      1.5,
      { includeHourly: true, timeStepHours: TIME_STEP_HOURS_15 }
    );
    const auxiliary = technicalDayStepAuxiliaryKwh();
    for (const day of [profiles.days.summer, profiles.days.winter]) {
      expect(day.socStartKwh).toBe(
        full.socHourly[day.yearIndexStart - 1] * 10
      );
      day.intervals.forEach((step, index) => {
        const yearIndex = day.yearIndexStart + index;
        expect(step).toMatchObject({
          index,
          yearIndex,
          pvKwh: built.pvByYear[2014][yearIndex],
          loadKwh: built.load[yearIndex],
          batteryChargeKwh: full.hourlyChargeKwh![yearIndex],
          batteryDischargeKwh: full.hourlyDischargeKwh![yearIndex],
          soc: full.socHourly[yearIndex],
          gridImportKwh: full.hourlyGridImportKwh![yearIndex],
          gridExportKwh: full.hourlyGridExportKwh![yearIndex],
        });
        expect(acBalance(step, auxiliary)).toBeCloseTo(0, 8);
      });
    }
    expect(profiles.days.summer.socStartKwh).toBeGreaterThan(5);
    const summerStart = profiles.days.summer.yearIndexStart;
    const restarted = calculateBatterySimulation(
      built.load.slice(summerStart, summerStart + 96),
      built.pvByYear[2014].slice(summerStart, summerStart + 96),
      10,
      DEFAULT_BATTERY_SPEC,
      1.5,
      { includeHourly: true, timeStepHours: TIME_STEP_HOURS_15 }
    );
    expect(restarted.socHourly[0]).not.toBeCloseTo(
      profiles.days.summer.intervals[0].soc,
      2
    );

    expect(extraMs).toBeLessThan(2_000);
    expect(snapshotBytes).toBeLessThan(80_000);
    expect(longestArray(profiles)).toBe(96);
  });

  it("does not replace a capacity that was not simulated", async () => {
    const refused = await extractTechnicalDayProfiles({
      kernel: built.kernel,
      technicalCapacityKwh: deriveRecommendedPlanningSize(10),
      backupReserveKwh: 1.5,
      latitude: 48.14,
      longitude: 11.58,
      getLoadForYear: () => {
        throw new Error("must not simulate a substitute capacity");
      },
      getPvForYear: () => {
        throw new Error("must not simulate a substitute capacity");
      },
    });
    expect(refused).toMatchObject({
      status: "unavailable",
      reason: "technical-capacity-not-in-simulation",
      technicalCapacityKwh: deriveRecommendedPlanningSize(10),
      simulatedBatterySizesKwh: [5, 10, 15],
    });

    const zero = await extractAt(0);
    expect(zero).toMatchObject({
      status: "unavailable",
      reason: "technical-capacity-not-in-simulation",
      technicalCapacityKwh: 0,
    });
    const missing = await extractAt(Number.NaN);
    expect(missing).toMatchObject({
      status: "unavailable",
      reason: "technical-capacity-missing",
      technicalCapacityKwh: null,
    });
  });

  it("leaves the main kernel result unchanged", async () => {
    const before = JSON.stringify(built.kernel);
    await extractAt(10);
    expect(JSON.stringify(built.kernel)).toBe(before);
    expect(built.kernel.meta.includeHourly).toBe(false);
  });

  it("keeps heat pump and home EV charging inside the day load", async () => {
    const year = 2019;
    const household = createUserLoadProfile15MinForYear(4000, year);
    const heatPump = buildHeatPumpLoadComponent({
      annualElectricalKwh: 2500,
      year,
      technology: "luftwasser",
      dhwService: "space_heat_and_dhw",
    });
    const ev = resolveEvLoadComponentForYear({
      evInput: commuterEvInput(),
      year,
    });
    const merged = mergeHouseholdLoadComponents({
      householdProfile: household,
      householdAnnualKwh: 4000,
      extras: [heatPump.component, ev.component],
    });
    const pv = syntheticPv(1);
    const kernel = runPhysicalKernel({
      years: [year],
      batterySizes: [8],
      getLoadForYear: () => merged,
      getPvForYear: () => pv,
      timeStepHours: TIME_STEP_HOURS_15,
      weatherDatabase: "PVGIS-SARAH2",
    });
    const profiles = readyOf(
      await extractTechnicalDayProfiles({
        kernel,
        technicalCapacityKwh: 8,
        backupReserveKwh: 0,
        latitude: 48.14,
        longitude: 11.58,
        getLoadForYear: () => merged,
        getPvForYear: () => pv,
        getLoadComponentsForYear: () => ({
          householdKwh: household,
          heatPumpKwh: heatPump.component.profile,
          evKwh: ev.component.profile,
        }),
      })
    );
    expect(profiles.loadComponents).toEqual({
      heatPumpEnabled: true,
      evEnabled: true,
    });
    for (const day of [profiles.days.summer, profiles.days.winter]) {
      const householdDay = sum(
        household.slice(day.yearIndexStart, day.yearIndexStart + 96)
      );
      const storedDay = sum(day.intervals.map((step) => step.loadKwh));
      expect(storedDay).toBeCloseTo(
        sum(merged.slice(day.yearIndexStart, day.yearIndexStart + 96)),
        8
      );
      expect(storedDay).toBeGreaterThan(householdDay + 0.05);
      for (const step of day.intervals) {
        expect(step.householdLoadKwh).toBe(
          household[step.yearIndex]
        );
        expect(step.heatPumpLoadKwh).toBe(
          heatPump.component.profile[step.yearIndex]
        );
        expect(step.evLoadKwh).toBe(ev.component.profile[step.yearIndex]);
        expect(
          (step.householdLoadKwh ?? 0) +
            (step.heatPumpLoadKwh ?? 0) +
            (step.evLoadKwh ?? 0)
        ).toBeCloseTo(step.loadKwh, 8);
      }
    }
  });

  it("stores zero heat-pump and EV energies when those loads are inactive", async () => {
    const year = 2014;
    const household = createUserLoadProfile15MinForYear(3500, year);
    const pv = syntheticPv(1);
    const kernel = runPhysicalKernel({
      years: [year],
      batterySizes: [5],
      getLoadForYear: () => household,
      getPvForYear: () => pv,
      timeStepHours: TIME_STEP_HOURS_15,
      weatherDatabase: "PVGIS-SARAH2",
    });
    const profiles = readyOf(
      await extractTechnicalDayProfiles({
        kernel,
        technicalCapacityKwh: 5,
        backupReserveKwh: 0,
        latitude: 48.14,
        longitude: 11.58,
        getLoadForYear: () => household,
        getPvForYear: () => pv,
        getLoadComponentsForYear: () => ({
          householdKwh: household,
          heatPumpKwh: null,
          evKwh: null,
        }),
      })
    );
    expect(profiles.loadComponents).toEqual({
      heatPumpEnabled: false,
      evEnabled: false,
    });
    for (const step of profiles.days.summer.intervals) {
      expect(step.householdLoadKwh).toBe(household[step.yearIndex]);
      expect(step.heatPumpLoadKwh).toBe(0);
      expect(step.evLoadKwh).toBe(0);
      expect(step.householdLoadKwh).toBeCloseTo(step.loadKwh, 8);
    }
  });

  it("refuses an hourly kernel instead of inventing quarter-hours", async () => {
    const hourly = new Array<number>(STEPS_PER_NON_LEAP_YEAR_HOURLY).fill(0.2);
    const kernel = runPhysicalKernel({
      years: [2014],
      batterySizes: [5],
      getLoadForYear: () => hourly,
      getPvForYear: () => hourly,
      timeStepHours: 1,
      weatherDatabase: "PVGIS-SARAH2",
    });
    const profiles = await extractTechnicalDayProfiles({
      kernel,
      technicalCapacityKwh: 5,
      backupReserveKwh: 0,
      latitude: 48.14,
      longitude: 11.58,
      getLoadForYear: () => {
        throw new Error("must not expand an hourly kernel");
      },
      getPvForYear: () => {
        throw new Error("must not expand an hourly kernel");
      },
    });
    expect(profiles).toMatchObject({
      status: "unavailable",
      reason: "unsupported-time-step",
    });
  });
});

describe("calculateSpeicherResult day profiles", () => {
  it(
    "keeps the multi-year result and attaches one technical-capacity year",
    async () => {
      const pv = syntheticPv(4);
      const result = await calculateSpeicherResult({
        annualConsumptionKWh: 4000,
        pvSystemKwP: 8,
        latitude: 48.14,
        longitude: 11.58,
        tiltDeg: 35,
        azimuthDeg: 180,
        heatPumpEnabled: true,
        heatPumpConsumptionKWh: 2200,
        heatPumpTechnology: "luftwasser",
        heatPumpDhwService: "space_heat_and_dhw",
        ev: commuterEvInput(),
        backupReserveKwh: 0,
        getPvForYear: () => pv,
        years: [2014, 2016],
        batterySizes: Array.from({ length: 12 }, (_, index) => index + 5),
      });

      const profiles = readyOf(result.dayProfiles);
      expect(profiles.weatherYear).toBe(2014);
      expect(profiles.days.summer.date.startsWith("2014-")).toBe(true);
      expect(profiles.days.winter.date.startsWith("2014-")).toBe(true);
      expect(profiles.technicalCapacityKwh).toBe(
        deriveRecommendedPlanningSize(result.robustness.bdewTechnicalSizeKwh)
      );
      expect(result.speicherGrenz.batterySizes).toContain(
        profiles.technicalCapacityKwh
      );
      expect(result.speicherGrenz).not.toHaveProperty("dayProfiles");
      expect(result.speicherGrenz.averagePvYieldKwhAnnual).toBeCloseTo(
        sum(pv),
        6
      );
      expect(profiles.pvYieldKwh).toBeCloseTo(sum(pv), 6);
      expect(profiles.averagePvYieldKwhAnnual).toBe(
        result.speicherGrenz.averagePvYieldKwhAnnual
      );
      expect(result.robustness.cohortSize).toBe(27);
      expect(result.wasserWasserRobustness).toBeNull();

      const household = createUserLoadProfile15MinForYear(4000, 2014, {
        dynamisierungApplied: true,
      });
      expect(profiles.loadComponents).toEqual({
        heatPumpEnabled: true,
        evEnabled: true,
      });
      for (const day of [profiles.days.summer, profiles.days.winter]) {
        expect(day.intervals).toHaveLength(96);
        expect(
          sum(day.intervals.map((step) => step.loadKwh))
        ).toBeGreaterThan(
          sum(household.slice(day.yearIndexStart, day.yearIndexStart + 96))
        );
        for (const step of day.intervals) {
          expect(typeof step.householdLoadKwh).toBe("number");
          expect(typeof step.heatPumpLoadKwh).toBe("number");
          expect(typeof step.evLoadKwh).toBe("number");
          expect(
            (step.householdLoadKwh ?? 0) +
              (step.heatPumpLoadKwh ?? 0) +
              (step.evLoadKwh ?? 0)
          ).toBeCloseTo(step.loadKwh, 8);
        }
      }

      expect(result.yearSeries?.weatherYear).toBe(profiles.weatherYear);
      expect(result.yearSeries?.technicalCapacityKwh).toBe(
        profiles.technicalCapacityKwh
      );
      expect(result.yearSeries?.pvKwh).toHaveLength(35040);
      for (const day of [profiles.days.summer, profiles.days.winter]) {
        const series = result.yearSeries;
        if (!series) throw new Error("year series missing");
        for (const step of day.intervals) {
          expect(Object.is(series.pvKwh[step.yearIndex], step.pvKwh)).toBe(true);
          expect(Object.is(series.loadKwh[step.yearIndex], step.loadKwh)).toBe(
            true
          );
          expect(Object.is(series.soc[step.yearIndex], step.soc)).toBe(true);
        }
      }
    },
    180_000
  );
});

function acBalance(step: TechnicalDayInterval, auxiliaryKwh: number): number {
  return (
    step.pvKwh +
    step.gridImportKwh +
    step.batteryDischargeKwh -
    (step.loadKwh + auxiliaryKwh + step.batteryChargeKwh + step.gridExportKwh)
  );
}

function longestArray(value: unknown): number {
  if (Array.isArray(value)) {
    return Math.max(value.length, ...value.map((item) => longestArray(item)));
  }
  if (value && typeof value === "object") {
    return Math.max(
      0,
      ...Object.values(value).map((item) => longestArray(item))
    );
  }
  return 0;
}
