/**
 * B11 server groundwork, pure parts: simulation build id resolution, the
 * per-instance heavy-simulation slot and the cross-build comparison
 * (structure exact; computed kWh / EUR within 1e-6 absolute).
 */
import { BATTERY_MODEL_VERSION } from "@pv-core/calculations";
import { describe, expect, it } from "vitest";
import {
  checkSpeicherwertReadiness,
  compareAcrossBuilds,
  createHeavySimulationSlot,
  CROSS_BUILD_TOLERANCE,
  numericClassOf,
  processHeavySimulationSlot,
  resolveSimulationBuildId,
  SIMULATION_BUILD_ID_ENV,
  SPEICHERWERT_SERVER_SCHEMA,
  SpeicherwertStoreError,
} from "../src/index";

const RUNTIME = { version: "v24.22.3", arch: "x64" };

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (caught) {
    return caught instanceof SpeicherwertStoreError ? caught.code : `THROW:${(caught as Error).name}`;
  }
  return "OK";
}

describe("simulation build id", () => {
  it("uses the Vercel deployment id plus Node version and architecture", () => {
    expect(resolveSimulationBuildId({ VERCEL: "1", VERCEL_DEPLOYMENT_ID: "dpl_3EBnkfhX" }, RUNTIME)).toBe(
      "vercel:dpl_3EBnkfhX:node-v24.22.3-x64",
    );
    // A local override is ignored on Vercel: every deployment is its own build.
    expect(
      resolveSimulationBuildId(
        { VERCEL: "1", VERCEL_DEPLOYMENT_ID: "dpl_A", [SIMULATION_BUILD_ID_ENV]: "manual" },
        RUNTIME,
      ),
    ).toBe("vercel:dpl_A:node-v24.22.3-x64");
  });

  it("two deployments of the same commit are different builds", () => {
    const a = resolveSimulationBuildId({ VERCEL_DEPLOYMENT_ID: "dpl_A", VERCEL_GIT_COMMIT_SHA: "fe5fda0" }, RUNTIME);
    const b = resolveSimulationBuildId({ VERCEL_DEPLOYMENT_ID: "dpl_B", VERCEL_GIT_COMMIT_SHA: "fe5fda0" }, RUNTIME);
    expect(a).not.toBe(b);
  });

  it("uses the explicit local id outside Vercel and includes the runtime", () => {
    expect(resolveSimulationBuildId({ [SIMULATION_BUILD_ID_ENV]: "fe5fda0-prod" }, { version: "v24.24.0", arch: "arm64" }))
      .toBe("local:fe5fda0-prod:node-v24.24.0-arm64");
  });

  it("fails explicitly instead of falling back", () => {
    expect(codeOf(() => resolveSimulationBuildId({}, RUNTIME))).toBe("PVN_SPEICHERWERT_BUILD_ID_MISSING");
    expect(codeOf(() => resolveSimulationBuildId({ VERCEL: "1", [SIMULATION_BUILD_ID_ENV]: "x" }, RUNTIME)))
      .toBe("PVN_SPEICHERWERT_BUILD_ID_MISSING");
    expect(codeOf(() => resolveSimulationBuildId({ [SIMULATION_BUILD_ID_ENV]: "has space" }, RUNTIME)))
      .toBe("PVN_SPEICHERWERT_BUILD_ID");
  });
});

describe("heavy-simulation slot", () => {
  it("admits one holder; a stale release never frees a later holder", () => {
    const slot = createHeavySimulationSlot();
    const release = slot.tryEnter("job-1");
    expect(release).not.toBeNull();
    expect(slot.tryEnter("job-2")).toBeNull();
    expect(slot.active).toBe("job-1");
    release!();
    const next = slot.tryEnter("job-2")!;
    release!(); // stale, second call
    expect(slot.active).toBe("job-2");
    expect(slot.tryEnter("job-3")).toBeNull();
    next();
    expect(slot.active).toBeNull();
  });

  it("the process slot is shared through globalThis", () => {
    expect(processHeavySimulationSlot()).toBe(processHeavySimulationSlot());
  });
});

