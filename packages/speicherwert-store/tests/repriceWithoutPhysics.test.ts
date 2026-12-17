/**
 * Repricing reads the completed ledger and runs economics only. The shared
 * physics entry points are replaced by throwing mocks; reader and trusted
 * writer are in-memory fakes serving one completed job, so no database is
 * involved. Reads go through the session reader, the pricing write through
 * the writer with the verified user id.
 */
import { describe, expect, it, vi } from "vitest";
import { BATTERY_MODEL_VERSION } from "@pv-core/calculations";
import { calculateStorageBenefitScenarios } from "@energy-economics/core";

vi.mock("@energy-simulation/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@energy-simulation/core")>();
  const forbidden = (name: string) =>
    vi.fn(() => {
      throw new Error(`physics entry point ${name} called during repricing`);
    });
  return {
    ...actual,
    prepareScenario: forbidden("prepareScenario"),
    runScenarioKernel: forbidden("runScenarioKernel"),
    simulateOperatingYears: forbidden("simulateOperatingYears"),
    loadHourlyPvByYear: forbidden("loadHourlyPvByYear"),
  };
});

import * as simulation from "@energy-simulation/core";
import { buildJobInput } from "../src/jobInput";
import { ledgerHeaderOf, ledgerManifestSha256, ledgerYearsOf } from "../src/ledger";
import { canonicalJson, encodeJsonPayload, PAYLOAD_CAPS, sha256Hex } from "../src/payloadCodec";
import { loadPricings, loadStoredPricedJob, priceCompletedJob } from "../src/jobFlow";
import { SpeicherwertStoreError } from "../src/rpc";
import type { SpeicherwertRpcClient, SpeicherwertServerContext } from "../src/rpc";
import { seasonalPv, storedInput, yieldToEventLoop } from "./fixtures";

