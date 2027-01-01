/**
 * Zero-storage (0 kWh) baseline version stored in SpeicherGrenze snapshots.
 *
 * - `zero-storage-baseline/v3` is written only for EV-first PV-Überschussladen
 *   (`chargingStrategy: "pv-surplus"` without `phaseMode`). Rule
 *   `Σ min(pv, load0 − evGridOnly0)` on the EV plan of a house without a
 *   battery system, i.e. without a standby reservation (pv-core
 *   `ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY`).
 * - `zero-storage-baseline/v2` is the former EV-first rule: same formula on the
 *   plan of the battery runs, which reserves the battery's standby demand.
 *   Stored reports with v2 stay readable with their stored values; they are
 *   not reused for new SPEICHERWERT calculations.
 * - Snapshots stored before the marker existed have no field. Reading them
 *   stays valid; the field is optional.
 * - Other EV modes never differed between the legacy and corrected rule and
 *   carry no marker.
 *
 * `BATTERY_MODEL_VERSION` (1.2.0 at introduction; now 1.3.1) is independent of this marker.
 */
import {
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
} from "@pv-core/calculations";

export const ZERO_STORAGE_BASELINE_SNAPSHOT_KEY = "zero_storage_baseline_version";

/** `result_snapshot.speicherGrenz.<key>`: annual load of the 0 kWh case (baseline v3 only). */
export const ZERO_STORAGE_BASELINE_LOAD_KEY = "averageLoadWithoutStorageKwhAnnual";

export type ZeroStorageBaselineVersion =
  | typeof ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY
  | typeof ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY;

const KNOWN_VERSIONS: readonly string[] = [
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
  ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY,
];

export class ZeroStorageBaselineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZeroStorageBaselineError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** EV-first PV-surplus as stored in `calculations.input.ev`. */
export function isEvFirstPvSurplusInput(ev: unknown): boolean {
  return (
    isRecord(ev) &&
    ev.enabled === true &&
    ev.chargingStrategy === "pv-surplus" &&
    ev.phaseMode == null
  );
}

/**
 * Read path. Absent → null (snapshot older than the marker). A known value
 * is returned. Anything else throws: an unknown rule must never be read as
 * a known one.
 */
export function readZeroStorageBaselineVersion(
  snapshot: Record<string, unknown>,
): ZeroStorageBaselineVersion | null {
  if (!(ZERO_STORAGE_BASELINE_SNAPSHOT_KEY in snapshot)) return null;
  const value = snapshot[ZERO_STORAGE_BASELINE_SNAPSHOT_KEY];
  if (typeof value === "string" && KNOWN_VERSIONS.includes(value)) {
    return value as ZeroStorageBaselineVersion;
  }
  throw new ZeroStorageBaselineError(
    `Unknown ${ZERO_STORAGE_BASELINE_SNAPSHOT_KEY}: ${JSON.stringify(value)}`,
  );
}

/**
 * Annual load of the 0 kWh case: a finite number above zero. A household with
 * PV-Überschussladen always has a load, and baseline v3 figures are only
 * meaningful with their own load. Anything else (missing, null, text, NaN,
 * infinite, zero, negative) throws; it is never replaced by the load of the
 * battery runs. The database applies the same rule
 * (private.speicherwert_assess_source, migration 20270101120000).
 */
export function requireZeroStorageBaselineLoadKwh(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new ZeroStorageBaselineError(
      `${ZERO_STORAGE_BASELINE_LOAD_KEY} must be a finite load above 0 kWh, got ${
        typeof value === "number" ? String(value) : JSON.stringify(value) ?? "nothing"
      }`,
    );
  }
  return value;
}

/** Stored load of a `zero-storage-baseline/v3` snapshot; throws when it is missing or invalid. */
export function readZeroStorageBaselineLoadKwh(
  snapshot: Record<string, unknown>,
): number {
  const speicherGrenz = snapshot.speicherGrenz;
  return requireZeroStorageBaselineLoadKwh(
    isRecord(speicherGrenz) ? speicherGrenz[ZERO_STORAGE_BASELINE_LOAD_KEY] : undefined,
  );
}

export type ZeroStorageBaselineReuse =
  | {
      status: "reusable";
      evFirst: boolean;
      version: ZeroStorageBaselineVersion | null;
    }
  | {
      status: "recalculation-required";
      reason: "legacy-ev-first-baseline";
    };

/**
 * Reuse gate for a stored SpeicherGrenze calculation (future Speicherwert).
 *
 * - Not EV-first: reusable for baseline purposes; no marker expected.
 * - EV-first with `zero-storage-baseline/v3` and its own valid load: reusable.
 * - EV-first with v2 or without a marker: the stored "ohne Speicher" figures
 *   follow an older baseline rule; a fresh SpeicherGrenze calculation is
 *   required.
 * - Unknown marker value, a marker on a non-EV-first row, EV metadata that
 *   contradicts the input, or v3 without a valid load of the 0 kWh case:
 *   throws ZeroStorageBaselineError (the stored data are incomplete; this is
 *   not a version question).
 */
export function assessZeroStorageBaselineReuse(row: {
  input: unknown;
  result_snapshot: unknown;
}): ZeroStorageBaselineReuse {
  if (!isRecord(row.input) || !isRecord(row.result_snapshot)) {
    throw new ZeroStorageBaselineError("Stored calculation has no input or snapshot");
  }
  const version = readZeroStorageBaselineVersion(row.result_snapshot);
  const evFirst = isEvFirstPvSurplusInput(row.input.ev);

  if (!evFirst) {
    if (version !== null) {
      throw new ZeroStorageBaselineError(
        `${ZERO_STORAGE_BASELINE_SNAPSHOT_KEY} on a calculation that is not EV-first PV-surplus`,
      );
    }
    return { status: "reusable", evFirst: false, version: null };
  }

  const evMeta = row.result_snapshot.ev;
  if (!isRecord(evMeta) || evMeta.enabled !== true || evMeta.phaseMode != null) {
    throw new ZeroStorageBaselineError(
      "EV-first input contradicts the stored EV metadata",
    );
  }
  if (version !== ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY) {
    return { status: "recalculation-required", reason: "legacy-ev-first-baseline" };
  }
  readZeroStorageBaselineLoadKwh(row.result_snapshot);
  return { status: "reusable", evFirst: true, version };
}
