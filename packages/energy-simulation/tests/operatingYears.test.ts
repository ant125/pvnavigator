import { describe, expect, it } from "vitest";
import {
  DEFAULT_BATTERY_SPEC,
  DEFAULT_MULTI_YEAR_YEARS,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "@pv-core/calculations";
import {
  DEFAULT_OPERATING_YEARS,
  METER_BALANCE_TOLERANCE_KWH,
  OperatingYearSimulationError,
  USABLE_CAPACITY_CONSTANT_100_VERIFICATION,
  USABLE_CAPACITY_LINEAR_100_80_70_V1,
  prepareScenario,
  runScenarioKernel,
  simulateOperatingYears,
  type OperatingYearCapacityResult,
  type OperatingYearSimulationResult,
} from "../src/index";
import { EV_MODES, scenarioInput, yieldToEventLoop } from "./fixtures";

const onProgress = () => yieldToEventLoop();

function row(
  result: OperatingYearSimulationResult,
  nominal: number,
  operatingYear: number,
): OperatingYearCapacityResult {
  const found = result.results.find(
    (r) => r.nominalCapacityKwh === nominal && r.operatingYear === operatingYear,
  );
  if (!found) throw new Error(`missing row ${nominal}/${operatingYear}`);
  return found;
}

describe("capacity curve usable-capacity-linear-100-80-70-v1", () => {
  it("samples the operating year at mid-year", () => {
    const s = USABLE_CAPACITY_LINEAR_100_80_70_V1.stateOfHealth;
    expect(USABLE_CAPACITY_LINEAR_100_80_70_V1.sampling).toBe("mid-year");
    expect(s(1)).toBeCloseTo(0.99, 12);
    expect(s(10)).toBeCloseTo(0.81, 12);
    expect(s(15)).toBeCloseTo(0.71, 12);
    expect(DEFAULT_OPERATING_YEARS).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });
});

describe("simulateOperatingYears: meter balance and demand", () => {
  for (const [mode, evInput] of Object.entries(EV_MODES)) {
    it(
      `${mode}: every (C, t, w) row closes the meter balance; demand is fixed`,
      async () => {
        const scenario = await prepareScenario(scenarioInput({ ev: evInput }));
        const result = await simulateOperatingYears(scenario, {
          nominalCapacitiesKwh: [3, 5, 6, 12],
          operatingYears: [1, 10, 15],
          backupReserveKwh: 1,
          onProgress,
        });
        expect(result.results).toHaveLength(4 * 3);
        expect(result.weatherYears).toEqual([2018, 2019]);
        expect(result.capacityCurveId).toBe("usable-capacity-linear-100-80-70-v1");

        for (const r of result.results) {
          expect(r.weatherYears).toHaveLength(2);
          r.weatherYears.forEach((w, i) => {
            const base = result.baseline.weatherYears[i];
            // pv + import = load + evHome + aux + losses + ΔSoC + export
            const residual =
              w.pvKwh +
              w.gridImportKwh -
              (w.loadKwh + w.evHomeKwh + w.auxiliaryKwh + w.batteryLossesKwh + w.socDeltaKwh + w.gridExportKwh);
            expect(Math.abs(residual)).toBeLessThanOrEqual(METER_BALANCE_TOLERANCE_KWH);
            expect(w.meterBalanceErrorKwh).toBe(residual);
            // Baseline: pv + import_0 = load + evHome_0 + export_0.
            expect(base.pvKwh + base.gridImportKwh).toBeCloseTo(
              base.loadKwh + base.evHomeKwh + base.gridExportKwh,
              9,
            );
            expect(w.avoidedImportKwh).toBe(base.gridImportKwh - w.gridImportKwh);
            expect(w.lostExportKwh).toBe(base.gridExportKwh - w.gridExportKwh);
            // Underlying demand does not change across operating years.
            const load = scenario.loadByYear[w.weatherYear].reduce((a, b) => a + b, 0);
            expect(w.loadKwh).toBeCloseTo(load, 9);
            expect(w.pvKwh).toBe(base.pvKwh);
            // EV-first: the case without storage has its own EV plan (v3).
            const load0 = scenario.getEvFirstWithoutStorageForYear
              ? scenario
                  .getEvFirstWithoutStorageForYear(w.weatherYear)
                  .loadKwh.reduce((a, b) => a + b, 0)
              : w.loadKwh;
            expect(base.loadKwh).toBe(load0);
          });
          const mean = (pick: (w: (typeof r.weatherYears)[number]) => number) =>
            r.weatherYears.reduce((s, w) => s + pick(w), 0) / r.weatherYears.length;
          expect(r.mean.gridImportKwh).toBe(mean((w) => w.gridImportKwh));
          expect(r.mean.avoidedImportKwh).toBe(mean((w) => w.avoidedImportKwh));
          expect(r.mean.lostExportKwh).toBe(mean((w) => w.lostExportKwh));
          if (mode !== "storage-first") {
            // Without a downstream EV allocation, a battery can only take
            // PV that the baseline would have exported.
            for (const w of r.weatherYears) expect(w.lostExportKwh).toBeGreaterThanOrEqual(-1e-9);
          }
        }

        if (mode === "ev-first") {
          expect(result.zeroStorageBaselineVersion).toBe(ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY);
        } else {
          expect(result.zeroStorageBaselineVersion).toBeUndefined();
        }
        // Effective capacity follows the mid-year SoH.
        expect(row(result, 6, 15).effectiveCapacityKwh).toBe(6 * (1 - 0.02 * 14.5));
      },
      120_000,
    );
  }
});

describe("simulateOperatingYears: power tied to nominal capacity", () => {
  it("an aged 6 kWh battery keeps 5.0 kW; 3–5 kWh keep 2.5 kW", async () => {
    const scenario = await prepareScenario(scenarioInput());
    const result = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [3, 5, 6],
      operatingYears: [15],
      onProgress,
    });
    const aged6 = row(result, 6, 15);
    expect(aged6.effectiveCapacityKwh).toBeLessThan(5); // 4.26 kWh
    expect(aged6.powerLimitKw).toBe(5);
    expect(row(result, 3, 15).powerLimitKw).toBe(2.5);
    expect(row(result, 5, 15).powerLimitKw).toBe(2.5);

    // The simulated flows are those of C_eff at 5.0 kW …
    const nominalPower = await runScenarioKernel(scenario, {
      batterySizes: [aged6.effectiveCapacityKwh],
      batterySpec: { ...DEFAULT_BATTERY_SPEC, maxChargePowerKw: 5, maxDischargePowerKw: 5 },
    });
    // … and not those of the default curve for C_eff (2.5 kW).
    const derivedPower = await runScenarioKernel(scenario, {
      batterySizes: [aged6.effectiveCapacityKwh],
    });
    aged6.weatherYears.forEach((w, i) => {
      const nominal = nominalPower.years[i].batteries[0];
      const derived = derivedPower.years[i].batteries[0];
      expect(w.gridToHouseholdKwh).toBe(nominal.gridToHouseholdKwh);
      expect(w.gridExportKwh).toBe(nominal.gridExportKwh);
      expect(w.gridToHouseholdKwh).not.toBe(derived.gridToHouseholdKwh);
    });
  }, 120_000);
});

