import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { redirectKonto, redirectLoginForKonto } from "./billingHttp";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

const target = (response: Response) => {
  const url = new URL(response.headers.get("location") ?? "");
  return url.pathname + url.search + url.hash;
};

describe("returns from the invoice portal", () => {
  it("lead to the invoice section of the account", () => {
    expect(target(redirectKonto("rechnungen-fehlen"))).toBe("/konto/profil?hinweis=rechnungen-fehlen#rechnungen");
    expect(target(redirectKonto())).toBe("/konto/profil#rechnungen");
    expect(target(redirectLoginForKonto())).toBe("/anmelden?next=%2Fkonto%2Fprofil");
  });
});