describe("repricing a completed ledger", () => {
  it("uses only the stored ledger and economics", async () => {
    const actual = await vi.importActual<typeof import("@energy-simulation/core")>("@energy-simulation/core");
    const source = {
      id: "00000000-0000-0000-0000-0000000000aa",
      input: storedInput({ backupReserveKwh: 0 }),
      result_snapshot: { householdLoadPipeline: "h25-dynamized-v1" },
      result_schema_version: "speicher-grenze-result/v3",
      battery_model_version: BATTERY_MODEL_VERSION,
    };
    const jobInput = buildJobInput({
      source, latitude: 48.14, longitude: 11.58, locationProvenance: "source-pv-weather",
      pv: { source: "source-calculation", sha256: sha256Hex("pv") }, nominalCapacitiesKwh: [3, 6],
      simulationBuildId: "local:test-build-1:node-v24-arm64",
    });
    const scenario = await actual.prepareScenario({
      annualConsumptionKWh: 4500, pvSystemKwP: 9, latitude: 48.14, longitude: 11.58,
      tiltDeg: 30, azimuthDeg: 180, years: jobInput.simulation.weatherYears,
      getPvForYear: (y) => seasonalPv(y), householdLoadPipeline: "h25-dynamized-v1",
    });
    const ledger = await actual.simulateOperatingYears(scenario, {
      nominalCapacitiesKwh: [3, 6], onProgress: yieldToEventLoop,
    });

    const pvSha = sha256Hex("pv");
    const header = encodeJsonPayload(ledgerHeaderOf(ledger), PAYLOAD_CAPS.header);
    const years = ledgerYearsOf(ledger).map((doc) => ({ doc, e: encodeJsonPayload(doc, PAYLOAD_CAPS.year) }));
    const manifest = ledgerManifestSha256(
      header.contentSha256,
      years.map(({ doc, e }) => ({ operatingYear: doc.operatingYear, contentSha256: e.contentSha256 })),
    );
    const stored: Array<Record<string, unknown>> = [];
    const calls: string[] = [];
    const writes: string[] = [];
    const userId = "00000000-0000-0000-0000-0000000000bb";
    const reader: SpeicherwertRpcClient = {
      rpc: async (fn, args) => {
        calls.push(fn);
        switch (fn) {
          case "load_speicherwert_job":
            return { data: {
              job_id: "job-1", status: "complete", source_calculation_id: source.id,
              job_input: JSON.parse(JSON.stringify(jobInput)), source_ev_first: false,
              pv_source: "source-calculation", pv_sha256: pvSha, header_content_sha256: header.contentSha256,
              ledger_sha256: manifest, ledger_years: years.map((y) => y.doc.operatingYear),
            }, error: null };
          case "load_speicherwert_ledger":
            return { data: [
              { part: "header", operating_year: null, format_version: "speicherwert-ledger-header/v1",
                payload_base64: header.base64, sha256: header.sha256, content_sha256: header.contentSha256,
                uncompressed_bytes: header.uncompressedBytes, compressed_bytes: header.compressedBytes,
                header_content_sha256: header.contentSha256, pv_sha256: pvSha },
              ...years.map(({ doc, e }) => ({
                part: "year", operating_year: doc.operatingYear, format_version: "speicherwert-ledger-year/v1",
                payload_base64: e.base64, sha256: e.sha256, content_sha256: e.contentSha256,
                uncompressed_bytes: e.uncompressedBytes, compressed_bytes: e.compressedBytes,
                header_content_sha256: header.contentSha256, pv_sha256: pvSha,
              })),
            ], error: null };
          case "load_speicherwert_pricings":
            return { data: stored.map((a, i) => ({
              pricing_id: `p${i + 1}`, assumptions: a.p_assumptions, economics_version: a.p_economics_version,
              ledger_sha256: a.p_ledger_sha256, format_version: a.p_format_version,
              payload_base64: a.p_payload_base64, sha256: a.p_sha256, content_sha256: a.p_content_sha256,
              uncompressed_bytes: a.p_uncompressed_bytes, compressed_bytes: 0,
              created_at: `2026-12-1${i + 5}T10:00:00+00:00`,
            })), error: null };
          default:
            return { data: null, error: { message: `unexpected read RPC ${fn}` } };
        }
      },
    };
    const writerClient: SpeicherwertRpcClient = {
      rpc: async (fn, args) => {
        writes.push(fn);
        if (fn !== "store_speicherwert_pricing" || args?.p_user_id !== userId) {
          return { data: null, error: { message: `unexpected write RPC ${fn}` } };
        }
        stored.push(args);
        return { data: { pricing_id: `p${stored.length}`, status: "stored" }, error: null };
      },
    };
    const ctx: SpeicherwertServerContext = { reader, writer: { client: writerClient, userId } };

    const assumptions = {
      importTariff: { grossVariablePriceEurPerKwh: 0.34 },
      feedInTariff: { segments: [{ fromOperatingYear: 1, toOperatingYear: 15, eurPerKwh: 0.0786 }] },
    };
    const priced = await priceCompletedJob(ctx, "job-1", assumptions);
    const again = await priceCompletedJob(ctx, "job-1", {
      ...assumptions, importTariff: { grossVariablePriceEurPerKwh: 0.40 },
    });

    expect(canonicalJson(priced.document.scenarios)).toBe(
      canonicalJson(calculateStorageBenefitScenarios(ledger, assumptions)),
    );
    expect(priced.document.ledgerSha256).toBe(manifest);
    expect(again.document.scenarios[0].capacities[0].cumulativeBenefit15Eur).not.toBe(
      priced.document.scenarios[0].capacities[0].cumulativeBenefit15Eur,
    );
    expect(stored[0].p_ledger_sha256).toBe(manifest);
    expect(new Set(calls)).toEqual(new Set(["load_speicherwert_job", "load_speicherwert_ledger"]));
    expect(writes).toEqual(["store_speicherwert_pricing", "store_speicherwert_pricing"]);
    for (const name of ["prepareScenario", "runScenarioKernel", "simulateOperatingYears", "loadHourlyPvByYear"] as const) {
      expect(vi.mocked(simulation[name])).not.toHaveBeenCalled();
    }
    const loaded = await loadPricings(reader, "job-1");
    expect(loaded.map((p) => canonicalJson(p.document))).toEqual([priced.document, again.document].map(canonicalJson));
    expect(loaded.map((p) => p.createdAt)).toEqual(["2026-12-15T10:00:00+00:00", "2026-12-16T10:00:00+00:00"]);

    // Reopening a saved evaluation: reads only, the exact stored pricing, ids checked together.
    calls.length = 0;
    const reopened = await loadStoredPricedJob(reader, { sourceCalculationId: source.id, jobId: "job-1", pricingId: "p1" });
    expect(canonicalJson(reopened.document)).toBe(canonicalJson(priced.document));
    expect(reopened.status).toBe("unchanged");
    expect(reopened.createdAt).toBe("2026-12-15T10:00:00+00:00");
    expect(reopened.assumptions).toMatchObject(assumptions);
    expect(reopened.ledger.results.length).toBe(ledger.results.length);
    expect(new Set(calls)).toEqual(new Set(["load_speicherwert_job", "load_speicherwert_pricings", "load_speicherwert_ledger"]));
    expect(writes).toEqual(["store_speicherwert_pricing", "store_speicherwert_pricing"]);
    const codeOf = async (promise: Promise<unknown>) => {
      try {
        await promise;
        return "OK";
      } catch (caught) {
        return caught instanceof SpeicherwertStoreError ? caught.code : String(caught);
      }
    };
    expect(await codeOf(loadStoredPricedJob(reader, {
      sourceCalculationId: "00000000-0000-0000-0000-0000000000cc", jobId: "job-1", pricingId: "p1",
    }))).toBe("PVN_SPEICHERWERT_NOT_FOUND");
    expect(await codeOf(loadStoredPricedJob(reader, { sourceCalculationId: source.id, jobId: "job-1", pricingId: "p9" })))
      .toBe("PVN_SPEICHERWERT_NOT_FOUND");
    for (const name of ["prepareScenario", "runScenarioKernel", "simulateOperatingYears", "loadHourlyPvByYear"] as const) {
      expect(vi.mocked(simulation[name])).not.toHaveBeenCalled();
    }
  }, 120_000);
});
