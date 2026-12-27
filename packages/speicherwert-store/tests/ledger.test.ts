/**
 * Ledger split/assemble and the physics-free validator, on a small real
 * simulation (2 weather years, 3 capacities spanning both power classes).
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  mergeOperatingYearResults,
  operatingYearWindows,
  prepareScenario,
  simulateOperatingYears,
  type OperatingYearSimulationResult,
} from "@energy-simulation/core";
import { BATTERY_MODEL_VERSION, DEFAULT_BATTERY_SPEC } from "@pv-core/calculations";
import {
  assembleLedger,
  ledgerHeaderOf,
  ledgerManifestSha256,
  ledgerYearsOf,
  validateLedger,
  type LedgerExpectation,
} from "../src/ledger";
import { assertJobInputRunnable, buildJobInput, SpeicherwertJobInputError } from "../src/jobInput";
import { canonicalJson, encodeJsonPayload, decodeJsonPayload, PAYLOAD_CAPS, sha256Hex } from "../src/payloadCodec";
import { seasonalPv, storedInput, yieldToEventLoop } from "./fixtures";

const WEATHER = [2018, 2019];
const CAPS = [3, 6, 10];
let full: OperatingYearSimulationResult;
let expectation: LedgerExpectation;

async function simulate(operatingYears?: number[]) {
  const scenario = await prepareScenario({
    annualConsumptionKWh: 4500,
    pvSystemKwP: 9,
    latitude: 48.14,
    longitude: 11.58,
    tiltDeg: 30,
    azimuthDeg: 180,
    years: WEATHER,
    getPvForYear: (y) => seasonalPv(y),
    householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  });
  return simulateOperatingYears(scenario, {
    nominalCapacitiesKwh: CAPS,
    operatingYears,
    backupReserveKwh: 1.5,
    onProgress: yieldToEventLoop,
  });
}

function clone<T>(v: T): T {
  return structuredClone(v);
}

beforeAll(async () => {
  full = await simulate();
  expectation = {
    operatingYears: full.operatingYears,
    weatherYears: WEATHER,
    nominalCapacitiesKwh: CAPS,
    capacityCurveId: "usable-capacity-linear-100-80-70-v1",
    capacitySampling: "mid-year",
    batteryModelVersion: BATTERY_MODEL_VERSION,
    backupReserveKwh: 1.5,
    evFirst: false,
    zeroStorageBaselineVersion: "zero-storage-baseline/v2",
  };
}, 120_000);

describe("ledger persistence form", () => {
  it("split → encode → decode → assemble reproduces the simulation bit for bit", () => {
    const header = decodeJsonPayload(
      encodeJsonPayload(ledgerHeaderOf(full), PAYLOAD_CAPS.header).base64,
      { ...encodeJsonPayload(ledgerHeaderOf(full), PAYLOAD_CAPS.header), maxUncompressed: PAYLOAD_CAPS.header.maxUncompressed },
    );
    const years = ledgerYearsOf(full).reverse().map((doc) => {
      const e = encodeJsonPayload(doc, PAYLOAD_CAPS.year);
      return decodeJsonPayload(e.base64, { ...e, maxUncompressed: PAYLOAD_CAPS.year.maxUncompressed });
    });
    const assembled = assembleLedger(header as never, years as never);
    expect(canonicalJson(assembled)).toBe(canonicalJson(full));
    expect(Object.keys(assembled)).toEqual(Object.keys(full));
  });

  it("chunked windows assemble to the single run", async () => {
    const parts = [];
    for (const w of operatingYearWindows(5, full.operatingYears)) parts.push(await simulate(w));
    const docs = parts.flatMap(ledgerYearsOf);
    for (const p of parts) expect(canonicalJson(ledgerHeaderOf(p))).toBe(canonicalJson(ledgerHeaderOf(full)));
    expect(canonicalJson(assembleLedger(ledgerHeaderOf(parts[0]), docs))).toBe(canonicalJson(full));
    expect(canonicalJson(mergeOperatingYearResults(parts))).toBe(canonicalJson(full));
  }, 120_000);

  it("manifest digest follows the SQL definition", () => {
    const h = sha256Hex("h");
    const ys = [2, 1].map((t) => ({ operatingYear: t, contentSha256: sha256Hex(`y${t}`) }));
    expect(ledgerManifestSha256(h, ys)).toBe(
      sha256Hex(`speicherwert-ledger-manifest/v1\nheader:${h}\nyear:1:${sha256Hex("y1")}\nyear:2:${sha256Hex("y2")}`),
    );
  });
});

describe("validateLedger", () => {
  it("passes the real ledger and reports the balance residual", () => {
    const report = validateLedger(full, expectation);
    expect(report.status).toBe("passed");
    expect(report.rowsChecked).toBe(15 * CAPS.length * WEATHER.length);
    expect(report.maxAbsMeterBalanceErrorKwh).toBeLessThanOrEqual(1e-6);
  });

  const tamper: Array<[string, (l: OperatingYearSimulationResult) => void]> = [
    ["missing operating year", (l) => { l.operatingYears.pop(); l.results.splice(-CAPS.length); }],
    ["avoided import", (l) => { l.results[4].weatherYears[1].avoidedImportKwh += 1e-9; }],
    ["lost export", (l) => { l.results[7].weatherYears[0].lostExportKwh -= 1e-9; }],
    ["mean", (l) => { l.results[10].mean.avoidedImportKwh *= 1 + 1e-15; }],
    ["meter balance", (l) => { l.results[2].weatherYears[0].gridExportKwh += 0.01; l.results[2].weatherYears[0].lostExportKwh -= 0.01; }],
    ["state of health", (l) => { l.results[0].stateOfHealth = 1; }],
    ["power limit", (l) => { l.results[0].powerLimitKw = 5; }],
    ["reserve flag", (l) => { l.results[0].reserveCoversCapacity = !l.results[0].reserveCoversCapacity; }],
    ["baseline import", (l) => { l.baseline.weatherYears[0].gridImportKwh += 1e-9; }],
    ["baseline marker on non-EV-first", (l) => { l.zeroStorageBaselineVersion = "zero-storage-baseline/v2" as never; }],
    ["capacity order", (l) => { [l.results[0], l.results[1]] = [l.results[1], l.results[0]]; }],
    ["PV differs from baseline", (l) => { l.results[5].weatherYears[0].pvKwh += 1; }],
  ];
  it.each(tamper)("rejects tampered %s", (_label, mutate) => {
    const copy = clone(full);
    mutate(copy);
    expect(() => validateLedger(copy, expectation)).toThrow();
  });

  it("counts the reserve restoration as purchased electricity (model ≥ 1.3.0)", () => {
    const withReserve = full.results.filter((r) => r.nominalCapacityKwh > 0);
    expect(withReserve.every((r) => r.weatherYears.every((w) => w.gridToReserveKwh !== undefined))).toBe(true);
    for (const r of withReserve) {
      for (const w of r.weatherYears) {
        expect(w.gridToReserveKwh!).toBeGreaterThan(0);
        expect(w.gridImportKwh).toBe(w.gridToHouseholdKwh + w.gridToAuxiliaryKwh + w.gridToReserveKwh!);
      }
    }
  });

  it("rejects a reserve-import figure that is not part of the import, or missing in a ≥ 1.3.0 ledger", () => {
    const inflated = clone(full);
    inflated.results[3].weatherYears[0].gridToReserveKwh! += 1e-6;
    expect(() => validateLedger(inflated, expectation)).toThrow();
    const missing = clone(full);
    delete (missing.results[3].weatherYears[0] as { gridToReserveKwh?: number }).gridToReserveKwh;
    expect(() => validateLedger(missing, expectation)).toThrow();
  });

  it("a ledger stamped with the pre-1.3.0 model must not carry reserve imports", () => {
    const legacy = clone(full);
    (legacy as { batteryModelVersion: string }).batteryModelVersion = "1.2.0";
    expect(() => validateLedger(legacy, expectation)).toThrow();
  });

  it("still validates a stored 1.2.0 ledger (no reserve field, import = household + auxiliary)", async () => {
    // Format test: without a reserve the reserve import is exactly 0, so
    // removing the field gives the stored 1.2.0 format. The figures come from
    // the current model (1.3.1 differs numerically from 1.2.0 where the
    // battery fills); the validator checks structure and balances, not the
    // model's arithmetic.
    const scenario = await prepareScenario({
      annualConsumptionKWh: 4500, pvSystemKwP: 9, latitude: 48.14, longitude: 11.58, tiltDeg: 30, azimuthDeg: 180,
      years: WEATHER, getPvForYear: (y) => seasonalPv(y), householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
    });
    const reserveFree = await simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: CAPS, operatingYears: [1, 2], backupReserveKwh: 0, onProgress: yieldToEventLoop,
    });
    const legacy = clone(reserveFree);
    (legacy as { batteryModelVersion: string }).batteryModelVersion = "1.2.0";
    for (const r of legacy.results) {
      expect(r.mean.gridToReserveKwh).toBe(0);
      delete (r.mean as { gridToReserveKwh?: number }).gridToReserveKwh;
      for (const w of r.weatherYears) {
        expect(w.gridToReserveKwh).toBe(0);
        delete (w as { gridToReserveKwh?: number }).gridToReserveKwh;
      }
    }
    const legacyExpectation = { ...expectation, operatingYears: [1, 2], backupReserveKwh: 0, batteryModelVersion: "1.2.0" };
    expect(validateLedger(legacy, legacyExpectation).status).toBe("passed");
    // The same rows stamped with the current model must carry the field.
    expect(() => validateLedger({ ...legacy, batteryModelVersion: BATTERY_MODEL_VERSION }, { ...legacyExpectation, batteryModelVersion: BATTERY_MODEL_VERSION })).toThrow();
  });

  it("rejects a ledger whose parameters differ from the job", () => {
    expect(() => validateLedger(full, { ...expectation, backupReserveKwh: 0 })).toThrow(/reserve/i);
    expect(() => validateLedger(full, { ...expectation, nominalCapacitiesKwh: [3, 6] })).toThrow();
    expect(() => validateLedger(full, { ...expectation, evFirst: true })).toThrow(/EV-first/);
  });
});

describe("job input drift guard", () => {
  const source = {
    id: "00000000-0000-0000-0000-000000000001",
    input: storedInput(),
    result_snapshot: { householdLoadPipeline: "h25-dynamized-v1" },
    result_schema_version: "speicher-grenze-result/v3",
    battery_model_version: BATTERY_MODEL_VERSION,
  };
  const base = buildJobInput({
    source, latitude: 48.14, longitude: 11.58, locationProvenance: "source-pv-weather",
    pv: { source: "source-calculation", sha256: "a".repeat(64) },
    simulationBuildId: "local:test-build-1:node-v24-arm64",
  });

  it("records the simulation build id in the job input (job identity) and refuses an invalid one", () => {
    expect(base.simulation.buildId).toBe("local:test-build-1:node-v24-arm64");
    const other = buildJobInput({
      source, latitude: 48.14, longitude: 11.58, locationProvenance: "source-pv-weather",
      pv: { source: "source-calculation", sha256: "a".repeat(64) },
      simulationBuildId: "local:test-build-2:node-v24-arm64",
    });
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(base));
    for (const bad of ["", " x", "a b", "x".repeat(201), "-leading-dash"]) {
      expect(() =>
        buildJobInput({
          source, latitude: 48.14, longitude: 11.58, locationProvenance: "source-pv-weather",
          pv: { source: "source-calculation", sha256: "a".repeat(64) }, simulationBuildId: bad,
        }),
      ).toThrow(/build id/);
    }
  });

  it("accepts the job input built by the current code (also after jsonb key reordering)", () => {
    const reordered = JSON.parse(JSON.stringify(base));
    reordered.simulation.batterySpec = Object.fromEntries(Object.entries(base.simulation.batterySpec).reverse());
    expect(() => assertJobInputRunnable(reordered)).not.toThrow();
    expect(base.simulation.nominalCapacitiesKwh).toEqual(Array.from({ length: 28 }, (_, i) => i + 3));
    expect(base.simulation.chunkOperatingYears).toBe(5);
  });

  it.each([
    ["battery model", (j: typeof base) => { j.simulation.batteryModelVersion = "1.1.0"; }],
    ["battery spec", (j: typeof base) => { j.simulation.batterySpec = { ...DEFAULT_BATTERY_SPEC, auxiliaryPowerW: 10 }; }],
    ["baseline version", (j: typeof base) => { j.simulation.zeroStorageBaselineVersion = "zero-storage-baseline/v1"; }],
    ["capacity curve", (j: typeof base) => { j.simulation.capacityCurveId = "unknown"; }],
    ["reserve", (j: typeof base) => { j.simulation.backupReserveKwh = 2; }],
  ])("refuses a job whose %s differs from the code", (_label, mutate) => {
    const copy = structuredClone(base);
    mutate(copy);
    expect(() => assertJobInputRunnable(copy)).toThrow();
  });

  it("refuses an unknown household-load pipeline token", () => {
    expect(() =>
      buildJobInput({
        source: { ...source, result_snapshot: { householdLoadPipeline: "h25-unknown" } },
        latitude: 1, longitude: 1, locationProvenance: "source-pv-weather",
        pv: { source: "source-calculation", sha256: "a".repeat(64) },
        simulationBuildId: "local:test-build-1:node-v24-arm64",
      }),
    ).toThrow();
    expect(SpeicherwertJobInputError).toBeDefined();
  });
});
