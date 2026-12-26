import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signInWithPassword, signOut } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/supabase/routeHandler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/routeHandler")>();
  return {
    ...actual,
    createRouteHandlerSupabase: () => ({
      supabase: { auth: { signInWithPassword, signOut } },
      hostname: "pvnavigator.de",
    }),
  };
});

import { POST as signInPost } from "./sign-in/route";
import { POST as signOutPost } from "./sign-out/route";

const HUB = "https://pvnavigator.de";
const APP = "https://speicherwert.pvnavigator.de";

function signInRequest(next: string, origin = HUB) {
  const body = new URLSearchParams({ email: "user@example.test", password: "pw", next });
  return new NextRequest(`${HUB}/auth/sign-in`, {
    method: "POST",
    body,
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin,
      host: "pvnavigator.de",
    },
  });
}

function signOutRequest(returnTo: string, origin: string | null) {
  const headers: Record<string, string> = { host: "pvnavigator.de" };
  if (origin) headers.origin = origin;
  return new NextRequest(`${HUB}/auth/sign-out?returnTo=${encodeURIComponent(returnTo)}`, {
    method: "POST",
    headers,
  });
}

describe("Hub auth routes return to the Speicherwert app", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    signInWithPassword.mockReset().mockResolvedValue({ error: null });
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("redirects a successful sign-in with next=speicherwert to the app origin", async () => {
    const res = await signInPost(signInRequest("speicherwert"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${APP}/`);
    expect(signInWithPassword).toHaveBeenCalledOnce();
  });

  it("redirects a successful sign-in with next=speicherwert-berechnung to the workspace", async () => {
    const res = await signInPost(signInRequest("speicherwert-berechnung"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${APP}/berechnung`);
    expect(signInWithPassword).toHaveBeenCalledOnce();
  });

  it("keeps the workspace alias on the login page after a failed sign-in", async () => {
    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials", status: 400, code: "invalid_credentials" },
    });
    const res = await signInPost(signInRequest("speicherwert-berechnung"));
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe(`${HUB}/anmelden`);
    expect(location.searchParams.get("next")).toBe("speicherwert-berechnung");
  });

  it("does not follow anything but the exact workspace alias", async () => {
    for (const bad of [
      "speicherwert-berechnung/../x",
      "speicherwert-berechnung:https://evil.example",
      "speicherwert-berechnung@evil.example",
      "https://evil.example/berechnung",
    ]) {
      const res = await signInPost(signInRequest(bad));
      expect(res.headers.get("location")).toBe(`${HUB}/konto`);
    }
  });

  it("keeps the speicherwert alias on the login page after a failed sign-in", async () => {
    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials", status: 400, code: "invalid_credentials" },
    });
    const res = await signInPost(signInRequest("speicherwert"));
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe(`${HUB}/anmelden`);
    expect(location.searchParams.get("next")).toBe("speicherwert");
  });

  it("returns to the same calculation after a session expired there", async () => {
    const id = "ab0b27a9-30a1-469c-99ca-679aa597f80f";
    const ok = await signInPost(signInRequest(`speicherwert-calculation:${id}`));
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe(`${APP}/berechnung/${id}`);

    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials", status: 400, code: "invalid_credentials" },
    });
    const failed = await signInPost(signInRequest(`speicherwert-calculation:${id}`));
    expect(new URL(failed.headers.get("location") ?? "").searchParams.get("next")).toBe(
      `speicherwert-calculation:${id}`,
    );
  });

  it("does not follow anything but a calculation id behind the alias", async () => {
    const res = await signInPost(signInRequest("speicherwert-calculation:https://evil.example"));
    expect(res.headers.get("location")).toBe(`${HUB}/konto`);
  });

  it("does not follow an absolute app URL passed as next", async () => {
    const res = await signInPost(signInRequest(`${APP}/`));
    expect(res.headers.get("location")).toBe(`${HUB}/konto`);
  });

  it("signs out a POST from the app origin and returns to the app", async () => {
    const res = await signOutPost(signOutRequest("speicherwert", APP));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${APP}/`);
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("rejects sign-out from foreign or missing origins without signing out", async () => {
    for (const origin of [`${APP}.evil.example`, "https://evil.example", null]) {
      signOut.mockClear();
      const res = await signOutPost(signOutRequest("speicherwert", origin));
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe(`${HUB}/`);
      expect(signOut).not.toHaveBeenCalled();
    }
  });
});
