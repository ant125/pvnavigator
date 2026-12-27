/**
 * Zero-storage (0 kWh) baseline version stored in SpeicherGrenze snapshots.
 *
 * - `zero-storage-baseline/v2` is written only for EV-first PV-Überschussladen
 *   (`chargingStrategy: "pv-surplus"` without `phaseMode`) computed with the
 *   corrected rule `Σ min(pv, load − evGridOnly)` (pv-core
 *   `ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY`).
 * - Snapshots stored before the marker existed have no field. Reading them
 *   stays valid; the field is optional.
 * - Other EV modes never differed between the legacy and corrected rule and
 *   carry no marker.
 *
 * `BATTERY_MODEL_VERSION` (1.2.0 at introduction; now 1.3.0) is independent of this marker.
 */
import { ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY } from "@pv-core/calculations";

export const ZERO_STORAGE_BASELINE_SNAPSHOT_KEY = "zero_storage_baseline_version";

export type ZeroStorageBaselineVersion =
  typeof ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY;

const KNOWN_VERSIONS: readonly string[] = [
  ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY,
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
 * - EV-first with `zero-storage-baseline/v2`: reusable.
 * - EV-first without a marker: legacy baseline Σmin(pv, load); a fresh
 *   SpeicherGrenze calculation is required.
 * - Unknown marker value, a marker on a non-EV-first row, or EV metadata
 *   that contradicts the input: throws ZeroStorageBaselineError.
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
  if (version === null) {
    return { status: "recalculation-required", reason: "legacy-ev-first-baseline" };
  }
  return { status: "reusable", evFirst: true, version };
}
