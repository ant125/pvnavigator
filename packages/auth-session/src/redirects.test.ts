import { afterEach, describe, expect, it } from "vitest";

import {
  AUTH_NEXT_SPEICHER_CALCULATE,
  AUTH_NEXT_SPEICHERWERT,
  AUTH_NEXT_SPEICHERWERT_WORKSPACE,
  AUTH_RETURN_SPEICHER,
  AUTH_RETURN_SPEICHERWERT,
  getHubLoginUrlForSpeicherCalculate,
  getHubLoginUrlForSpeicherwert,
  getHubLoginUrlForSpeicherwertCalculation,
  getHubLoginUrlForSpeicherwertWorkspace,
  getHubLoginUrlForSpeicherResult,
  getHubSignOutUrl,
  getMethodikUrl,
  getSpeicherGrenzeCalculateUrl,
  getSpeicherGrenzeResultUrl,
  getSpeicherwertCalculationUrl,
  getSpeicherwertEvaluationUrl,
  getHubLoginUrlForSpeicherwertEvaluation,
  getSpeicherwertOrigin,
  getHubOrigin,
  isAllowedHubFormOrigin,
  isAllowedHubSignOutOrigin,
  isHubAuthMutationPath,
  parseAuthNextParam,
  resolvePostLoginLocation,
  resolvePostLoginRedirect,
  resolvePostLogoutLocation,
  sanitizeNextPath,
} from "./redirects";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("sanitizeNextPath", () => {
  it("keeps same-origin relative paths", () => {
    expect(sanitizeNextPath("/konto")).toBe("/konto");
    expect(sanitizeNextPath("/")).toBe("/");
  });

  it("rejects open redirects", () => {
    expect(sanitizeNextPath("https://evil.example", "/konto")).toBe("/konto");
    expect(sanitizeNextPath("//evil.example", "/konto")).toBe("/konto");
    expect(sanitizeNextPath("/\\evil.example", "/konto")).toBe("/konto");
    expect(sanitizeNextPath("speicher-calculate", "/konto")).toBe("/konto");
  });

  it("rejects control characters that URL parsers strip", () => {
    for (const raw of [
      "/\t/evil.example/x",
      "/\n/evil.example",
      "/\r\n/evil.example",
      "/\u0000/evil.example",
      "/konto\t",
      "/ko\nnto",
    ]) {
      expect(sanitizeNextPath(raw, "/konto")).toBe("/konto");
    }
  });

  it("rejects backslashes anywhere", () => {
    expect(sanitizeNextPath("/a\\evil.example", "/konto")).toBe("/konto");
    expect(sanitizeNextPath("/\\/evil.example", "/konto")).toBe("/konto");
  });

  it("keeps valid internal paths with query, fragment and encoded characters", () => {
    expect(sanitizeNextPath("/konto/berechnungen?x=1#a", "/")).toBe("/konto/berechnungen?x=1#a");
    expect(sanitizeNextPath("/%09/x", "/")).toBe("/%09/x");
    expect(sanitizeNextPath("/a b", "/")).toBe("/a b");
  });
});

describe("resolvePostLoginRedirect", () => {
  it("maps the speicher-calculate alias directly to the calculator URL", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(resolvePostLoginRedirect(AUTH_NEXT_SPEICHER_CALCULATE)).toBe(
      "https://speichergrenze.pvnavigator.de/calculate",
    );
    expect(resolvePostLoginRedirect(AUTH_NEXT_SPEICHER_CALCULATE)).not.toContain(
      "/auth/continue",
    );
  });

  it("does not accept user-controlled calculator URLs", () => {
    expect(
      resolvePostLoginRedirect("https://speichergrenze.pvnavigator.de.evil/calculate"),
    ).toBe("/");
    expect(resolvePostLoginRedirect("https://evil.example")).toBe("/");
  });

  it("maps a validated speicher-result alias to the report URL", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(
      resolvePostLoginRedirect(
        "speicher-result:11111111-1111-4111-8111-111111111111",
      ),
    ).toBe(
      "https://speichergrenze.pvnavigator.de/result/11111111-1111-4111-8111-111111111111",
    );
    expect(
      resolvePostLoginRedirect("speicher-result:https://evil.example"),
    ).toBe("/");
  });

  it("keeps hub relative paths", () => {
    expect(resolvePostLoginRedirect("/konto", "/")).toBe("/konto");
  });
});

