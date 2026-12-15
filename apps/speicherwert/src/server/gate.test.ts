import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const readiness = vi.hoisted(() => ({ value: { ready: false, problems: ["build-id-unavailable"], buildIdSource: null, simulationBuildId: null } as Record<string, unknown> }));
vi.mock("./readiness", () => ({ serverReadiness: async () => readiness.value }));
vi.mock("./flow", () => ({
  FlowError: class FlowError extends Error {},
  requestContext: async () => {
    throw new Error("must not be reached in these tests");
  },
}));

import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

import { CALCULATION_ENABLED_ENV, isCalculationEnabled } from "./config";
import { guardCalculationRequest } from "./api";

const request = (headers: Record<string, string> = { "content-type": "application/json", host: "localhost:3002" }) =>
  new Request("http://localhost:3002/api/jobs", { method: "POST", headers, body: "{}" });

describe("calculation gate", () => {
  const before = process.env[CALCULATION_ENABLED_ENV];
  beforeEach(() => {
    delete process.env[CALCULATION_ENABLED_ENV];
  });
  afterEach(() => {
    if (before === undefined) delete process.env[CALCULATION_ENABLED_ENV];
    else process.env[CALCULATION_ENABLED_ENV] = before;
  });

  it("is off unless the flag is exactly 1", () => {
    expect(isCalculationEnabled({})).toBe(false);
    expect(isCalculationEnabled({ [CALCULATION_ENABLED_ENV]: "true" })).toBe(false);
    expect(isCalculationEnabled({ [CALCULATION_ENABLED_ENV]: "1" })).toBe(true);
  });

  it("answers 404 while off, before readiness or session are touched", async () => {
    const response = (await guardCalculationRequest(request())) as Response;
    expect(response.status).toBe(404);
  });

  it("refuses non-JSON and cross-origin posts", async () => {
    process.env[CALCULATION_ENABLED_ENV] = "1";
    expect(((await guardCalculationRequest(request({ host: "localhost:3002" }))) as Response).status).toBe(400);
    const cross = request({ "content-type": "application/json", host: "localhost:3002", origin: "https://evil.example" });
    expect(((await guardCalculationRequest(cross)) as Response).status).toBe(400);
  });

  it("guards every /api/jobs route before anything else", () => {
    const root = join(__dirname, "..", "app", "api", "jobs");
    const routes = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith("route.ts"));
    expect(routes.sort()).toEqual(
      ["route.ts", "[jobId]/block/route.ts", "[jobId]/pricing/route.ts", "[jobId]/progress/route.ts"].map((f) => f.replaceAll("/", sep)).sort(),
    );
    for (const file of routes) {
      const handler = readFileSync(join(root, file), "utf8").split("export async function POST")[1] ?? "";
      expect(handler.trimStart().split("\n").slice(1, 3).join("\n"), file).toMatch(
        /^\s*const guarded = await guardCalculationRequest\(request\);\n\s*if \(guarded instanceof Response\) return guarded;/,
      );
    }
  });

  it("answers 503 while the server is not ready", async () => {
    process.env[CALCULATION_ENABLED_ENV] = "1";
    const response = (await guardCalculationRequest(request())) as Response;
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("nicht verfügbar") });
  });
});
