import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser } }),
}));

import { middleware } from "./middleware";

const DURING = "2026-12-26T10:00:00Z";
const EXPIRED = "2027-01-03T23:00:00.000Z";

const request = (path: string) => new NextRequest(`https://speichergrenze.pvnavigator.de${path}`);
const redirectTarget = (res: Response) => (res.status === 307 ? res.headers.get("location") : null);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.example.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  getUser.mockReset().mockResolvedValue({ data: { user: null } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("middleware and the scheduled PVGIS interruption", () => {
  it("lets a signed-out visitor reach /calculate (the notice) during the interruption", async () => {
    vi.setSystemTime(new Date(DURING));
    expect(redirectTarget(await middleware(request("/calculate")))).toBeNull();
  });

  it("does the same without Supabase configuration", async () => {
    vi.setSystemTime(new Date(DURING));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(redirectTarget(await middleware(request("/calculate")))).toBeNull();
  });

  it("sends a signed-out visitor to the Hub sign-in again once the window has ended", async () => {
    vi.setSystemTime(new Date(EXPIRED));
    expect(redirectTarget(await middleware(request("/calculate")))).toBe(
      "https://pvnavigator.de/anmelden?next=speicher-calculate",
    );
  });

  it("keeps the sign-in redirect for saved results during the interruption", async () => {
    vi.setSystemTime(new Date(DURING));
    const id = "ab0b27a9-30a1-469c-99ca-679aa597f80f";
    expect(redirectTarget(await middleware(request(`/result/${id}`)))).toBe(
      `https://pvnavigator.de/anmelden?next=${encodeURIComponent(`speicher-result:${id}`)}`,
    );
    expect(redirectTarget(await middleware(request("/result")))).not.toBeNull();
  });
});