describe("resolvePostLoginLocation", () => {
  it("sends speicher-calculate to SpeicherGrenze without /auth/continue", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(resolvePostLoginLocation(AUTH_NEXT_SPEICHER_CALCULATE)).toBe(
      "https://speichergrenze.pvnavigator.de/calculate",
    );
  });

  it("expands hub paths against the hub origin", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    expect(resolvePostLoginLocation("/konto")).toBe("https://pvnavigator.de/konto");
  });

  it("never leaves the hub origin for hostile next values", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    for (const raw of [
      "/\t/evil.example/x",
      "/\n/evil.example",
      "/\r\n/evil.example",
      "/\\evil.example",
      "//evil.example",
      "https://evil.example",
      "/%09/evil.example",
      "/%2F/evil.example",
      "/%5Cevil.example",
    ]) {
      const url = new URL(resolvePostLoginLocation(raw));
      expect(url.origin).toBe("https://pvnavigator.de");
    }
  });
});

describe("parseAuthNextParam", () => {
  it("preserves the approved alias and sanitizes everything else", () => {
    expect(parseAuthNextParam("speicher-calculate")).toBe("speicher-calculate");
    expect(parseAuthNextParam("/konto")).toBe("/konto");
    expect(parseAuthNextParam("https://evil.example")).toBe("/");
  });

  it("preserves a validated speicher-result alias", () => {
    expect(
      parseAuthNextParam(
        "speicher-result:11111111-1111-4111-8111-111111111111",
      ),
    ).toBe("speicher-result:11111111-1111-4111-8111-111111111111");
    expect(parseAuthNextParam("speicher-result:not-a-uuid")).toBe("/");
    expect(parseAuthNextParam("speicher-result:https://evil.example")).toBe("/");
  });
});

describe("getHubLoginUrlForSpeicherCalculate", () => {
  it("points at the hub login with the symbolic next target", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    expect(getHubLoginUrlForSpeicherCalculate()).toBe(
      "https://pvnavigator.de/anmelden?next=speicher-calculate",
    );
  });

  it("does not treat the legacy SpeicherGrenze SITE_URL as the hub either", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_HUB_URL;
    process.env.NEXT_PUBLIC_SITE_URL = "https://speicher.pvnavigator.de";
    expect(getHubLoginUrlForSpeicherCalculate()).toBe(
      "https://pvnavigator.de/anmelden?next=speicher-calculate",
    );
  });

  it("does not treat SpeicherGrenze SITE_URL as the hub", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_HUB_URL;
    process.env.NEXT_PUBLIC_SITE_URL = "https://speichergrenze.pvnavigator.de";
    expect(getHubLoginUrlForSpeicherCalculate()).toBe(
      "https://pvnavigator.de/anmelden?next=speicher-calculate",
    );
  });
});

describe("getSpeicherGrenzeCalculateUrl", () => {
  it("uses the local origin outside production", () => {
    process.env.NODE_ENV = "test";
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(getSpeicherGrenzeCalculateUrl()).toBe(
      "http://localhost:3001/calculate",
    );
  });
});

describe("getMethodikUrl", () => {
  it("is the public methodology on localhost, production and a configured origin", () => {
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    process.env.NODE_ENV = "test";
    expect(getMethodikUrl()).toBe("http://localhost:3001/methodik");
    process.env.NODE_ENV = "production";
    expect(getMethodikUrl()).toBe("https://speichergrenze.pvnavigator.de/methodik");
    process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL = "https://preview.example/";
    expect(getMethodikUrl()).toBe("https://preview.example/methodik");
  });
});

describe("isHubAuthMutationPath", () => {
  it("matches sign-in, sign-up, sign-out, and callback", () => {
    expect(isHubAuthMutationPath("/auth/sign-in")).toBe(true);
    expect(isHubAuthMutationPath("/auth/sign-up")).toBe(true);
    expect(isHubAuthMutationPath("/auth/sign-out")).toBe(true);
    expect(isHubAuthMutationPath("/auth/callback")).toBe(true);
    expect(isHubAuthMutationPath("/auth/continue")).toBe(false);
    expect(isHubAuthMutationPath("/anmelden")).toBe(false);
  });
});

