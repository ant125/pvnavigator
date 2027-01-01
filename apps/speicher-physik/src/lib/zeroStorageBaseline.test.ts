import { describe, expect, it } from "vitest";
import { evClock, evWindowBounded } from "@ev-profile/loader";
import type {
  HouseholdCalculationInput,
  HouseholdCalculationPayload,
} from "@/app/(speicher)/calculate/runHouseholdCalculation";
import { commuterEvInput } from "@/test/evFixtures";
import {
  BATTERY_MODEL_VERSION,
  STEPS_PER_NON_LEAP_YEAR_15,
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "../../../../packages/pv-core";
import {
  type CalculateSpeicherResultOutput,
  calculateSpeicherResult,
} from "./calculateSpeicherResult";
import { parseHistoricalSpeicherReport } from "./historicalSpeicherReport";
import { mapCompletedCalculation } from "./persistCompletedCalculation";
import {
  ZERO_STORAGE_BASELINE_SNAPSHOT_KEY,
  ZeroStorageBaselineError,
  assessZeroStorageBaselineReuse,
  readZeroStorageBaselineVersion,
} from "./zeroStorageBaseline";

const V2 = "zero-storage-baseline/v2";
const V3 = "zero-storage-baseline/v3";

function syntheticPv15(): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const hour = Math.floor(i / 4) % 24;
    out[i] = hour >= 8 && hour < 16 ? 0.15 : 0;
  }
  return out;
}

const window = evWindowBounded(evClock(18, 0), evClock(16, 0));
const EV_FIRST = commuterEvInput({
  chargingStrategy: "pv-surplus",
  homeWindow: { WD: window, SA: window, SU: window },
  workplace: { enabled: false },
  maxHomeChargePowerKw: 3.7,
  reserveKwh: 10,
});

const EV_MODES = {
  "EV-first PV-surplus": EV_FIRST,
  "storage-first automatic": commuterEvInput({
    chargingStrategy: "pv-surplus",
    phaseMode: "automatic",
  }),
  Standardladen: commuterEvInput(),
  "no EV": { enabled: false as const },
};

const formInput = (ev: HouseholdCalculationInput["ev"]): HouseholdCalculationInput => ({
  annualConsumptionKWh: 4000,
  pvSystemKwP: 10,
  street: "Musterstraße",
  houseNumber: "1",
  postalCode: "80331",
  city: "München",
  tiltDeg: 35,
  azimuthDeg: 180,
  pvSurfaces: [{ systemSizeKwP: 10, tiltDeg: 35, azimuthDeg: 180 }],
  heatPumpEnabled: false,
  ev,
  backupReserveKwh: 0,
});

/** Same payload construction as runHouseholdCalculation. */
function payloadFrom(output: CalculateSpeicherResultOutput): HouseholdCalculationPayload {
  return {
    verifiedResult: output.verifiedResult,
    speicherGrenz: output.speicherGrenz,
    robustness: output.robustness,
    ...(output.robustnessContinuation
      ? { robustnessContinuation: output.robustnessContinuation }
      : {}),
    wasserWasserRobustness: output.wasserWasserRobustness,
    displayAddress: "Musterstraße 1, 80331 München",
    heatPump: output.heatPump,
    ev: output.ev,
    dayProfiles: output.dayProfiles,
    householdLoadPipeline: output.householdLoadPipeline,
    ...(output.zeroStorageBaselineVersion
      ? { zeroStorageBaselineVersion: output.zeroStorageBaselineVersion }
      : {}),
  };
}

