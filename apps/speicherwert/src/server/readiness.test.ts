import { afterEach, describe, expect, it, vi } from "vitest";

import { resetServerReadinessCache, serverReadiness } from "./readiness";

describe("server readiness", () => {
  afterEach(() => {
    resetServerReadinessCache();
    vi.restoreAllMocks();
  });

  it("is not ready without build id and service-role key, logs the outcome once and caches it briefly", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const env = { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
    const first = await serverReadiness(env, 1_000);
    expect(first.ready).toBe(false);
    expect(first.problems).toEqual(expect.arrayContaining(["build-id-unavailable", "service-role-key-missing"]));
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0][0])).toMatch(/^\[speicherwert\] readiness \{"ready":false/);
    await serverReadiness(env, 5_000);
    expect(error).toHaveBeenCalledTimes(1);
    await serverReadiness(env, 12_000);
    expect(error).toHaveBeenCalledTimes(2);
  });

  it("never logs the key", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // Unreachable URL: the probe fails as database-unreachable; the key must not appear in the log.
    await serverReadiness({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9", SUPABASE_SERVICE_ROLE_KEY: "secret-test-value", SPEICHERWERT_SIMULATION_BUILD_ID: "t1" }, 1);
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret-test-value");
  });
});
