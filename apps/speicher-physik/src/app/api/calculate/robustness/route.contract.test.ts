import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const appRoot = resolve(process.cwd());

function source(path: string): string {
  return readFileSync(resolve(appRoot, path), "utf8");
}

describe("split calculation routes", () => {
  it("keeps the robustness request on the same function limit and ships the cohort files", () => {
    const route = source("src/app/api/calculate/robustness/route.ts");
    const config = source("next.config.ts");
    expect(route).toContain("export const maxDuration = 300");
    expect(route).toContain('export const runtime = "nodejs"');
    expect(route).toContain("loadRecordedPvWeather");
    expect(route).toContain("runPersistedRobustnessBatch");
    expect(route).toContain('record.mode === "status"');
    expect(route).toContain("readRobustnessCalculationStatus");
    expect(route).not.toMatch(/\.update\(\{\s*result_snapshot/);
    // A saved report's analysis is never finished with another battery model.
    expect(route).toContain("battery_model_version");
    expect(route.indexOf("robustnessContinuationModelGuard(loaded.data)")).toBeGreaterThan(0);
    expect(route.indexOf("robustnessContinuationModelGuard(loaded.data)")).toBeLessThan(
      route.indexOf("await runPersistedRobustnessBatch"),
    );
    expect(route).not.toMatch(/loadHourlyPvByYear|geocodeAddress|seriescalc/);
    expect(config).toContain('"/api/calculate/robustness": ["./data/wpuq/**/*"]');
    const batch = source("src/lib/robustnessBatch.ts");
    expect(batch).not.toMatch(/loadHourlyPvByYear|geocodeAddress|seriescalc/);
    const calculate = source("src/app/api/calculate/route.ts");
    expect(calculate.indexOf("encodePvWeather(pvWeather)")).toBeLessThan(
      calculate.indexOf("await persistCompletedCalculation"),
    );
    expect(calculate.indexOf("storeRecordedPvWeather(supabase")).toBeLessThan(
      calculate.lastIndexOf('type: "complete"'),
    );
  });

  it("builds the PDF from the stored report", () => {
    const route = source("src/app/api/calculations/[id]/pdf/route.ts");
    const loader = source("src/pdf/loadPdfYearSources.ts");
    expect(route).not.toMatch(/calculateSpeicherResult|simulateWpuq|runStoredRobustnessBatch/);
    expect(loader).toContain("does not simulate");
  });
});
