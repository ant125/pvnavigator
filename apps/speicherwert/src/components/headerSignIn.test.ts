import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { headerSignInUrl } from "./headerSignIn";

const CALC = "1a6bfa8c-80e6-45a8-bec6-79353c7d9c5b";
const JOB = "f535b6d0-0105-4983-8735-042263e67dfa";
const PRICING = "fa707c12-e75e-422f-8c8e-58fe12dfa547";
const START = "https://pvnavigator.de/anmelden?next=speicherwert";
const EVALUATION = `https://pvnavigator.de/anmelden?next=${encodeURIComponent(`speicherwert-evaluation:${CALC}:${JOB}:${PRICING}`)}`;

const query = (q: string) => new URLSearchParams(q);

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_HUB_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("header sign-in target", () => {
  it("returns to exactly the saved evaluation that is open", () => {
    expect(headerSignInUrl(`/berechnung/${CALC}`, query(`auftrag=${JOB}&bewertung=${PRICING}`))).toBe(EVALUATION);
    // Canonical ids, parameter order and a trailing slash do not matter.
    expect(
      headerSignInUrl(`/berechnung/${CALC.toUpperCase()}/`, query(`bewertung=${PRICING.toUpperCase()}&auftrag=${JOB}`)),
    ).toBe(EVALUATION);
  });

  it("keeps the start page for every other page and for malformed evaluation URLs", () => {
    for (const [path, q] of [
      ["/", ""],
      ["/beispiel", ""],
      [`/berechnung/${CALC}`, ""],
      [`/berechnung/${CALC}`, `strompreis=32&einspeisung=8`],
      [`/berechnung/${CALC}`, `auftrag=${JOB}`],
      [`/berechnung/${CALC}`, `bewertung=${PRICING}`],
      [`/berechnung/${CALC}`, `auftrag=evil&bewertung=${PRICING}`],
      [`/berechnung/not-a-uuid`, `auftrag=${JOB}&bewertung=${PRICING}`],
      [`/berechnung/${CALC}/x`, `auftrag=${JOB}&bewertung=${PRICING}`],
      [`/api/jobs`, `auftrag=${JOB}&bewertung=${PRICING}`],
    ] as const) {
      expect(headerSignInUrl(path, query(q))).toBe(START);
    }
    expect(headerSignInUrl(null, null)).toBe(START);
  });
});