async function snapshotRow(ev: HouseholdCalculationInput["ev"]) {
  const pv = syntheticPv15();
  const output = await calculateSpeicherResult({
    annualConsumptionKWh: 4000,
    pvSystemKwP: 10,
    latitude: 48.14,
    longitude: 11.58,
    tiltDeg: 35,
    azimuthDeg: 180,
    batterySizes: [5, 10],
    ev,
    getPvForYear: () => pv,
    years: [2019],
    householdRobustness: "separate",
  });
  const mapped = mapCompletedCalculation({
    userId: "11111111-1111-4111-8111-111111111111",
    input: formInput(ev),
    payload: payloadFrom(output),
  });
  return {
    output,
    row: {
      id: "22222222-2222-4222-8222-222222222222",
      product_key: mapped.product_key,
      input: mapped.input,
      result_snapshot: mapped.result_snapshot,
      input_schema_version: mapped.input_schema_version,
      result_schema_version: mapped.result_schema_version,
      battery_model_version: mapped.battery_model_version,
      created_at: "2026-12-13T10:00:00.000Z",
    },
  };
}

describe("zero-storage baseline marker: write path", () => {
  it("names the markers independently of BATTERY_MODEL_VERSION (1.3.1)", () => {
    expect(BATTERY_MODEL_VERSION).toBe("1.3.1");
    expect(ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY).toBe(V2);
    expect(ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY).toBe(V3);
    expect(ZERO_STORAGE_BASELINE_SNAPSHOT_KEY).toBe("zero_storage_baseline_version");
  });

  it.each(Object.entries(EV_MODES))(
    "%s: marker only for EV-first, battery model version unchanged",
    async (mode, ev) => {
      const { output, row } = await snapshotRow(ev);
      const snapshot = row.result_snapshot as Record<string, unknown>;
      expect(row.battery_model_version).toBe(BATTERY_MODEL_VERSION);
      if (mode === "EV-first PV-surplus") {
        expect(output.zeroStorageBaselineVersion).toBe(V3);
        expect(snapshot[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY]).toBe(V3);
        expect(output.speicherGrenz.averageLoadWithoutStorageKwhAnnual).toBeGreaterThan(0);
      } else {
        expect("averageLoadWithoutStorageKwhAnnual" in output.speicherGrenz).toBe(false);
        expect("zeroStorageBaselineVersion" in output).toBe(false);
        expect(ZERO_STORAGE_BASELINE_SNAPSHOT_KEY in snapshot).toBe(false);
      }
      // The fresh row is readable and reusable.
      const parsed = parseHistoricalSpeicherReport(row);
      expect(parsed.status).toBe("ok");
      expect(assessZeroStorageBaselineReuse(row).status).toBe("reusable");
    },
    60_000,
  );
});

