// SpeicherGrenze golden master (B3): storage-first automatic phase with Wasser/Wasser heat pump.
// Update only deliberately: SPEICHER_GOLDEN_UPDATE=1 (see @/test/speicherGoldenMaster).
import { describe, expect, it, vi } from "vitest";
import type { KernelCall } from "@/test/speicherGoldenMaster";
import { GOLDEN_CASES, type GoldenCase } from "./goldenCases";
import { runGoldenCase } from "./runGoldenCase";

const calls = vi.hoisted(() => [] as KernelCall[]);

vi.mock("../../../../../packages/pv-core", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../../packages/pv-core")>();
  return {
    ...actual,
    runPhysicalKernel: (params: Parameters<typeof actual.runPhysicalKernel>[0]) => {
      const result = actual.runPhysicalKernel(params);
      calls.push({ params, result });
      return result;
    },
  };
});

async function expectGolden(goldenCase: GoldenCase) {
  const run = await runGoldenCase(goldenCase, calls);
  expect(run.diff).toEqual([]);
  if (goldenCase.expectEvFirstCorrection) {
    expect(run.evFirstBaseline).not.toBeNull();
    const years = run.evFirstBaseline!;
    // B2: PV never serves the grid-only top-up.
    expect(years.reduce((s, y) => s + y.legacyKwh - y.v2Kwh, 0)).toBeGreaterThan(0);
    // v3: without the standby reservation the car takes more PV, less grid.
    for (const y of years) {
      expect(y.legacyKwh).toBeGreaterThanOrEqual(y.v2Kwh);
      expect(y.correctedKwh).toBeGreaterThan(y.v2Kwh);
      expect(y.gridOnlyWithoutStorageKwh).toBeLessThan(y.gridOnlyKwh);
    }
  }
  return run;
}

describe("SpeicherGrenze golden master", () => {
  it(GOLDEN_CASES.storageFirstAutomaticWasserWasser.name, async () => {
    await expectGolden(GOLDEN_CASES.storageFirstAutomaticWasserWasser);
  }, 600_000);
});