describe("cross-build comparison", () => {
  const ledger = () => ({
    capacityCurveId: "usable-capacity-linear-100-80-70-v1",
    nominalCapacitiesKwh: [3, 6],
    backupReserveKwh: 0,
    baseline: { mean: { gridImportKwh: 3000.123456789, gridExportKwh: 5000.5 } },
    results: [
      {
        nominalCapacityKwh: 3,
        operatingYear: 1,
        stateOfHealth: 0.99,
        effectiveCapacityKwh: 2.97,
        powerLimitKw: 2.5,
        reserveCoversCapacity: false,
        weatherYears: [{ weatherYear: 2006, evHomeKwh: 1745.3800771948543, batteryLossesKwh: 120.25 }],
        mean: { avoidedImportKwh: 900.1, lostExportKwh: 950.2 },
      },
    ],
  });

  it("classifies numbers by property name", () => {
    expect(numericClassOf("gridImportKwh")).toBe("kwh");
    expect(numericClassOf("meterBalanceErrorKwh")).toBe("kwh");
    expect(numericClassOf("cumulativeBenefit15Eur")).toBe("eur");
    expect(numericClassOf("importPriceEurPerKwh")).toBe("exact");
    expect(numericClassOf("nominalCapacityKwh")).toBe("exact");
    expect(numericClassOf("effectiveCapacityKwh")).toBe("exact");
    expect(numericClassOf("stateOfHealth")).toBe("exact");
    expect(numericClassOf("annualPriceGrowth")).toBe("exact");
  });

  it("identical documents are equal with zero differences", () => {
    const r = compareAcrossBuilds(ledger(), ledger());
    expect(r.equal).toBe(true);
    expect(r.numeric.differing).toEqual({ kwh: 0, eur: 0 });
    expect(r.numeric.compared.kwh).toBe(6);
  });

  it("accepts last-bit drift (measured Vercel vs local magnitude) and reports it", () => {
    const b = ledger();
    b.results[0].weatherYears[0].evHomeKwh = 1745.380077194854; // first differing field, 2026-12-15
    b.results[0].weatherYears[0].batteryLossesKwh += 6.9e-11;
    const r = compareAcrossBuilds(ledger(), b);
    expect(r.equal).toBe(true);
    expect(r.numeric.differing.kwh).toBe(2);
    expect(r.numeric.maxAbsDiff.kwh).toBeGreaterThan(0);
    expect(r.numeric.maxAbsDiff.kwh).toBeLessThan(1e-9);
  });

  it("flags kWh differences above 1e-6 and EUR differences above 1e-6", () => {
    const b = ledger();
    b.baseline.mean.gridImportKwh += 2e-6;
    b.results[0].mean.lostExportKwh += 0.9e-6;
    const r = compareAcrossBuilds(ledger(), b);
    expect(r.structure.equal).toBe(true);
    expect(r.numeric.withinTolerance).toBe(false);
    expect(r.numeric.violations.map((v) => [v.path, v.unit])).toEqual([["baseline.mean.gridImportKwh", "kWh"]]);

    const money = (v: number) => ({ capacities: [{ nominalCapacityKwh: 3, cumulativeBenefit15Eur: v, annual: [{ importPriceEurPerKwh: 0.34 }] }] });
    expect(compareAcrossBuilds(money(1234.5), money(1234.5 + 0.9e-6)).equal).toBe(true);
    const eur = compareAcrossBuilds(money(1234.5), money(1234.5 + 2e-6));
    expect(eur.numeric.violations.map((v) => v.unit)).toEqual(["EUR"]);
    expect(CROSS_BUILD_TOLERANCE).toEqual({ kwh: 1e-6, eur: 1e-6 });
  });

  it("checks structure exactly and separately from numeric tolerance", () => {
    const axis = ledger();
    axis.results[0].effectiveCapacityKwh += 1e-12; // axis value: no tolerance
    const r1 = compareAcrossBuilds(ledger(), axis);
    expect(r1.structure.equal).toBe(false);
    expect(r1.numeric.withinTolerance).toBe(true);
    expect(r1.structure.differences[0].path).toBe("results[0].effectiveCapacityKwh");

    const extraKey = { ...ledger(), zeroStorageBaselineVersion: "zero-storage-baseline/v2" };
    expect(compareAcrossBuilds(ledger(), extraKey).structure.differences.map((d) => d.path)).toEqual([
      "zeroStorageBaselineVersion",
    ]);
    const shorter = ledger();
    shorter.nominalCapacitiesKwh = [3];
    expect(compareAcrossBuilds(ledger(), shorter).structure.differences[0].path).toBe("nominalCapacitiesKwh.length");
    const typed = ledger() as Record<string, unknown>;
    typed.backupReserveKwh = "0";
    expect(compareAcrossBuilds(ledger(), typed).structure.equal).toBe(false);
    const flag = ledger();
    flag.results[0].reserveCoversCapacity = true;
    expect(compareAcrossBuilds(ledger(), flag).structure.differenceCount).toBe(1);
    const nan = ledger();
    nan.baseline.mean.gridExportKwh = Number.NaN;
    expect(compareAcrossBuilds(ledger(), nan).structure.equal).toBe(false);
  });
});