describe("zero-storage baseline marker: read path", () => {
  it("reads absent as null, v2 and v3 as stored and rejects every other value", () => {
    expect(readZeroStorageBaselineVersion({})).toBeNull();
    expect(readZeroStorageBaselineVersion({ zero_storage_baseline_version: V2 })).toBe(V2);
    expect(readZeroStorageBaselineVersion({ zero_storage_baseline_version: V3 })).toBe(V3);
    for (const bad of ["zero-storage-baseline/v1", "zero-storage-baseline/v4", "", null, 2, {}]) {
      expect(() =>
        readZeroStorageBaselineVersion({ zero_storage_baseline_version: bad }),
      ).toThrow(ZeroStorageBaselineError);
    }
  });

  it("older EV-first snapshot without the marker stays readable but needs a fresh calculation", async () => {
    const { row } = await snapshotRow(EV_FIRST);
    const legacySnapshot = { ...(row.result_snapshot as Record<string, unknown>) };
    delete legacySnapshot[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY];
    const legacy = { ...row, result_snapshot: legacySnapshot };

    const parsed = parseHistoricalSpeicherReport(legacy);
    expect(parsed.status).toBe("ok");
    if (parsed.status === "ok") {
      expect("zeroStorageBaselineVersion" in parsed.report).toBe(false);
    }
    expect(assessZeroStorageBaselineReuse(legacy)).toEqual({
      status: "recalculation-required",
      reason: "legacy-ev-first-baseline",
    });
  }, 60_000);

  it("stored v2 report: shown with its stored values, but needs a fresh calculation for reuse", async () => {
    const { row } = await snapshotRow(EV_FIRST);
    // A v2 report has one load for both cases and no load without storage.
    const snapshot = structuredClone(row.result_snapshot) as Record<string, unknown> & {
      speicherGrenz: Record<string, unknown>;
    };
    delete snapshot.speicherGrenz.averageLoadWithoutStorageKwhAnnual;
    snapshot[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY] = V2;
    const stored = { ...row, result_snapshot: snapshot };

    const parsed = parseHistoricalSpeicherReport(stored);
    expect(parsed.status).toBe("ok");
    if (parsed.status === "ok") {
      expect(parsed.report.zeroStorageBaselineVersion).toBe(V2);
      expect(parsed.report.speicherGrenz).toStrictEqual(snapshot.speicherGrenz);
    }
    expect(assessZeroStorageBaselineReuse(stored)).toEqual({
      status: "recalculation-required",
      reason: "legacy-ev-first-baseline",
    });
  }, 60_000);

  it("a v3 report without a valid load without storage is rejected by the reader and the reuse gate", async () => {
    const { row } = await snapshotRow(EV_FIRST);
    for (const bad of [undefined, null, "4500", Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
      const snapshot = structuredClone(row.result_snapshot) as Record<string, unknown> & {
        speicherGrenz: Record<string, unknown>;
      };
      if (bad === undefined) delete snapshot.speicherGrenz.averageLoadWithoutStorageKwhAnnual;
      else snapshot.speicherGrenz.averageLoadWithoutStorageKwhAnnual = bad;
      const stored = { ...row, result_snapshot: snapshot };
      expect(parseHistoricalSpeicherReport(stored).status, String(bad)).toBe("incompatible");
      expect(() => assessZeroStorageBaselineReuse(stored), String(bad)).toThrow(ZeroStorageBaselineError);
    }
    const withoutResult = structuredClone(row.result_snapshot) as Record<string, unknown>;
    delete withoutResult.speicherGrenz;
    expect(() => assessZeroStorageBaselineReuse({ ...row, result_snapshot: withoutResult })).toThrow(
      ZeroStorageBaselineError,
    );
  }, 60_000);

  it("unknown marker values are rejected explicitly by the reader and the reuse gate", async () => {
    const { row } = await snapshotRow(EV_FIRST);
    const unknown = {
      ...row,
      result_snapshot: {
        ...(row.result_snapshot as Record<string, unknown>),
        [ZERO_STORAGE_BASELINE_SNAPSHOT_KEY]: "zero-storage-baseline/v9",
      },
    };
    expect(parseHistoricalSpeicherReport(unknown).status).toBe("incompatible");
    expect(() => assessZeroStorageBaselineReuse(unknown)).toThrow(/Unknown zero_storage_baseline_version/);
  }, 60_000);

  it("rejects a marker on a non-EV-first row and contradictory EV metadata", async () => {
    const { row } = await snapshotRow(EV_MODES.Standardladen);
    for (const marker of [V2, V3]) {
      expect(() =>
        assessZeroStorageBaselineReuse({
          ...row,
          result_snapshot: {
            ...(row.result_snapshot as Record<string, unknown>),
            [ZERO_STORAGE_BASELINE_SNAPSHOT_KEY]: marker,
          },
        }),
      ).toThrow(/not EV-first/);
    }

    const evFirst = (await snapshotRow(EV_FIRST)).row;
    const snapshot = evFirst.result_snapshot as Record<string, unknown>;
    expect(() =>
      assessZeroStorageBaselineReuse({
        ...evFirst,
        result_snapshot: { ...snapshot, ev: { ...(snapshot.ev as object), phaseMode: "single" } },
      }),
    ).toThrow(/contradicts/);
    expect(() =>
      assessZeroStorageBaselineReuse({ ...evFirst, result_snapshot: { ...snapshot, ev: null } }),
    ).toThrow(/contradicts/);
  }, 60_000);
});
