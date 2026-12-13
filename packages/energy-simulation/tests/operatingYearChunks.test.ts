import { describe, expect, it } from "vitest";
import {
  OperatingYearSimulationError,
  mergeOperatingYearResults,
  operatingYearWindows,
  prepareScenario,
  simulateOperatingYears,
} from "../src/index";
import { EV_MODES, scenarioInput, yieldToEventLoop } from "./fixtures";

const onProgress = () => yieldToEventLoop();
const OPTIONS = { nominalCapacitiesKwh: [3, 5, 6, 10], backupReserveKwh: 1, onProgress };

describe("operating-year chunks", () => {
  it("splits 1–15 into windows", () => {
    expect(operatingYearWindows(5)).toEqual([
      [1, 2, 3, 4, 5],
      [6, 7, 8, 9, 10],
      [11, 12, 13, 14, 15],
    ]);
    expect(operatingYearWindows(4).map((w) => w.length)).toEqual([4, 4, 4, 3]);
    expect(() => operatingYearWindows(0)).toThrow(OperatingYearSimulationError);
  });

  for (const mode of ["ev-first", "storage-first"] as const) {
    it(`${mode}: chunks on separately prepared scenarios merge to the single run exactly`, async () => {
      const operatingYears = [1, 2, 5, 9, 15];
      const single = await simulateOperatingYears(
        await prepareScenario(scenarioInput({ ev: EV_MODES[mode] })),
        { ...OPTIONS, operatingYears },
      );
      const parts = [];
      // Out of order on purpose; each chunk prepares its own scenario (own request).
      for (const window of [[9, 15], [1, 2], [5]]) {
        const scenario = await prepareScenario(scenarioInput({ ev: EV_MODES[mode] }));
        parts.push(await simulateOperatingYears(scenario, { ...OPTIONS, operatingYears: window }));
      }
      const merged = mergeOperatingYearResults(parts);
      expect(merged).toStrictEqual(single);
      expect(JSON.stringify(merged)).toBe(JSON.stringify(single));
    }, 120_000);
  }

  it("rejects overlapping windows, different parameters and a different baseline", async () => {
    const scenario = await prepareScenario(scenarioInput({ years: [2018] }));
    const run = (operatingYears: number[], extra: Record<string, unknown> = {}) =>
      simulateOperatingYears(scenario, { nominalCapacitiesKwh: [5], operatingYears, ...extra });
    const a = await run([1, 2]);
    const b = await run([2, 3]);
    expect(() => mergeOperatingYearResults([a, b])).toThrow(/two chunks/);
    const reserve = await run([3], { backupReserveKwh: 2 });
    expect(() => mergeOperatingYearResults([a, reserve])).toThrow(/parameters/);
    const otherScenario = await prepareScenario(
      scenarioInput({ years: [2018], annualConsumptionKWh: 4600 }),
    );
    const other = await simulateOperatingYears(otherScenario, {
      nominalCapacitiesKwh: [5],
      operatingYears: [3],
    });
    expect(() => mergeOperatingYearResults([a, other])).toThrow(/baseline/);
    expect(() => mergeOperatingYearResults([])).toThrow(OperatingYearSimulationError);
  }, 120_000);
});