describe("isAllowedHubFormOrigin", () => {
  it("matches Origin to the public host, including Vercel forwarded hosts", () => {
    expect(isAllowedHubFormOrigin("https://pvnavigator.de", "pvnavigator.de")).toBe(
      true,
    );
    expect(
      isAllowedHubFormOrigin(
        "https://pvnavigator.de",
        "pvnavigator-web.vercel.app",
        "pvnavigator.de",
      ),
    ).toBe(true);
    expect(isAllowedHubFormOrigin("https://evil.example", "pvnavigator.de")).toBe(
      false,
    );
    expect(isAllowedHubFormOrigin(null, "pvnavigator.de")).toBe(false);
  });

  it("does not treat product subdomains as the Hub host", () => {
    expect(
      isAllowedHubFormOrigin(
        "https://speichergrenze.pvnavigator.de",
        "pvnavigator.de",
      ),
    ).toBe(false);
  });
});

describe("getHubSignOutUrl", () => {
  it("points at Hub POST /auth/sign-out", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    expect(getHubSignOutUrl()).toBe("https://pvnavigator.de/auth/sign-out");
  });

  it("appends the speicher return alias when requested", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    expect(getHubSignOutUrl({ returnTo: AUTH_RETURN_SPEICHER })).toBe(
      "https://pvnavigator.de/auth/sign-out?returnTo=speicher",
    );
  });

  it("ignores an arbitrary returnTo value", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    expect(getHubSignOutUrl({ returnTo: "https://evil.example" })).toBe(
      "https://pvnavigator.de/auth/sign-out",
    );
  });
});

describe("resolvePostLogoutLocation", () => {
  it("sends Hub logout to Hub /", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(resolvePostLogoutLocation(undefined)).toBe("https://pvnavigator.de/");
    expect(resolvePostLogoutLocation(null)).toBe("https://pvnavigator.de/");
  });

  it("maps the speicher alias to SpeicherGrenze /", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(resolvePostLogoutLocation(AUTH_RETURN_SPEICHER)).toBe(
      "https://speichergrenze.pvnavigator.de/",
    );
  });

  it("rejects unknown aliases and arbitrary URLs", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(resolvePostLogoutLocation("https://evil.example")).toBe(
      "https://pvnavigator.de/",
    );
    expect(resolvePostLogoutLocation("//evil.example")).toBe(
      "https://pvnavigator.de/",
    );
    expect(resolvePostLogoutLocation("https://speichergrenze.pvnavigator.de.evil/")).toBe(
      "https://pvnavigator.de/",
    );
    expect(resolvePostLogoutLocation("wirtschaft")).toBe(
      "https://pvnavigator.de/",
    );
  });
});

describe("getSpeicherGrenzeResultUrl", () => {
  it("builds the historical report URL for a valid UUID", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SPEICHER_GRENZE_URL;
    expect(
      getSpeicherGrenzeResultUrl("11111111-1111-4111-8111-111111111111"),
    ).toBe(
      "https://speichergrenze.pvnavigator.de/result/11111111-1111-4111-8111-111111111111",
    );
  });

  it("rejects a non-UUID id", () => {
    expect(getSpeicherGrenzeResultUrl("not-a-uuid")).toBeNull();
    expect(getSpeicherGrenzeResultUrl("https://evil.example")).toBeNull();
  });
});

describe("getHubLoginUrlForSpeicherResult", () => {
  it("uses the validated result alias", () => {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    expect(
      getHubLoginUrlForSpeicherResult("11111111-1111-4111-8111-111111111111"),
    ).toBe(
      "https://pvnavigator.de/anmelden?next=speicher-result%3A11111111-1111-4111-8111-111111111111",
    );
  });
});