describe("simulateOperatingYears: reserve boundary", () => {
  it("flags C_eff ≤ reserve, discharges nothing there, and keeps simulated standby/charging flows", async () => {
    const scenario = await prepareScenario(scenarioInput());
    const s = USABLE_CAPACITY_LINEAR_100_80_70_V1.stateOfHealth;
    const reserve = 3 * s(15); // exactly C_eff of 3 kWh in year 15
    const result = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [3, 4],
      operatingYears: [14, 15],
      backupReserveKwh: reserve,
      onProgress,
    });

    const atBoundary = row(result, 3, 15);
    expect(atBoundary.effectiveCapacityKwh).toBe(reserve);
    expect(atBoundary.reserveCoversCapacity).toBe(true);
    for (const w of atBoundary.weatherYears) {
      expect(w.batteryDischargedKwh).toBe(0);
      // No discharge: the battery cannot reduce import; its standby and the
      // self-discharge top-up stay in the meter flows.
      expect(w.avoidedImportKwh).toBeLessThanOrEqual(1e-9);
      expect(w.auxiliaryKwh).toBeGreaterThan(0);
      expect(w.batteryLossesKwh).toBeGreaterThan(0);
    }

    const above = row(result, 3, 14); // C_eff 2.19 kWh > reserve 2.13 kWh
    expect(above.reserveCoversCapacity).toBe(false);
    expect(above.weatherYears.some((w) => w.batteryDischargedKwh > 0)).toBe(true);
    expect(row(result, 4, 15).reserveCoversCapacity).toBe(false);

    // Reserve far above capacity: flagged, still simulated, no error.
    const over = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [3],
      operatingYears: [1],
      backupReserveKwh: 10,
    });
    expect(over.results[0].reserveCoversCapacity).toBe(true);
    for (const w of over.results[0].weatherYears) expect(w.batteryDischargedKwh).toBe(0);
  }, 120_000);
});