describe("server readiness (database answers stubbed)", () => {
  const env = { VERCEL: "1", VERCEL_DEPLOYMENT_ID: "dpl_X", SUPABASE_SERVICE_ROLE_KEY: "present" };
  const answering = (data: unknown, message?: string) => ({
    rpc: async () => ({ data: message ? null : data, error: message ? { message } : null }),
  });

  const current = {
    schema: "speicherwert-server/3",
    sourceBatteryModelVersion: BATTERY_MODEL_VERSION,
    migrations: ["20261226120000", "20270101120000"],
  };

  it("is ready only with the current schema, a key and a build id", async () => {
    expect(await checkSpeicherwertReadiness({ serviceClient: answering(current), env }))
      .toEqual({ ready: true, problems: [], limitations: [], buildIdSource: "vercel", simulationBuildId: expect.stringMatching(/^vercel:dpl_X:node-/) });
    expect((await checkSpeicherwertReadiness({ serviceClient: answering({ schema: "speicherwert-server/1" }), env })).problems)
      .toEqual(["database-schema-outdated"]);
    expect((await checkSpeicherwertReadiness({
      serviceClient: answering(null, "Could not find the function public.speicherwert_server_readiness without parameters in the schema cache"),
      env,
    })).problems).toEqual(["database-schema-missing"]);
    expect((await checkSpeicherwertReadiness({ serviceClient: answering(null, "fetch failed"), env })).problems)
      .toEqual(["database-unreachable"]);
    // On Vercel without a deployment id the build cannot be identified.
    expect((await checkSpeicherwertReadiness({
      serviceClient: answering(current),
      env: { VERCEL: "1", SUPABASE_SERVICE_ROLE_KEY: "present" },
    })).problems).toEqual(["build-id-unavailable"]);
  });

  it("names a missing EV-first baseline v3 migration without blocking the other charging modes", async () => {
    const unlisted = { schema: current.schema, sourceBatteryModelVersion: current.sourceBatteryModelVersion };
    for (const answer of [{ ...current, migrations: ["20261226120000"] }, { ...current, migrations: "x" }, unlisted]) {
      expect(await checkSpeicherwertReadiness({ serviceClient: answering(answer), env })).toMatchObject({
        ready: true,
        problems: [],
        limitations: ["ev-first-baseline-migration-missing"],
      });
    }
    // Unknown while the database does not answer: the real problem is reported alone.
    expect((await checkSpeicherwertReadiness({ serviceClient: answering(null, "fetch failed"), env })).limitations).toEqual([]);
  });

  it("detects a missing battery model 1.3.1 migration (marker /2, as before it)", async () => {
    // Database without migration 20261226120000: marker /2, no model field.
    const before = await checkSpeicherwertReadiness({
      serviceClient: answering({ schema: "speicherwert-server/2", migrations: ["20261215130000"] }),
      env,
    });
    expect(before.ready).toBe(false);
    expect(before.problems).toEqual(["database-schema-outdated"]);
  });

  it("requires the database source policy to accept this build's battery model", async () => {
    // Right marker but a policy for another model (e.g. a later bump whose migration is missing).
    const other = await checkSpeicherwertReadiness({
      serviceClient: answering({ schema: "speicherwert-server/3", sourceBatteryModelVersion: "1.2.0" }),
      env,
    });
    expect(other.problems).toEqual(["database-schema-outdated"]);
    // A database still on the uncorrected 1.3.0 policy (local test databases only).
    const uncorrected = await checkSpeicherwertReadiness({
      serviceClient: answering({ schema: "speicherwert-server/3", sourceBatteryModelVersion: "1.3.0" }),
      env,
    });
    expect(uncorrected.problems).toEqual(["database-schema-outdated"]);
    const absent = await checkSpeicherwertReadiness({
      serviceClient: answering({ schema: "speicherwert-server/3" }),
      env,
    });
    expect(absent.problems).toEqual(["database-schema-outdated"]);
  });

  it("pins the marker to the 1.3.1 migration", () => {
    expect(SPEICHERWERT_SERVER_SCHEMA).toBe("speicherwert-server/3");
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
  });
});