describe("isAllowedHubSignOutOrigin", () => {
  it("allows the Hub origin", () => {
    expect(
      isAllowedHubSignOutOrigin("https://pvnavigator.de", "pvnavigator.de"),
    ).toBe(true);
  });

  it("allows speichergrenze.pvnavigator.de posting to Hub", () => {
    expect(
      isAllowedHubSignOutOrigin(
        "https://speichergrenze.pvnavigator.de",
        "pvnavigator.de",
      ),
    ).toBe(true);
  });

  it("keeps allowing the legacy speicher.pvnavigator.de host (permanent redirect period)", () => {
    expect(
      isAllowedHubSignOutOrigin("https://speicher.pvnavigator.de", "pvnavigator.de"),
    ).toBe(true);
  });

  it("allows another *.pvnavigator.de sibling", () => {
    expect(
      isAllowedHubSignOutOrigin(
        "https://wirtschaft.pvnavigator.de",
        "pvnavigator.de",
      ),
    ).toBe(true);
  });

  it("rejects an external origin", () => {
    expect(
      isAllowedHubSignOutOrigin("https://evil.example", "pvnavigator.de"),
    ).toBe(false);
    expect(isAllowedHubSignOutOrigin(null, "pvnavigator.de")).toBe(false);
  });
});

describe("speicherwert alias (apps/speicherwert)", () => {
  function production() {
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.NEXT_PUBLIC_HUB_URL;
    delete process.env.NEXT_PUBLIC_SPEICHERWERT_URL;
  }

  it("uses the production origin, the local port 3002, or an explicit override", () => {
    production();
    expect(getSpeicherwertOrigin()).toBe("https://speicherwert.pvnavigator.de");
    process.env.NODE_ENV = "development";
    expect(getSpeicherwertOrigin()).toBe("http://localhost:3002");
    process.env.NEXT_PUBLIC_SPEICHERWERT_URL = "https://preview.example.test/some/path";
    expect(getSpeicherwertOrigin()).toBe("https://preview.example.test");
  });

  it("points at the hub login with the symbolic next target", () => {
    production();
    expect(getHubLoginUrlForSpeicherwert()).toBe(
      "https://pvnavigator.de/anmelden?next=speicherwert",
    );
  });

  it("keeps the alias through the login form and resolves it to the app origin", () => {
    production();
    expect(parseAuthNextParam(AUTH_NEXT_SPEICHERWERT)).toBe("speicherwert");
    expect(parseAuthNextParam(" speicherwert ")).toBe("speicherwert");
    expect(resolvePostLoginRedirect(AUTH_NEXT_SPEICHERWERT)).toBe(
      "https://speicherwert.pvnavigator.de/",
    );
    expect(resolvePostLoginLocation(AUTH_NEXT_SPEICHERWERT)).toBe(
      "https://speicherwert.pvnavigator.de/",
    );
  });

  it("returns to the calculation workspace after the hub login (speicherwert-berechnung)", () => {
    production();
    expect(AUTH_NEXT_SPEICHERWERT_WORKSPACE).toBe("speicherwert-berechnung");
    expect(getHubLoginUrlForSpeicherwertWorkspace()).toBe(
      "https://pvnavigator.de/anmelden?next=speicherwert-berechnung",
    );
    expect(parseAuthNextParam("speicherwert-berechnung")).toBe("speicherwert-berechnung");
    expect(parseAuthNextParam(" speicherwert-berechnung ")).toBe("speicherwert-berechnung");
    expect(resolvePostLoginRedirect("speicherwert-berechnung")).toBe(
      "https://speicherwert.pvnavigator.de/berechnung",
    );
    expect(resolvePostLoginLocation("speicherwert-berechnung")).toBe(
      "https://speicherwert.pvnavigator.de/berechnung",
    );
    // The general product alias keeps resolving to the landing page at the app root.
    expect(resolvePostLoginLocation(AUTH_NEXT_SPEICHERWERT)).toBe("https://speicherwert.pvnavigator.de/");
  });

  it("follows the configured and the local app origin for the workspace alias", () => {
    process.env.NODE_ENV = "development";
    delete process.env.NEXT_PUBLIC_SPEICHERWERT_URL;
    expect(resolvePostLoginLocation("speicherwert-berechnung")).toBe("http://localhost:3002/berechnung");
    process.env.NEXT_PUBLIC_SPEICHERWERT_URL = "https://preview.example.test/some/path";
    expect(resolvePostLoginLocation("speicherwert-berechnung")).toBe("https://preview.example.test/berechnung");
  });

  it("treats the workspace alias as a fixed value, never as a prefix or a path", () => {
    production();
    for (const bad of [
      "speicherwert-berechnung/",
      "speicherwert-berechnung/../x",
      "speicherwert-berechnung:",
      "speicherwert-berechnung:https://evil.example",
      "speicherwert-berechnung@evil.example",
      "speicherwert-berechnung?next=https://evil.example",
      "speicherwert-berechnung\\evil",
      "speicherwert-berechnung\r\nLocation: https://evil.example",
      "SPEICHERWERT-BERECHNUNG-X",
      "https://speicherwert.pvnavigator.de/berechnung",
      "//speicherwert.pvnavigator.de/berechnung",
    ]) {
      expect(parseAuthNextParam(bad, "/konto")).not.toBe("speicherwert-berechnung");
      expect(resolvePostLoginRedirect(bad, "/konto")).not.toMatch(/^https?:/);
      expect(resolvePostLoginLocation(bad)).toBe("https://pvnavigator.de/konto");
    }
    // A bare path is a Hub path, never the SPEICHERWERT workspace.
    expect(resolvePostLoginLocation("/berechnung")).toBe("https://pvnavigator.de/berechnung");
  });

  it("does not accept user-controlled app URLs", () => {
    production();
    expect(resolvePostLoginRedirect("https://speicherwert.pvnavigator.de.evil/")).toBe("/");
    expect(parseAuthNextParam("speicherwert:evil", "/")).toBe("/");
    expect(resolvePostLogoutLocation("https://speicherwert.pvnavigator.de/")).toBe(
      "https://pvnavigator.de/",
    );
  });

  const ID = "ab0b27a9-30a1-469c-99ca-679aa597f80f";

  it("links to tariff entry of one calculation by id only", () => {
    production();
    expect(getSpeicherwertCalculationUrl(ID)).toBe(
      `https://speicherwert.pvnavigator.de/berechnung/${ID}`,
    );
    expect(getSpeicherwertCalculationUrl(` ${ID.toUpperCase()} `)).toBe(
      `https://speicherwert.pvnavigator.de/berechnung/${ID}`,
    );
    for (const bad of ["", "calc-pending", `${ID}/../x`, `${ID}?strompreis=1`]) {
      expect(getSpeicherwertCalculationUrl(bad)).toBeNull();
    }
  });

  it("returns to the same calculation after the hub login", () => {
    production();
    const next = `speicherwert-calculation:${ID}`;
    expect(getHubLoginUrlForSpeicherwertCalculation(ID)).toBe(
      `https://pvnavigator.de/anmelden?next=speicherwert-calculation%3A${ID}`,
    );
    expect(parseAuthNextParam(next)).toBe(next);
    expect(parseAuthNextParam(`speicherwert-calculation:${ID.toUpperCase()}`)).toBe(next);
    expect(resolvePostLoginLocation(next)).toBe(
      `https://speicherwert.pvnavigator.de/berechnung/${ID}`,
    );
  });

  it("accepts nothing but a calculation id behind the prefix", () => {
    production();
    expect(getHubLoginUrlForSpeicherwertCalculation("evil")).toBe(
      "https://pvnavigator.de/anmelden?next=speicherwert",
    );
    for (const bad of [
      "speicherwert-calculation:",
      "speicherwert-calculation:https://evil.example",
      `speicherwert-calculation:${ID}/../../x`,
      `speicherwert-calculation:${ID}@evil.example`,
    ]) {
      expect(parseAuthNextParam(bad, "/konto")).toBe("/konto");
      expect(resolvePostLoginLocation(bad)).toBe("https://pvnavigator.de/konto");
    }
  });

  const JOB = "1c7e3f0a-6b2d-4f7e-9a51-3d2c1b0a9f8e";
  const PRICING = "9f8e7d6c-5b4a-4321-8fed-cba987654321";

  it("links to one saved evaluation by its three ids", () => {
    production();
    const url = `https://speicherwert.pvnavigator.de/berechnung/${ID}?auftrag=${JOB}&bewertung=${PRICING}`;
    expect(getSpeicherwertEvaluationUrl({ calculationId: ID, jobId: JOB, pricingId: PRICING })).toBe(url);
    expect(
      getSpeicherwertEvaluationUrl({ calculationId: ID.toUpperCase(), jobId: ` ${JOB} `, pricingId: PRICING.toUpperCase() }),
    ).toBe(url);
    for (const [calculationId, jobId, pricingId] of [
      ["", JOB, PRICING],
      [ID, "", PRICING],
      [ID, JOB, "x"],
      [ID, `${JOB}&strompreis=1`, PRICING],
      [`${ID}/../x`, JOB, PRICING],
    ]) {
      expect(getSpeicherwertEvaluationUrl({ calculationId, jobId, pricingId })).toBeNull();
    }
  });

  it("returns to the same saved evaluation after the hub login", () => {
    production();
    const next = `speicherwert-evaluation:${ID}:${JOB}:${PRICING}`;
    expect(getHubLoginUrlForSpeicherwertEvaluation({ calculationId: ID, jobId: JOB, pricingId: PRICING })).toBe(
      `https://pvnavigator.de/anmelden?next=${encodeURIComponent(next)}`,
    );
    expect(parseAuthNextParam(next)).toBe(next);
    expect(parseAuthNextParam(`speicherwert-evaluation:${ID.toUpperCase()}:${JOB}:${PRICING.toUpperCase()}`)).toBe(next);
    expect(resolvePostLoginLocation(next)).toBe(
      `https://speicherwert.pvnavigator.de/berechnung/${ID}?auftrag=${JOB}&bewertung=${PRICING}`,
    );
    // Invalid job or pricing id: back to tariff entry of the same calculation.
    expect(getHubLoginUrlForSpeicherwertEvaluation({ calculationId: ID, jobId: "evil", pricingId: PRICING })).toBe(
      `https://pvnavigator.de/anmelden?next=speicherwert-calculation%3A${ID}`,
    );
  });

  it("accepts exactly three ids behind the evaluation prefix", () => {
    production();
    for (const bad of [
      "speicherwert-evaluation:",
      `speicherwert-evaluation:${ID}`,
      `speicherwert-evaluation:${ID}:${JOB}`,
      `speicherwert-evaluation:${ID}:${JOB}:${PRICING}:${ID}`,
      `speicherwert-evaluation:${ID}:${JOB}: ${PRICING}`,
      `speicherwert-evaluation:${ID}:${JOB}:https://evil.example`,
      `speicherwert-evaluation:${ID}:${JOB}:${PRICING}/../../x`,
      `speicherwert-evaluation:${ID}:${JOB}:${PRICING}@evil.example`,
    ]) {
      expect(parseAuthNextParam(bad, "/konto")).toBe("/konto");
      expect(resolvePostLoginLocation(bad)).toBe("https://pvnavigator.de/konto");
    }
  });

  it("returns to the app after hub logout", () => {
    production();
    expect(getHubSignOutUrl({ returnTo: AUTH_RETURN_SPEICHERWERT })).toBe(
      "https://pvnavigator.de/auth/sign-out?returnTo=speicherwert",
    );
    expect(resolvePostLogoutLocation(AUTH_RETURN_SPEICHERWERT)).toBe(
      "https://speicherwert.pvnavigator.de/",
    );
  });

  it("does not treat the app origin in SITE_URL as the hub", () => {
    production();
    process.env.NEXT_PUBLIC_SITE_URL = "https://speicherwert.pvnavigator.de";
    expect(getHubOrigin()).toBe("https://pvnavigator.de");
  });

  it("allows the app host to post sign-out to the hub", () => {
    expect(
      isAllowedHubSignOutOrigin("https://speicherwert.pvnavigator.de", "pvnavigator.de"),
    ).toBe(true);
  });

  it("rejects look-alike and foreign origins for hub sign-out", () => {
    for (const origin of [
      "https://speicherwert.pvnavigator.de.evil.example",
      "https://speicherwertpvnavigator.de",
      "https://evil.example",
      "null",
    ]) {
      expect(isAllowedHubSignOutOrigin(origin, "pvnavigator.de")).toBe(false);
    }
    expect(isAllowedHubSignOutOrigin(null, "pvnavigator.de")).toBe(false);
  });
});
