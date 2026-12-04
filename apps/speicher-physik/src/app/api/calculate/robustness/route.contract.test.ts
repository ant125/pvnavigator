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
    expect(config).toContain('"/api/calculate/robustness": ["./data/wpuq/**/*"]');
  });

  it("builds the PDF from the stored report", () => {
    const route = source("src/app/api/calculations/[id]/pdf/route.ts");
    const loader = source("src/pdf/loadPdfYearSources.ts");
    expect(route).not.toMatch(/calculateSpeicherResult|simulateWpuq|runStoredRobustnessBatch/);
    expect(loader).toContain("does not simulate");
  });
});