describe("simulateOperatingYears: parity with SpeicherGrenze at SoH 100 %", () => {
  for (const [mode, evInput] of Object.entries(EV_MODES)) {
    it(`${mode}: flows equal the SpeicherGrenze kernel run bit for bit`, async () => {
      const scenario = await prepareScenario(scenarioInput({ ev: evInput }));
      const capacities = [3, 5, 6, 10];
      const result = await simulateOperatingYears(scenario, {
        nominalCapacitiesKwh: capacities,
        operatingYears: [1, 2],
        capacityCurve: USABLE_CAPACITY_CONSTANT_100_VERIFICATION,
        backupReserveKwh: 1,
        onProgress,
      });
      // SpeicherGrenze main run: default power curve, no override.
      const kernel = await runScenarioKernel(scenario, {
        batterySizes: capacities,
        backupReserveKwh: 1,
        retainStorageFirst: false,
      });
      expect(result.zeroStorageBaselineVersion).toBe(kernel.zeroStorageBaselineVersion);
      result.baseline.weatherYears.forEach((b, i) => {
        expect(b.selfConsumptionKwh).toBe(kernel.years[i].selfConsumptionWithoutStorageKwh);
      });
      for (const r of result.results) {
        expect(r.effectiveCapacityKwh).toBe(r.nominalCapacityKwh);
        const c = r.nominalCapacityKwh;
        r.weatherYears.forEach((w, i) => {
          const k = kernel.years[i].batteries.find((b) => b.usableCapacityKwh === c)!;
          expect(w.gridToHouseholdKwh).toBe(k.gridToHouseholdKwh);
          expect(w.gridToAuxiliaryKwh).toBe(k.gridToAuxiliaryKwh);
          expect(w.gridExportKwh).toBe(k.gridExportKwh);
          expect(w.evHomeKwh).toBe(k.evHomeKwh ?? 0);
        });
        expect(r.mean.gridToHouseholdKwh).toBe(kernel.averageGridToHouseholdKwh[c]);
        expect(r.mean.gridToAuxiliaryKwh).toBe(kernel.averageGridToAuxiliaryKwh[c]);
        expect(r.mean.gridExportKwh).toBe(kernel.averageGridExportKwh[c]);
      }
    }, 120_000);
  }
});

