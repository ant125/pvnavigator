import { afterEach, describe, expect, it, vi } from "vitest";

import { isSampleReportEnabled } from "./sampleRoute";

describe("sample report route gate", () => {
  it("is off in production builds and on Vercel unless explicitly enabled", () => {
    expect(isSampleReportEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isSampleReportEnabled({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" })).toBe(false);
    expect(isSampleReportEnabled({ NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview" })).toBe(false);
    expect(isSampleReportEnabled({ NODE_ENV: "test" })).toBe(false);
    expect(isSampleReportEnabled({ NODE_ENV: "production", SPEICHERWERT_SAMPLE_REPORT: "true" })).toBe(false);
  });

  it("is on in next dev and with the explicit opt-in", () => {
    expect(isSampleReportEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(isSampleReportEnabled({ NODE_ENV: "production", SPEICHERWERT_SAMPLE_REPORT: "1" })).toBe(true);
  });
});

describe("/beispiel page", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  // NODE_ENV stays "test" here (gate off by default); stubbing it would switch
  // React's JSX runtime mid-run.
  it("answers 404 when the gate is off", async () => {
    vi.stubEnv("SPEICHERWERT_SAMPLE_REPORT", "");
    const notFound = vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    });
    vi.doMock("next/navigation", () => ({ notFound }));
    const { default: BeispielPage } = await import("../app/(app)/beispiel/page");
    expect(() => BeispielPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });

  it("renders the report when explicitly enabled", async () => {
    vi.stubEnv("SPEICHERWERT_SAMPLE_REPORT", "1");
    const notFound = vi.fn();
    vi.doMock("next/navigation", () => ({ notFound }));
    const { default: BeispielPage } = await import("../app/(app)/beispiel/page");
    expect(BeispielPage()).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });
});
