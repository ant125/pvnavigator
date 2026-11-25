import { describe, expect, it } from "vitest";
import {
  BATTERY_MODEL_VERSION,
  TIME_STEP_HOURS_15,
  calculateEigenverbrauch,
  expandHourlyEnergyToQuarterHours,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "./index";
import {
  CAPACITY_SWEEP_ID,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  DEFAULT_WEATHER_DATABASE,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
  findKernelYear,
  findKernelYearBattery,
  runPhysicalKernel,
} from "./physicalKernel";

const HOURS = 8760;

describe("production capacity sweep", () => {
  it("investigates every integer usable capacity from 3 to 30 kWh", () => {
    expect(CAPACITY_SWEEP_ID).toBe("usable-kwh-3-30-v1");
    expect(DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH).toEqual(
      Array.from({ length: 28 }, (_, index) => index + 3),
    );
  });
});

function loadForYear(year: number): number[] {
  void year;
  const out = new Array<number>(HOURS);
  for (let h = 0; h < HOURS; h++) {
    const hourOfDay = h % 24;
    if (hourOfDay >= 10 && hourOfDay < 16) out[h] = 1.0;
    else if (hourOfDay >= 18 || hourOfDay < 6) out[h] = 0.8;
    else out[h] = 0.3;
  }
  return out;
}

function pvForYear(year: number): number[] {
  const midday = year === 2018 ? 2.0 : 0.5;
  const out = new Array<number>(HOURS);
  for (let h = 0; h < HOURS; h++) {
    const hourOfDay = h % 24;
    out[h] = hourOfDay >= 10 && hourOfDay < 16 ? midday : 0;
  }
  return out;
}

describe("runPhysicalKernel", () => {
  it("A: accepts 35040 arrays at dt=0.25", () => {
    const qhLoad = expandHourlyEnergyToQuarterHours(loadForYear(2018));
    const qhPv = expandHourlyEnergyToQuarterHours(pvForYear(2018));
    const kernel = runPhysicalKernel({
      years: [2018],
      batterySizes: [5],
      getLoadForYear: () => qhLoad,
      getPvForYear: () => qhPv,
      timeStepHours: TIME_STEP_HOURS_15,
    });
    expect(kernel.meta.timeStepHours).toBe(0.25);
    expect(kernel.meta.timeStepMinutes).toBe(15);
    expect(kernel.meta.stepsPerYear).toBe(STEPS_PER_NON_LEAP_YEAR_15);
    expect(kernel.years[0].loadKwh).toBeCloseTo(
      loadForYear(2018).reduce((a, b) => a + b, 0),
      8
    );
  });

  it("B: rejects 35040 + dt=1 and 8760 + dt=0.25", () => {
    const qh = new Array(STEPS_PER_NON_LEAP_YEAR_15).fill(0.1);
    const hourly = new Array(HOURS).fill(0.1);
    expect(() =>
      runPhysicalKernel({
        years: [2018],
        batterySizes: [5],
        getLoadForYear: () => qh,
        getPvForYear: () => qh,
        timeStepHours: 1,
      })
    ).toThrow(/35040/);
    expect(() =>
      runPhysicalKernel({
        years: [2018],
        batterySizes: [5],
        getLoadForYear: () => hourly,
        getPvForYear: () => hourly,
        timeStepHours: TIME_STEP_HOURS_15,
      })
    ).toThrow(/8760/);
  });

  it("defaults meta timestep to 1 h / 8760 when omitted", () => {
    const kernel = runPhysicalKernel({
      years: [2018],
      batterySizes: [5],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
    });
    expect(kernel.meta.timeStepHours).toBe(1);
    expect(kernel.meta.timeStepMinutes).toBe(60);
    expect(kernel.meta.stepsPerYear).toBe(HOURS);
  });

  it("keeps a full yearly ledger for every weather year × battery size", () => {
    const years = [...DEFAULT_MULTI_YEAR_YEARS];
    const batterySizes = [5, 6];
    const kernel = runPhysicalKernel({
      years,
      batterySizes,
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
      createdAt: "2026-08-29T00:00:00.000Z",
    });

    expect(kernel.years).toHaveLength(15);
    expect(kernel.years.map((y) => y.year)).toEqual(years);
    expect(kernel.meta.modelVersion).toBe(BATTERY_MODEL_VERSION);
    expect(kernel.meta.kernelSchemaVersion).toBe(PHYSICAL_KERNEL_SCHEMA_VERSION);
    expect(kernel.meta.weatherDatabase).toBe(DEFAULT_WEATHER_DATABASE);
    expect(kernel.meta.weatherPeriod).toEqual({
      startYear: 2006,
      endYear: 2020,
    });
    expect(kernel.meta.createdAt).toBe("2026-08-29T00:00:00.000Z");
    expect(kernel.meta.includeHourly).toBe(false);
    expect(kernel.meta.hourlyBatterySizes).toEqual([]);

    for (const y of years) {
      const yearRow = findKernelYear(kernel, y);
      expect(yearRow).toBeDefined();
      expect(yearRow!.batteries).toHaveLength(2);
      expect(yearRow!.hourlyPvKwh).toBeUndefined();
      expect(yearRow!.hourlyLoadKwh).toBeUndefined();
      for (const size of batterySizes) {
        const b = findKernelYearBattery(yearRow!, size);
        expect(b).toBeDefined();
        expect(b!.selfConsumptionWithStorageKwh).toBe(kernel.yearly[y][size]);
        expect(b!.hourly).toBeUndefined();
        expect(b!.gridImportKwh).toBeCloseTo(
          b!.gridToHouseholdKwh + b!.gridToAuxiliaryKwh,
          12
        );
        expect(b!.batteryLossesKwh).toBeCloseTo(
          b!.chargeLossKwh + b!.dischargeLossKwh + b!.selfDischargeLossKwh,
          12
        );
      }
    }
  });

  it("averages equal the arithmetic mean of retained yearly results", () => {
    const years = [...DEFAULT_MULTI_YEAR_YEARS];
    const kernel = runPhysicalKernel({
      years,
      batterySizes: [5],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
    });

    const mean = (pick: (year: number) => number) =>
      years.reduce((s, y) => s + pick(y), 0) / years.length;

    expect(kernel.average[5]).toBeCloseTo(
      mean((y) => kernel.yearly[y][5]),
      12
    );
    expect(kernel.averageSelfConsumptionWithoutStorageKwh).toBeCloseTo(
      mean(
        (y) =>
          findKernelYear(kernel, y)!.selfConsumptionWithoutStorageKwh
      ),
      12
    );
    expect(kernel.averagePvYieldKwhAnnual).toBeCloseTo(
      mean((y) => findKernelYear(kernel, y)!.pvYieldKwh),
      12
    );
    expect(kernel.averageLoadKwhAnnual).toBeCloseTo(
      mean((y) => findKernelYear(kernel, y)!.loadKwh),
      12
    );
    expect(kernel.averageBatteryChargedKwh[5]).toBeCloseTo(
      mean(
        (y) =>
          findKernelYearBattery(findKernelYear(kernel, y)!, 5)!
            .batteryChargedKwh
      ),
      12
    );
  });

  it("JSON round-trips without hourly arrays when includeHourly is false", () => {
    const kernel = runPhysicalKernel({
      years: [2016, 2017],
      batterySizes: [5],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
      createdAt: "2026-08-29T00:00:00.000Z",
    });
    const parsed = JSON.parse(JSON.stringify(kernel)) as typeof kernel;
    expect(parsed.meta.modelVersion).toBe(BATTERY_MODEL_VERSION);
    expect(parsed.years).toHaveLength(2);
    expect(JSON.stringify(parsed).includes("hourlyPvKwh")).toBe(false);
    expect(JSON.stringify(parsed).includes("hourlyChargeKwh")).toBe(false);
    expect(parsed.years[0].batteries[0].hourly).toBeUndefined();
  });

  it("stores PV and load once per year when includeHourly is true", () => {
    const kernel = runPhysicalKernel({
      years: [2016],
      batterySizes: [5, 6],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
      includeHourly: true,
    });
    const yearRow = kernel.years[0];
    expect(yearRow.hourlyPvKwh).toHaveLength(HOURS);
    expect(yearRow.hourlyLoadKwh).toHaveLength(HOURS);
    expect(yearRow.hourlyPvKwh).toEqual(pvForYear(2016));
    expect(calculateEigenverbrauch(yearRow.hourlyLoadKwh!, yearRow.hourlyPvKwh!)).toBe(
      yearRow.selfConsumptionWithoutStorageKwh
    );
    for (const b of yearRow.batteries) {
      expect(b.hourly?.soc).toHaveLength(HOURS);
      expect(b.hourly?.batteryChargeKwh).toHaveLength(HOURS);
      expect(b.hourly?.batteryDischargeKwh).toHaveLength(HOURS);
      expect(b.hourly?.gridImportKwh).toHaveLength(HOURS);
      expect(b.hourly?.gridExportKwh).toHaveLength(HOURS);
    }
    expect(kernel.meta.hourlyBatterySizes).toEqual([5, 6]);
  });

  it("hourlyBatterySizes collects battery hourly only for selected sizes", () => {
    const kernel = runPhysicalKernel({
      years: [2016],
      batterySizes: [5, 6, 7],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
      includeHourly: true,
      hourlyBatterySizes: [6],
    });
    const yearRow = kernel.years[0];
    expect(yearRow.hourlyPvKwh).toHaveLength(HOURS);
    expect(findKernelYearBattery(yearRow, 5)!.hourly).toBeUndefined();
    expect(findKernelYearBattery(yearRow, 6)!.hourly?.soc).toHaveLength(HOURS);
    expect(findKernelYearBattery(yearRow, 7)!.hourly).toBeUndefined();
    expect(kernel.meta.hourlyBatterySizes).toEqual([6]);
  });

  it("explicit timeStepHours: 1 matches omitted default aggregates", () => {
    const omitted = runPhysicalKernel({
      years: [2016, 2018],
      batterySizes: [5],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
    });
    const explicit = runPhysicalKernel({
      years: [2016, 2018],
      batterySizes: [5],
      getLoadForYear: loadForYear,
      getPvForYear: pvForYear,
      timeStepHours: 1,
    });
    expect(explicit.average[5]).toBe(omitted.average[5]);
    expect(explicit.averageBatteryChargedKwh[5]).toBe(
      omitted.averageBatteryChargedKwh[5]
    );
    expect(explicit.averageSelfDischargeLossKwh[5]).toBe(
      omitted.averageSelfDischargeLossKwh[5]
    );
    expect(explicit.averageAuxiliaryConsumptionKwh[5]).toBe(
      omitted.averageAuxiliaryConsumptionKwh[5]
    );
    expect(explicit.averageEnergyBalanceErrorKwh[5]).toBe(
      omitted.averageEnergyBalanceErrorKwh[5]
    );
  });

  it("C/D: annual energy identities hold on the quarter-hour grid", () => {
    const qhLoad = expandHourlyEnergyToQuarterHours(loadForYear(2018));
    const qhPv = expandHourlyEnergyToQuarterHours(pvForYear(2018));
    const kernel = runPhysicalKernel({
      years: [2018],
      batterySizes: [10],
      getLoadForYear: () => qhLoad,
      getPvForYear: () => qhPv,
      timeStepHours: TIME_STEP_HOURS_15,
    });
    const y = kernel.years[0];
    const b = y.batteries[0];
    expect(y.loadKwh).toBeCloseTo(
      qhLoad.reduce((a, v) => a + v, 0),
      8
    );
    expect(y.pvYieldKwh).toBeCloseTo(
      qhPv.reduce((a, v) => a + v, 0),
      8
    );
    expect(
      Math.abs(
        y.loadKwh -
          (b.directPvToHouseholdKwh +
            b.batteryToHouseholdKwh +
            b.gridToHouseholdKwh)
      )
    ).toBeLessThan(1e-8);
    expect(Math.abs(b.energyBalanceErrorKwh)).toBeLessThan(1e-6);
  });

  it("E/F: SoC is sequential across 35040 steps and does not carry between years", () => {
    const qhLoad = expandHourlyEnergyToQuarterHours(loadForYear(2016));
    const qhPv2016 = expandHourlyEnergyToQuarterHours(pvForYear(2016));
    const qhPv2018 = expandHourlyEnergyToQuarterHours(pvForYear(2018));
    const kernel = runPhysicalKernel({
      years: [2016, 2018],
      batterySizes: [8],
      getLoadForYear: () => qhLoad,
      getPvForYear: (year) => (year === 2018 ? qhPv2018 : qhPv2016),
      timeStepHours: TIME_STEP_HOURS_15,
      includeHourly: true,
      hourlyBatterySizes: [8],
    });
    for (const y of kernel.years) {
      const soc = findKernelYearBattery(y, 8)!.hourly!.soc;
      expect(soc).toHaveLength(STEPS_PER_NON_LEAP_YEAR_15);
      let minSoc = 1;
      let maxSoc = 0;
      for (let i = 0; i < soc.length; i++) {
        if (soc[i] < minSoc) minSoc = soc[i];
        if (soc[i] > maxSoc) maxSoc = soc[i];
      }
      expect(minSoc).toBeGreaterThanOrEqual(0);
      expect(maxSoc).toBeLessThanOrEqual(1);
      expect(y.batteries[0].socStartKwh).toBe(0);
    }
    expect(kernel.years[0].batteries[0].socStartKwh).toBe(
      kernel.years[1].batteries[0].socStartKwh
    );
  });

  it("G: 15-year aggregation on dt=0.25 is the arithmetic mean of yearly EV", () => {
    const years = [...DEFAULT_MULTI_YEAR_YEARS];
    const kernel = runPhysicalKernel({
      years,
      batterySizes: [5],
      getLoadForYear: (year) =>
        expandHourlyEnergyToQuarterHours(loadForYear(year)),
      getPvForYear: (year) => expandHourlyEnergyToQuarterHours(pvForYear(year)),
      timeStepHours: TIME_STEP_HOURS_15,
    });
    const mean = years.reduce((s, y) => s + kernel.yearly[y][5], 0) / years.length;
    expect(kernel.average[5]).toBeCloseTo(mean, 12);
    expect(kernel.years).toHaveLength(15);
  });

  it("H: includeHourly false keeps the compact payload (no 35040 series)", () => {
    const kernel = runPhysicalKernel({
      years: [2018],
      batterySizes: [5],
      getLoadForYear: () => expandHourlyEnergyToQuarterHours(loadForYear(2018)),
      getPvForYear: () => expandHourlyEnergyToQuarterHours(pvForYear(2018)),
      timeStepHours: TIME_STEP_HOURS_15,
    });
    expect(kernel.meta.includeHourly).toBe(false);
    expect(JSON.stringify(kernel).includes("hourlyPvKwh")).toBe(false);
    expect(kernel.years[0].hourlyPvKwh).toBeUndefined();
    expect(kernel.years[0].batteries[0].hourly).toBeUndefined();
  });
});