describe("simulateOperatingYears: storage-first EV per effective capacity", () => {
  it("re-allocates the EV for each aged capacity", async () => {
    const scenario = await prepareScenario(scenarioInput({ ev: EV_MODES["storage-first"] }));
    const result = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [8],
      operatingYears: [1, 15],
      onProgress,
    });
    const kernelRows = new Map<number, { evSurplusKwh: number; evGridKwh: number }[]>();
    for (const r of result.results) {
      const independent = await runScenarioKernel(scenario, {
        batterySizes: [r.effectiveCapacityKwh],
        batterySpec: {
          ...DEFAULT_BATTERY_SPEC,
          maxChargePowerKw: r.powerLimitKw,
          maxDischargePowerKw: r.powerLimitKw,
        },
        retainStorageFirst: false,
      });
      r.weatherYears.forEach((w, i) => {
        const k = independent.years[i].batteries[0];
        expect(w.evHomeKwh).toBe(k.evHomeKwh);
        expect(w.gridToHouseholdKwh).toBe(k.gridToHouseholdKwh);
        expect(w.gridExportKwh).toBe(k.gridExportKwh);
      });
      kernelRows.set(
        r.operatingYear,
        independent.years.map((y) => ({
          evSurplusKwh: y.batteries[0].evSurplusKwh ?? Number.NaN,
          evGridKwh: y.batteries[0].evGridKwh ?? Number.NaN,
        })),
      );
    }
    // The equality above holds per capacity. It proves a fresh EV allocation
    // only because the allocation itself depends on the capacity: the aged
    // battery leaves a different PV residual, so the EV's surplus/grid split
    // moves, while the vehicle's home charging stays the full demand (equal
    // up to rounding; until model 1.3.0 the two home sums differed only by
    // ~1e-12 kWh float noise, which an earlier `not.toEqual` relied on).
    const y1 = row(result, 8, 1).weatherYears;
    const y15 = row(result, 8, 15).weatherYears;
    const k1 = kernelRows.get(1)!;
    const k15 = kernelRows.get(15)!;
    y1.forEach((w, i) => {
      expect(Math.abs(w.evHomeKwh - y15[i].evHomeKwh)).toBeLessThan(1e-9);
      const dSurplus = k15[i].evSurplusKwh - k1[i].evSurplusKwh;
      const dGrid = k15[i].evGridKwh - k1[i].evGridKwh;
      // ~80 kWh per weather year in this fixture; only the size of the shift
      // is asserted, not its sign (no per-slot monotonicity in capacity).
      expect(Math.abs(dSurplus)).toBeGreaterThan(10);
      expect(Math.abs(dSurplus + dGrid)).toBeLessThan(1e-9);
      expect(y15[i].gridToHouseholdKwh - w.gridToHouseholdKwh).toBeGreaterThan(100);
    });
  }, 120_000);
});

describe("simulateOperatingYears: all weather years", () => {
  it("runs every weather year 2006–2020 and returns the equally weighted mean", async () => {
    const scenario = await prepareScenario(scenarioInput({ years: undefined }));
    expect(scenario.years).toEqual([...DEFAULT_MULTI_YEAR_YEARS]);
    const result = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [5, 10],
      operatingYears: [1, 15],
      onProgress,
    });
    expect(result.weatherYears).toHaveLength(15);
    expect(result.baseline.weatherYears).toHaveLength(15);
    for (const r of result.results) {
      expect(r.weatherYears.map((w) => w.weatherYear)).toEqual([...DEFAULT_MULTI_YEAR_YEARS]);
      const sum = r.weatherYears.reduce((s, w) => s + w.avoidedImportKwh, 0);
      expect(r.mean.avoidedImportKwh).toBe(sum / 15);
    }
  }, 120_000);
});

describe("simulateOperatingYears: input validation", () => {
  it("fails explicitly on invalid options", async () => {
    const scenario = await prepareScenario(scenarioInput({ years: [2018] }));
    const run = (options: Parameters<typeof simulateOperatingYears>[1]) =>
      simulateOperatingYears(scenario, { nominalCapacitiesKwh: [3], operatingYears: [1], ...options });
    await expect(run({ backupReserveKwh: -1 })).rejects.toBeInstanceOf(OperatingYearSimulationError);
    await expect(run({ backupReserveKwh: Number.NaN })).rejects.toBeInstanceOf(OperatingYearSimulationError);
    await expect(run({ nominalCapacitiesKwh: [3, 3] })).rejects.toBeInstanceOf(OperatingYearSimulationError);
    await expect(run({ nominalCapacitiesKwh: [0] })).rejects.toBeInstanceOf(OperatingYearSimulationError);
    await expect(run({ operatingYears: [0] })).rejects.toBeInstanceOf(OperatingYearSimulationError);
    await expect(run({ operatingYears: [1.5] })).rejects.toBeInstanceOf(OperatingYearSimulationError);
    await expect(
      run({ capacityCurve: { id: "bad", sampling: "constant", stateOfHealth: () => 1.1 } }),
    ).rejects.toBeInstanceOf(OperatingYearSimulationError);
  });
});
