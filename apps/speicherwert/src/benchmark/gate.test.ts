import { describe, expect, it } from "vitest";
import { benchmarkEnabled } from "./gate";

describe("benchmark gate", () => {
  it("is open only on Vercel Preview", () => {
    expect(benchmarkEnabled({ VERCEL: "1", VERCEL_ENV: "preview" })).toBe(true);
    expect(benchmarkEnabled({ VERCEL: "1", VERCEL_ENV: "production" })).toBe(false);
    expect(benchmarkEnabled({ VERCEL: "1", VERCEL_ENV: "development" })).toBe(false);
  });

  it("fails closed on Vercel without VERCEL_ENV, even with the local flag", () => {
    expect(benchmarkEnabled({ VERCEL: "1" })).toBe(false);
    expect(benchmarkEnabled({ VERCEL: "1", SPEICHERWERT_BENCHMARK_LOCAL: "1" })).toBe(false);
    expect(benchmarkEnabled({ VERCEL_ENV: "production", SPEICHERWERT_BENCHMARK_LOCAL: "1" })).toBe(false);
  });

  it("is closed locally unless explicitly enabled", () => {
    expect(benchmarkEnabled({})).toBe(false);
    expect(benchmarkEnabled({ SPEICHERWERT_BENCHMARK_LOCAL: "1" })).toBe(true);
  });
});
