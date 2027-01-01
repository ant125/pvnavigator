/**
 * Speicherwert job flow (B9 persistence, B11 server groundwork; no UI, no route). Server-only.
 *
 * Every step takes a {@link SpeicherwertServerContext}: the signed-in user's
 * session client for owner-scoped reads and a {@link TrustedWriter}
 * (service-role client + user id verified from that session) for the
 * authoritative writes. Browser credentials cannot execute the writes.
 *
 * 1. createSpeicherwertJob — TS source gate (assessSourceReuseV1); v1 requires
 *    the PV profile stored with the source calculation. Missing PV or an
 *    incompatible source returns `recalculation-required`; otherwise the
 *    idempotent create RPC pins that PV (the database re-checks everything).
 *    The job input carries the simulation build id (part of the job identity).
 *    A completed job with the same source, inputs and model versions is
 *    reused from any build (`reusedCompleted`); unfinished jobs are per build.
 * 2. runNextJobBlock — one operating-year block per call, in window order,
 *    under a database lease (one block per job across tabs and instances) and
 *    the per-instance slot (one heavy simulation per server instance). Loads
 *    the pinned PV, prepares the scenario from the frozen source input,
 *    simulates and validates the window, stores header (set-once) and years
 *    (insert-once), and finalizes after the last block. A pending job of
 *    another simulation build returns `restart-required` without writing.
 * 3. finalizeJob — load all stored years, validate the full 1–15 ledger
 *    without physics, compute the manifest digest, finalize in the database.
 * 4. loadCompletedLedger / priceCompletedJob — reprice a completed ledger
 *    with @energy-economics/core; physics is not touched.
 */
import {
  assessSourceReuseV1,
  DEFAULT_OPERATING_YEARS,
  normalizePvSurfacesForSpeicherAction,
  type OperatingYearSimulationResult,
  type SourceReuseRecalculationReason,
} from "@energy-simulation/core";
import { ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY } from "@pv-core/calculations";
import {
  decodePvWeather,
  PV_WEATHER_FORMAT_VERSION,
  type PvWeatherDocument,
} from "@energy-simulation/core/pvWeather";
import {
  BENEFIT_METHOD_REGISTRY_ID,
  calculateStorageBenefitScenarios,
  PRICE_GROWTH_SCENARIOS_V1,
  type BenefitResult,
  type FeedInTariffSchedule,
  type ImportTariff,
} from "@energy-economics/core";
import {
  assertJobInputRunnable,
  buildJobInput,
  ledgerExpectationFromJob,
  type SourceCalculationRow,
} from "./jobInput";
import { inlineBlockComputer, type BlockComputer, type BlockProgress } from "./blockCompute";
import {
  assembleLedger,
  LEDGER_HEADER_FORMAT,
  LEDGER_YEAR_FORMAT,
  ledgerHeaderOf,
  ledgerManifestSha256,
  ledgerYearsOf,
  validateLedger,
  type LedgerHeaderDocument,
  type LedgerValidationReport,
  type LedgerYearDocument,
} from "./ledger";
import { randomUUID } from "node:crypto";
import { simulationBuildIdOf } from "./buildId";
import { decodeJsonPayload, encodeJsonPayload, PAYLOAD_CAPS } from "./payloadCodec";
import { processHeavySimulationSlot, type HeavySimulationSlot } from "./simulationSlot";
import {
  callRpc,
  callWrite,
  rowsOf,
  rpcCreateJob,
  rpcLoadJob,
  rpcLoadLedger,
  rpcLoadPricings,
  SpeicherwertStoreError,
  type SpeicherwertJobSummary,
  type SpeicherwertRpcClient,
  type SpeicherwertServerContext,
  type PricingRow,
  type StoredPayloadRow,
  type TrustedWriter,
} from "./rpc";

export const ECONOMICS_VERSION = "speicherwert-economics/v1" as const;
export const PRICING_RESULT_FORMAT = "speicherwert-pricing-result/v1" as const;

function fail(code: string, message: string): never {
  throw new SpeicherwertStoreError(code, message);
}

// ---------------------------------------------------------------------------
// PV (read path only; v1 never fetches PVGIS)
// ---------------------------------------------------------------------------

function decodeStoredPv(row: StoredPayloadRow, expectedSha: string): PvWeatherDocument & { sha256: string } {
  if (row.format_version !== PV_WEATHER_FORMAT_VERSION) {
    fail("PV_FORMAT", `Unknown PV weather format ${row.format_version}`);
  }
  if (row.sha256 !== expectedSha) {
    fail("PV_MISMATCH", "Stored PV checksum differs from the PV pinned by the job");
  }
  const bytes = Buffer.from(row.payload_base64, "base64");
  if (bytes.length !== row.compressed_bytes) fail("PV_CORRUPT", "PV weather size mismatch");
  try {
    return decodePvWeather(bytes, { sha256: expectedSha, uncompressedBytes: row.uncompressed_bytes });
  } catch (caught) {
    fail("PV_CORRUPT", `PV weather rejected: ${(caught as Error).message}`);
  }
}

async function loadSourcePvRow(
  reader: SpeicherwertRpcClient,
  sourceCalculationId: string,
): Promise<StoredPayloadRow | null> {
  const rows = rowsOf<StoredPayloadRow>(
    await callRpc(reader, "load_calculation_pv_weather", { p_calculation_id: sourceCalculationId }),
  );
  if (rows.length > 1) fail("PV_CORRUPT", "More than one PV weather row");
  return rows[0] ?? null;
}

function surfaceCountOf(sourceInput: Record<string, unknown>): number {
  return normalizePvSurfacesForSpeicherAction({
    pvSurfaces: sourceInput.pvSurfaces as never,
    pvSystemKwP: sourceInput.pvSystemKwP as number,
    tiltDeg: sourceInput.tiltDeg as number,
    azimuthDeg: sourceInput.azimuthDeg as number,
  }).length;
}

/** Pinned source PV of a job. Never fetches PVGIS; a missing or replaced profile is an error. */
export async function loadJobPvDocument(
  reader: SpeicherwertRpcClient,
  job: SpeicherwertJobSummary,
): Promise<PvWeatherDocument> {
  const row = await loadSourcePvRow(reader, job.source_calculation_id);
  if (!row) fail("PVN_SPEICHERWERT_SOURCE_PV_MISSING", "The source calculation no longer has stored PV");
  const doc = decodeStoredPv(row, job.pv_sha256);
  const scenario = job.job_input.scenario;
  if (!Object.is(doc.latitude, scenario.latitude) || !Object.is(doc.longitude, scenario.longitude)) {
    fail("PV_MISMATCH", "PV weather coordinates differ from the job input");
  }
  if (doc.surfaceCount !== surfaceCountOf(scenario.sourceInput)) {
    fail("PV_MISMATCH", "PV weather surface count differs from the source input");
  }
  return doc;
}

// ---------------------------------------------------------------------------
// 1. Create
// ---------------------------------------------------------------------------

export type CreateJobOptions = {
  nominalCapacitiesKwh?: readonly number[];
  capacityCurveId?: string;
  chunkOperatingYears?: number;
};

export type RecalculationRequiredReason =
  | SourceReuseRecalculationReason
  | "source-pv-missing"
  /** No server-written provenance record (e.g. saved before B11, or the record step failed). */
  | "source-provenance-missing"
  /** The source row or its PV differs from what the record binds (edited after the calculation). */
  | "source-provenance-mismatch";

/** Server-written provenance status of a source calculation (`check_calculation_provenance`). */
export type SourceProvenanceStatus = {
  status: "valid" | "missing" | "mismatch";
  /** Bound fields that differ from the record (empty unless `mismatch`). */
  mismatched: string[];
};

export type CreateJobResult =
  | {
      status: "created" | "existing";
      job: SpeicherwertJobSummary;
      /**
       * True when the database returned a completed job with the same verified
       * source, inputs and model versions, computed by any simulation build
       * (no new simulation; reprice it). Unfinished jobs are never reused across builds.
       */
      reusedCompleted: boolean;
    }
  | { status: "recalculation-required"; reason: RecalculationRequiredReason; message: string };

/** German customer-facing text; the reason code is the stable contract. */
export const RECALCULATION_REQUIRED_MESSAGE =
  "Für diese Berechnung ist eine neue SPEICHERGRENZE-Berechnung nötig, bevor der Speicherwert berechnet werden kann.";

/**
 * Source saved with an older battery model (current 1.3.1: automatic
 * backup-reserve maintenance since 1.3.0, corrected charging boundary in
 * 1.3.1). Names the cause and the route; the old report
 * is never recalculated or overwritten.
 */
export const RECALCULATION_REQUIRED_BATTERY_MODEL_MESSAGE =
  "Diese SPEICHERGRENZE-Berechnung wurde mit einem älteren Batteriemodell erstellt. SPEICHERWERT verwendet " +
  "nur Berechnungen mit dem aktuellen Batteriemodell. Öffnen Sie den Bericht in SPEICHERGRENZE, wählen Sie " +
  "„Eingaben bearbeiten“ und starten Sie die Berechnung neu; Ihre Eingaben werden übernommen und das " +
  "Ergebnis wird als neue Berechnung gespeichert. Der bisherige Bericht bleibt unverändert.";

/** German customer-facing text for a recalculation reason. */
export function recalculationRequiredMessage(reason: RecalculationRequiredReason): string {
  return reason === "battery-model-version"
    ? RECALCULATION_REQUIRED_BATTERY_MODEL_MESSAGE
    : RECALCULATION_REQUIRED_MESSAGE;
}

const DB_RECALCULATION_REASON: Record<string, RecalculationRequiredReason> = {
  PVN_SPEICHERWERT_SOURCE_SCHEMA: "result-schema-version",
  PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL: "battery-model-version",
  PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE: "legacy-ev-first-baseline",
  PVN_SPEICHERWERT_SOURCE_PV_MISSING: "source-pv-missing",
  PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISSING: "source-provenance-missing",
  PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISMATCH: "source-provenance-mismatch",
};

/**
 * Provenance status from the database (service-role read, owner-checked).
 * Digests are computed in SQL from the stored rows; TS only reports them.
 */
export async function checkSourceProvenance(
  writer: TrustedWriter,
  calculationId: string,
): Promise<SourceProvenanceStatus> {
  let raw: { status?: unknown; mismatched?: unknown } | null;
  try {
    raw = (await callWrite(writer, "check_calculation_provenance", {
      p_calculation_id: calculationId,
    })) as { status?: unknown; mismatched?: unknown } | null;
  } catch (caught) {
    // Missing and foreign calculations look identical, as everywhere else in the store.
    if (caught instanceof SpeicherwertStoreError && caught.code === "PVN_PROVENANCE_NOT_FOUND") {
      throw new SpeicherwertStoreError("PVN_SPEICHERWERT_NOT_FOUND", caught.message);
    }
    throw caught;
  }
  const status = raw?.status;
  if (status !== "valid" && status !== "missing" && status !== "mismatch") {
    fail("PROVENANCE", "Unexpected provenance status from the database");
  }
  const mismatched = Array.isArray(raw?.mismatched) ? raw.mismatched.map(String) : [];
  return { status, mismatched };
}

/** Reason why this provenance status needs a new calculation, or null when it is valid. */
function provenanceRecalculationReason(status: SourceProvenanceStatus["status"]): RecalculationRequiredReason | null {
  if (status === "valid") return null;
  return status === "missing" ? "source-provenance-missing" : "source-provenance-mismatch";
}

/** Fields of a stored calculation the reuse policy reads (the snapshot may be reduced to them). */
export type AssessableSource = Pick<
  SourceCalculationRow,
  "id" | "input" | "result_snapshot" | "result_schema_version" | "battery_model_version"
>;

export type SourceAssessment =
  | { status: "usable" }
  /** Definitive: this stored calculation can never be used, a new one is needed. */
  | { status: "recalculation-required"; reason: RecalculationRequiredReason }
  /** The stored data contradict themselves (not a version question). */
  | { status: "invalid"; message: string }
  /** The check itself did not succeed; it says nothing about the calculation and can be repeated. */
  | { status: "check-failed"; code: string };

/** Upper bound of `check_speicherwert_sources` (migration 20261216120000). */
export const MAX_SOURCE_BATCH = 50;

/**
 * Which stored calculations a job could be created from, for display before
 * the job exists. Same rules as {@link createSpeicherwertJob}, which stays
 * authoritative. At most one database request for all rows: versions are
 * judged from the rows themselves, provenance and PV presence of the rest
 * come from one batched read. Never throws for a failed check; those rows
 * are `check-failed`, never `recalculation-required`.
 */
export async function assessSourceCalculations(
  writer: TrustedWriter,
  sources: readonly AssessableSource[],
): Promise<Map<string, SourceAssessment>> {
  if (sources.length > MAX_SOURCE_BATCH) fail("SOURCE_BATCH", `More than ${MAX_SOURCE_BATCH} sources`);
  const result = new Map<string, SourceAssessment>();
  /** Rows the database has to judge, with the error of unreadable metadata if any. */
  const open = new Map<string, string | null>();
  for (const source of sources) {
    try {
      const reuse = assessSourceReuseV1(source);
      if (reuse.status === "reusable") open.set(source.id, null);
      else result.set(source.id, { status: "recalculation-required", reason: reuse.reason });
    } catch (caught) {
      open.set(source.id, caught instanceof Error ? caught.message : String(caught));
    }
  }
  if (open.size === 0) return result;

  let checks: Map<string, { status?: unknown; pv_weather_stored?: unknown }>;
  try {
    const data = await callWrite(writer, "check_speicherwert_sources", { p_calculation_ids: [...open.keys()] });
    if (!Array.isArray(data)) fail("PROVENANCE", "Unexpected answer of the source check");
    checks = new Map(data.map((item) => [String(item?.calculation_id), item]));
  } catch (caught) {
    const code = caught instanceof SpeicherwertStoreError ? caught.code : "PVN_SPEICHERWERT_RPC";
    for (const id of open.keys()) result.set(id, { status: "check-failed", code });
    return result;
  }
  for (const [id, unreadable] of open) {
    const check = checks.get(id);
    const status = check?.status;
    if ((status !== "valid" && status !== "missing" && status !== "mismatch") || typeof check?.pv_weather_stored !== "boolean") {
      result.set(id, { status: "check-failed", code: "PVN_SPEICHERWERT_SOURCE_UNCHECKED" });
      continue;
    }
    const reason = provenanceRecalculationReason(status);
    if (reason) result.set(id, { status: "recalculation-required", reason });
    else if (unreadable !== null) result.set(id, { status: "invalid", message: unreadable });
    else if (!check.pv_weather_stored) result.set(id, { status: "recalculation-required", reason: "source-pv-missing" });
    else result.set(id, { status: "usable" });
  }
  return result;
}

/**
 * `source` is read by the caller with the user's session (RLS). The source
 * provenance is checked first: without a valid server-written record the
 * result is `recalculation-required`, whatever the row contains. Invalid
 * sources with valid provenance (unknown baseline marker, contradictory EV
 * metadata, corrupt PV) throw; they are not a recalculation case. The
 * database re-verifies the record in the create transaction (authoritative).
 */
export async function createSpeicherwertJob(
  ctx: SpeicherwertServerContext,
  source: SourceCalculationRow,
  options: CreateJobOptions = {},
): Promise<CreateJobResult> {
  const recalculation = (reason: RecalculationRequiredReason): CreateJobResult => ({
    status: "recalculation-required",
    reason,
    message: recalculationRequiredMessage(reason),
  });
  const provenance = await checkSourceProvenance(ctx.writer, source.id);
  const provenanceReason = provenanceRecalculationReason(provenance.status);
  if (provenanceReason) return recalculation(provenanceReason);
  const assessment = assessSourceReuseV1(source);
  if (assessment.status !== "reusable") return recalculation(assessment.reason);
  if (assessment.evFirst && ctx.evFirstBaselineReady === false) {
    fail("EV_FIRST_UNAVAILABLE", "The database does not have the EV-first baseline v3 migration");
  }
  const pvRow = await loadSourcePvRow(ctx.reader, source.id);
  if (!pvRow) return recalculation("source-pv-missing");
  // Fully decoded before use: a corrupt stored profile is an error.
  const doc = decodeStoredPv(pvRow, pvRow.sha256);
  if (doc.surfaceCount !== surfaceCountOf(source.input as Record<string, unknown>)) {
    fail("PV_MISMATCH", "Stored PV surface count differs from the source input");
  }
  const jobInput = buildJobInput({
    source,
    latitude: doc.latitude,
    longitude: doc.longitude,
    locationProvenance: "source-pv-weather",
    pv: { source: "source-calculation", sha256: pvRow.sha256 },
    simulationBuildId: simulationBuildIdOf(ctx),
    ...options,
  });
  try {
    const job = await rpcCreateJob(ctx.writer, source.id, jobInput);
    return { status: job.created ? "created" : "existing", job, reusedCompleted: job.reused_completed === true };
  } catch (caught) {
    // The database is authoritative: a race (e.g. PV removed) still ends as a clear result.
    if (caught instanceof SpeicherwertStoreError && DB_RECALCULATION_REASON[caught.code]) {
      return recalculation(DB_RECALCULATION_REASON[caught.code]);
    }
    throw caught;
  }
}

// ---------------------------------------------------------------------------
// 2. Blocks (sequential, leased, build-pinned)
// ---------------------------------------------------------------------------

export type StoredPartStatus = "stored" | "unchanged";

/** German customer-facing text for `restart-required` (owner wording, 2026-12-15). */
export const RESTART_REQUIRED_MESSAGE =
  "Die Berechnung wurde mit einer früheren Version gestartet. Bitte starten Sie sie erneut.";

/** Lease of one block; renewed while the block computes (see runNextJobBlock). */
export const BLOCK_LEASE_SECONDS = 60;
export const BLOCK_LEASE_RENEW_SECONDS = 15;
/** Suggested client retry delay for `busy`. */
export const BUSY_RETRY_AFTER_SECONDS = 10;

export type BlockWriteAuthority = {
  simulationBuildId: string;
  blockToken: string;
  /** Called before every write (lease renewal). */
  beforeWrite?: () => Promise<void>;
};

export type StoredBlock = {
  jobId: string;
  operatingYears: number[];
  header: StoredPartStatus;
  years: Array<{ operatingYear: number; status: StoredPartStatus; contentSha256: string }>;
};

/**
 * Writes header (set-once) and years (insert-once) under the block lease.
 * The database refuses another build (PVN_SPEICHERWERT_BUILD_CHANGED), a lost
 * lease (PVN_SPEICHERWERT_LEASE_LOST) and years outside the leased window.
 * A retry within the same build must reproduce stored content exactly
 * (`unchanged`); any difference is PVN_SPEICHERWERT_CONFLICT.
 */
export async function storeLedgerResult(
  writer: TrustedWriter,
  job: SpeicherwertJobSummary,
  result: OperatingYearSimulationResult,
  authority: BlockWriteAuthority,
): Promise<StoredBlock> {
  const lease = {
    p_job_id: job.job_id,
    p_simulation_build_id: authority.simulationBuildId,
    p_block_token: authority.blockToken,
  };
  const header = encodeJsonPayload(ledgerHeaderOf(result), PAYLOAD_CAPS.header);
  await authority.beforeWrite?.();
  const headerResult = (await callWrite(writer, "store_speicherwert_ledger_header", {
    ...lease,
    p_format_version: LEDGER_HEADER_FORMAT,
    p_payload_base64: header.base64,
    p_sha256: header.sha256,
    p_content_sha256: header.contentSha256,
    p_uncompressed_bytes: header.uncompressedBytes,
  })) as { status: StoredPartStatus };
  const years: StoredBlock["years"] = [];
  for (const doc of ledgerYearsOf(result)) {
    const encoded = encodeJsonPayload(doc, PAYLOAD_CAPS.year);
    await authority.beforeWrite?.();
    const stored = (await callWrite(writer, "store_speicherwert_ledger_year", {
      ...lease,
      p_operating_year: doc.operatingYear,
      p_format_version: LEDGER_YEAR_FORMAT,
      p_payload_base64: encoded.base64,
      p_sha256: encoded.sha256,
      p_content_sha256: encoded.contentSha256,
      p_uncompressed_bytes: encoded.uncompressedBytes,
      p_header_content_sha256: header.contentSha256,
      p_pv_sha256: job.pv_sha256,
    })) as { status: StoredPartStatus };
    years.push({ operatingYear: doc.operatingYear, status: stored.status, contentSha256: encoded.contentSha256 });
  }
  return { jobId: job.job_id, operatingYears: result.operatingYears.slice(), header: headerResult.status, years };
}

/** Operating-year windows of the job (default 3 × 5), in the order they are computed. */
export function jobChunkWindows(job: SpeicherwertJobSummary): number[][] {
  const size = job.job_input.simulation.chunkOperatingYears;
  const years = job.job_input.simulation.operatingYears ?? DEFAULT_OPERATING_YEARS;
  const windows: number[][] = [];
  for (let i = 0; i < years.length; i += size) windows.push(years.slice(i, i + size));
  return windows;
}

export type RestartRequiredResult = {
  status: "restart-required";
  jobId: string;
  reason: "simulation-build-changed";
  message: typeof RESTART_REQUIRED_MESSAGE;
};

export type BusyResult = {
  status: "busy";
  jobId: string;
  /** `instance-busy`: this server already computes a block; `job-block-active`: another request computes this job. */
  reason: "instance-busy" | "job-block-active";
  retryAfterSeconds: number;
};

export type NextBlockResult =
  | (StoredBlock & {
      status: "block-stored";
      validation: LedgerValidationReport;
      /** True when another request's expired lease was taken over (interrupted request). */
      tookOverExpiredLease: boolean;
    })
  | { status: "complete"; jobId: string; job: SpeicherwertJobSummary; finalized: boolean }
  | BusyResult
  | RestartRequiredResult;

export type RunBlockOptions = {
  onProgress?: (progress: BlockProgress) => void | Promise<void>;
  /** Default: the process-wide slot (one heavy simulation per server instance). */
  slot?: HeavySimulationSlot;
  /**
   * CPU part of the block. Default: inline on the calling thread. The app
   * passes a worker-thread computer so the event loop stays free (B11).
   */
  compute?: BlockComputer;
  leaseSeconds?: number;
  renewSeconds?: number;
};

function restartRequired(jobId: string): RestartRequiredResult {
  return { status: "restart-required", jobId, reason: "simulation-build-changed", message: RESTART_REQUIRED_MESSAGE };
}

function busy(jobId: string, reason: BusyResult["reason"], leaseSeconds?: number): BusyResult {
  const remaining = leaseSeconds === undefined ? BUSY_RETRY_AFTER_SECONDS : Math.max(1, leaseSeconds);
  return { status: "busy", jobId, reason, retryAfterSeconds: Math.min(BUSY_RETRY_AFTER_SECONDS, remaining) };
}

function isStoreError(caught: unknown, code: string): boolean {
  return caught instanceof SpeicherwertStoreError && caught.code === code;
}

type AcquireResult =
  | { status: "complete" | "all-years-present" }
  | { status: "busy"; operating_years: number[]; lease_expires_in_seconds: number }
  | { status: "acquired"; operating_years: number[]; taken_over: boolean };

/**
 * Computes and stores the next missing operating-year block of a job, then
 * finalizes the job after the last block. One call = at most one block.
 *
 * - Completed job: `complete` (any build; repricing needs no simulation).
 * - Pending job of another simulation build: `restart-required` before any
 *   lease or write (the database enforces the same rule on every write).
 * - This server instance already computes a block: `busy` / `instance-busy`.
 * - Another request (tab, instance) holds the job's block lease: `busy` /
 *   `job-block-active`. Blocks therefore run strictly one after another, in
 *   window order (the database hands out the first missing window).
 * - The CPU part runs through `options.compute` (default inline; the app runs
 *   it in a worker thread). Database access and the lease stay here.
 * - The lease is renewed while the block computes (on a timer, after each
 *   kernel run and before each write, at most every renewSeconds) and released
 *   in `finally`. A failed renewal aborts the computation.
 *   Writes need the current, unexpired lease (database clock): a request
 *   delayed past its lease cannot write; it re-validates only if no other
 *   request took over, otherwise it ends as `busy`. A killed request leaves
 *   its lease until expiry (≤ leaseSeconds); the next call then takes it over
 *   and recomputes the window. Years the interrupted request already stored
 *   must be reproduced exactly (`unchanged`).
 *   Measured inline (2026-12-15, combined case, M1): longest stretch without
 *   an event-loop turn ≈ 6.3 s, lease refreshed at most every 16 s with ≥ 44 s
 *   of the 60 s lease left. Off-thread, the timer is not delayed by the kernel.
 */
export async function runNextJobBlock(
  ctx: SpeicherwertServerContext,
  jobId: string,
  options: RunBlockOptions = {},
): Promise<NextBlockResult> {
  const buildId = simulationBuildIdOf(ctx);
  const leaseSeconds = options.leaseSeconds ?? BLOCK_LEASE_SECONDS;
  const renewMs = (options.renewSeconds ?? BLOCK_LEASE_RENEW_SECONDS) * 1000;
  if (!(leaseSeconds >= 1 && leaseSeconds <= 900) || !(renewMs >= 0 && renewMs < leaseSeconds * 1000)) {
    fail("PVN_SPEICHERWERT_LEASE", "Lease renewal interval must be shorter than the lease (1–900 s)");
  }

  const job = await rpcLoadJob(ctx.reader, jobId);
  if (job.status === "complete") return { status: "complete", jobId, job, finalized: false };
  if (job.simulation_build_id !== buildId) return restartRequired(jobId);
  assertJobInputRunnable(job.job_input);

  const slot = options.slot ?? processHeavySimulationSlot();
  const releaseSlot = slot.tryEnter(jobId);
  // A second request for the job this instance is computing (e.g. a reload)
  // is told the job is active, not that another calculation runs.
  if (!releaseSlot) return busy(jobId, slot.active === jobId ? "job-block-active" : "instance-busy");

  const token = randomUUID();
  let leased = false;
  let failed = false;
  try {
    let lease: AcquireResult;
    const acquireSent = Date.now();
    try {
      lease = (await callWrite(ctx.writer, "acquire_speicherwert_block", {
        p_job_id: jobId,
        p_simulation_build_id: buildId,
        p_block_token: token,
        p_lease_seconds: leaseSeconds,
      })) as AcquireResult;
    } catch (caught) {
      if (isStoreError(caught, "PVN_SPEICHERWERT_BUILD_CHANGED")) return restartRequired(jobId);
      throw caught;
    }
    if (lease.status === "busy") return busy(jobId, "job-block-active", lease.lease_expires_in_seconds);
    if (lease.status === "complete") {
      return { status: "complete", jobId, job: await rpcLoadJob(ctx.reader, jobId), finalized: false };
    }
    if (lease.status === "all-years-present") {
      const finalized = await finalizeJob(ctx, jobId);
      return { status: "complete", jobId, job: finalized, finalized: finalized.finalized === true };
    }
    if (lease.status !== "acquired") fail("PVN_SPEICHERWERT_RPC", "Unexpected block lease answer");
    leased = true;

    const window = lease.operating_years;
    if (!jobChunkWindows(job).some((w) => w.length === window.length && w.every((t, i) => t === window[i]))) {
      fail("PVN_SPEICHERWERT_RPC", `Leased window ${window.join(",")} is not a block of the job`);
    }

    // Conservative: measured from when a request was sent (the database sets
    // the expiry later). Writes need an unexpired lease (database clock), so a
    // holder delayed past its lease can never write; it re-validates here,
    // which succeeds only if no other request has taken over.
    let lastRenewalSent = acquireSent;
    let renewing: Promise<void> | null = null;
    // Concurrent callers (timer, progress, writes) share one renewal request.
    const keepAlive = (): Promise<void> => {
      if (renewing) return renewing;
      if (Date.now() - lastRenewalSent < renewMs) return Promise.resolve();
      const sent = Date.now();
      const request = callWrite(ctx.writer, "renew_speicherwert_block", {
        p_job_id: jobId,
        p_block_token: token,
        p_lease_seconds: leaseSeconds,
      }).then(() => {
        lastRenewalSent = sent;
      });
      renewing = request.finally(() => {
        renewing = null;
      });
      return renewing;
    };

    const pv = await loadJobPvDocument(ctx.reader, job);
    const compute = options.compute ?? inlineBlockComputer;
    const abort = new AbortController();
    // Timer renewal: with an off-thread computer the event loop stays free,
    // so the lease is renewed on time however long a kernel run takes. A
    // failed renewal (lease lost/expired) aborts the computation.
    const renewTimer = setInterval(() => {
      keepAlive().catch((caught: unknown) => abort.abort(caught));
    }, Math.min(1000, Math.max(250, renewMs)));
    renewTimer.unref?.();
    let computed: Awaited<ReturnType<BlockComputer>>;
    try {
      computed = await compute(
        { jobInput: job.job_input, sourceEvFirst: job.source_ev_first, operatingYears: window, pvSeriesByYear: pv.seriesByYear },
        {
          signal: abort.signal,
          onProgress: async (progress) => {
            await keepAlive();
            await options.onProgress?.(progress);
          },
        },
      );
    } catch (caught) {
      // A renewal failure is the cause; the computer only reports the abort.
      throw abort.signal.aborted ? abort.signal.reason : caught;
    } finally {
      clearInterval(renewTimer);
    }
    if (abort.signal.aborted) throw abort.signal.reason;
    const { result, validation } = computed;
    const stored = await storeLedgerResult(ctx.writer, job, result, {
      simulationBuildId: buildId,
      blockToken: token,
      beforeWrite: keepAlive,
    });

    const after = await rpcLoadJob(ctx.reader, jobId);
    const present = new Set(after.ledger_years);
    if (after.job_input.simulation.operatingYears.every((t) => present.has(t))) {
      // Last block: finalize in the same request (finalize clears the lease).
      const finalized = await finalizeJob(ctx, jobId);
      leased = false;
      return { status: "complete", jobId, job: finalized, finalized: finalized.finalized === true };
    }
    return { status: "block-stored", ...stored, validation, tookOverExpiredLease: lease.taken_over };
  } catch (caught) {
    failed = true;
    if (isStoreError(caught, "PVN_SPEICHERWERT_LEASE_LOST")) {
      // Another request took over an expired lease; it now owns the block.
      leased = false;
      return busy(jobId, "job-block-active");
    }
    if (isStoreError(caught, "PVN_SPEICHERWERT_LEASE_EXPIRED")) {
      // Delayed past the lease: nothing was written after expiry. The lease is
      // released below (if still ours) and the next call recomputes the window.
      return busy(jobId, "job-block-active");
    }
    throw caught;
  } finally {
    try {
      if (leased) {
        await callWrite(ctx.writer, "release_speicherwert_block", { p_job_id: jobId, p_block_token: token });
      }
    } catch (releaseError) {
      // The lease expires on its own; an earlier error takes precedence.
      if (!failed) throw releaseError;
    } finally {
      releaseSlot();
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Finalize / load
// ---------------------------------------------------------------------------

type DecodedLedger = {
  ledger: OperatingYearSimulationResult;
  headerContentSha256: string;
  years: Array<{ operatingYear: number; contentSha256: string }>;
};

async function loadAndDecodeLedger(
  reader: SpeicherwertRpcClient,
  job: SpeicherwertJobSummary,
): Promise<DecodedLedger> {
  const rows = await rpcLoadLedger(reader, job.job_id);
  const headerRows = rows.filter((r) => r.part === "header");
  if (headerRows.length !== 1) fail("PVN_SPEICHERWERT_INCOMPLETE", "Ledger header is missing");
  const headerRow = headerRows[0];
  const header = decodeJsonPayload(headerRow.payload_base64, {
    sha256: headerRow.sha256,
    contentSha256: headerRow.content_sha256,
    uncompressedBytes: headerRow.uncompressed_bytes,
    maxUncompressed: PAYLOAD_CAPS.header.maxUncompressed,
  }) as LedgerHeaderDocument;
  const yearRows = rows.filter((r) => r.part === "year");
  const expectedYears = job.job_input.simulation.operatingYears;
  const present = yearRows.map((r) => r.operating_year).sort((a, b) => (a ?? 0) - (b ?? 0));
  if (present.length !== expectedYears.length || present.some((t, i) => t !== expectedYears[i])) {
    fail(
      "PVN_SPEICHERWERT_INCOMPLETE",
      `Ledger has operating years [${present.join(",")}], expected [${expectedYears.join(",")}]`,
    );
  }
  const docs: LedgerYearDocument[] = [];
  for (const row of yearRows) {
    if (row.header_content_sha256 !== headerRow.content_sha256 || row.pv_sha256 !== job.pv_sha256) {
      fail("PVN_SPEICHERWERT_LEDGER_MISMATCH", `Year ${row.operating_year} belongs to another header or PV`);
    }
    const doc = decodeJsonPayload(row.payload_base64, {
      sha256: row.sha256,
      contentSha256: row.content_sha256,
      uncompressedBytes: row.uncompressed_bytes,
      maxUncompressed: PAYLOAD_CAPS.year.maxUncompressed,
    }) as LedgerYearDocument;
    if (doc.operatingYear !== row.operating_year) {
      fail("PVN_SPEICHERWERT_LEDGER_MISMATCH", `Year document ${doc.operatingYear} stored as ${row.operating_year}`);
    }
    docs.push(doc);
  }
  return {
    ledger: assembleLedger(header, docs),
    headerContentSha256: headerRow.content_sha256,
    years: yearRows.map((r) => ({ operatingYear: r.operating_year as number, contentSha256: r.content_sha256 })),
  };
}

/**
 * Finalizes a pending job whose years are all stored (same simulation build
 * only; the database refuses another build). A completed job is returned as
 * stored, for any build.
 */
export async function finalizeJob(
  ctx: SpeicherwertServerContext,
  jobId: string,
): Promise<SpeicherwertJobSummary> {
  const job = await rpcLoadJob(ctx.reader, jobId);
  if (job.status === "complete") return job;
  assertJobInputRunnable(job.job_input);
  const decoded = await loadAndDecodeLedger(ctx.reader, job);
  const report = validateLedger(decoded.ledger, ledgerExpectationFromJob(job.job_input, job.source_ev_first));
  const manifest = ledgerManifestSha256(decoded.headerContentSha256, decoded.years);
  const finalized = await callWrite(ctx.writer, "finalize_speicherwert_job", {
    p_job_id: jobId,
    p_simulation_build_id: simulationBuildIdOf(ctx),
    p_ledger_sha256: manifest,
    p_validation: report,
  });
  return finalized as SpeicherwertJobSummary;
}

/** Completed ledger only; digest and content re-verified on every load (owner-scoped read). */
export async function loadCompletedLedger(
  reader: SpeicherwertRpcClient,
  jobId: string,
): Promise<{ job: SpeicherwertJobSummary; ledger: OperatingYearSimulationResult }> {
  return completedLedgerOf(reader, await rpcLoadJob(reader, jobId));
}

async function completedLedgerOf(
  reader: SpeicherwertRpcClient,
  job: SpeicherwertJobSummary,
): Promise<{ job: SpeicherwertJobSummary; ledger: OperatingYearSimulationResult }> {
  if (job.status !== "complete" || !job.ledger_sha256) {
    fail("PVN_SPEICHERWERT_NOT_COMPLETE", "Speicherwert job is not complete");
  }
  const decoded = await loadAndDecodeLedger(reader, job);
  if (ledgerManifestSha256(decoded.headerContentSha256, decoded.years) !== job.ledger_sha256) {
    fail("PVN_SPEICHERWERT_LEDGER_MISMATCH", "Stored ledger differs from the finalized digest");
  }
  validateLedger(decoded.ledger, ledgerExpectationFromJob(job.job_input, job.source_ev_first));
  return { job, ledger: decoded.ledger };
}

// ---------------------------------------------------------------------------
// 4. Pricing (no physics)
// ---------------------------------------------------------------------------

export type PricingAssumptions = {
  importTariff: ImportTariff;
  feedInTariff: FeedInTariffSchedule;
};

export type PricingDocument = {
  formatVersion: typeof PRICING_RESULT_FORMAT;
  economicsVersion: typeof ECONOMICS_VERSION;
  benefitMethodRegistryId: typeof BENEFIT_METHOD_REGISTRY_ID;
  ledgerSha256: string;
  scenarios: BenefitResult[];
};

export type PricedJob = {
  pricingId: string;
  status: StoredPartStatus;
  document: PricingDocument;
  /** The completed job and its verified ledger the pricing was computed from (for display). */
  job: SpeicherwertJobSummary;
  ledger: OperatingYearSimulationResult;
};

/**
 * Why a completed job may be shown but not priced again, or null. Completed
 * EV-first jobs with an older baseline rule keep their stored evaluations; a
 * new price would be combined with superseded energy flows, so a fresh
 * SPEICHERGRENZE calculation is needed first. The database refuses the same
 * (store_speicherwert_pricing, migration 20270101120000).
 */
export function repricingRecalculationReason(
  job: Pick<SpeicherwertJobSummary, "source_ev_first" | "zero_storage_baseline_version">,
): RecalculationRequiredReason | null {
  return job.source_ev_first &&
    job.zero_storage_baseline_version !== ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY
    ? "legacy-ev-first-baseline"
    : null;
}

/** Pricing is computed on the server from the stored ledger and persisted through the trusted writer. */
export async function priceCompletedJob(
  ctx: SpeicherwertServerContext,
  jobId: string,
  assumptions: PricingAssumptions,
): Promise<PricedJob> {
  const { job, ledger } = await loadCompletedLedger(ctx.reader, jobId);
  if (repricingRecalculationReason(job)) {
    fail("PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE", "Completed EV-first job with an older baseline rule");
  }
  const scenarios = calculateStorageBenefitScenarios(ledger, assumptions, PRICE_GROWTH_SCENARIOS_V1);
  const document: PricingDocument = {
    formatVersion: PRICING_RESULT_FORMAT,
    economicsVersion: ECONOMICS_VERSION,
    benefitMethodRegistryId: BENEFIT_METHOD_REGISTRY_ID,
    ledgerSha256: job.ledger_sha256 as string,
    scenarios,
  };
  const encoded = encodeJsonPayload(document, PAYLOAD_CAPS.pricing);
  const stored = (await callWrite(ctx.writer, "store_speicherwert_pricing", {
    p_job_id: jobId,
    p_economics_version: ECONOMICS_VERSION,
    p_assumptions: {
      importTariff: assumptions.importTariff,
      feedInTariff: assumptions.feedInTariff,
      priceGrowthScenarios: PRICE_GROWTH_SCENARIOS_V1,
    },
    p_ledger_sha256: job.ledger_sha256,
    p_format_version: PRICING_RESULT_FORMAT,
    p_payload_base64: encoded.base64,
    p_sha256: encoded.sha256,
    p_content_sha256: encoded.contentSha256,
    p_uncompressed_bytes: encoded.uncompressedBytes,
  })) as { pricing_id: string; status: StoredPartStatus };
  return { pricingId: stored.pricing_id, status: stored.status, document, job, ledger };
}

export type StoredPricing = {
  pricingId: string;
  /** When the pricing was stored (database clock, ISO 8601). */
  createdAt: string;
  assumptions: Record<string, unknown>;
  document: PricingDocument;
};

function decodePricing(row: PricingRow): StoredPricing {
  return {
    pricingId: row.pricing_id,
    createdAt: row.created_at,
    assumptions: row.assumptions,
    document: decodeJsonPayload(row.payload_base64, {
      sha256: row.sha256,
      contentSha256: row.content_sha256,
      uncompressedBytes: row.uncompressed_bytes,
      maxUncompressed: PAYLOAD_CAPS.pricing.maxUncompressed,
    }) as PricingDocument,
  };
}

export async function loadPricings(reader: SpeicherwertRpcClient, jobId: string): Promise<StoredPricing[]> {
  return (await rpcLoadPricings(reader, jobId)).map(decodePricing);
}

/** The three ids of one saved evaluation, as a link carries them. */
export type StoredEvaluationRef = { sourceCalculationId: string; jobId: string; pricingId: string };

export type StoredPricedJob = PricedJob & { createdAt: string; assumptions: Record<string, unknown> };

/**
 * One saved evaluation for display: the completed job, its verified ledger
 * and one stored pricing of that job. Owner-scoped reads only; never
 * simulates and never stores a pricing. The ids must belong together (the job
 * to the source calculation, the pricing to the job and to its finalized
 * ledger); otherwise PVN_SPEICHERWERT_NOT_FOUND, exactly as for a foreign id.
 * A stored pricing that contradicts its job is an error, not "not found".
 */
export async function loadStoredPricedJob(
  reader: SpeicherwertRpcClient,
  ref: StoredEvaluationRef,
): Promise<StoredPricedJob> {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const job = await rpcLoadJob(reader, ref.jobId);
  if (!same(job.source_calculation_id, ref.sourceCalculationId)) {
    fail("PVN_SPEICHERWERT_NOT_FOUND", "The job does not belong to this calculation");
  }
  if (job.status !== "complete" || !job.ledger_sha256) {
    fail("PVN_SPEICHERWERT_NOT_FOUND", "The job has no completed ledger");
  }
  const row = (await rpcLoadPricings(reader, job.job_id)).find((r) => same(r.pricing_id, ref.pricingId));
  if (!row) fail("PVN_SPEICHERWERT_NOT_FOUND", "The pricing does not belong to this job");
  if (row.economics_version !== ECONOMICS_VERSION || row.format_version !== PRICING_RESULT_FORMAT) {
    fail("PVN_SPEICHERWERT_FORMAT", "Unsupported stored pricing format");
  }
  if (row.ledger_sha256 !== job.ledger_sha256) {
    fail("PVN_SPEICHERWERT_LEDGER_MISMATCH", "Stored pricing belongs to another ledger");
  }
  if (typeof row.created_at !== "string" || Number.isNaN(Date.parse(row.created_at))) {
    fail("PVN_SPEICHERWERT_RPC", "Stored pricing has no creation time");
  }
  const pricing = decodePricing(row);
  const { document } = pricing;
  if (
    document.formatVersion !== PRICING_RESULT_FORMAT ||
    document.economicsVersion !== ECONOMICS_VERSION ||
    document.ledgerSha256 !== job.ledger_sha256
  ) {
    fail("PVN_SPEICHERWERT_LEDGER_MISMATCH", "Stored pricing document differs from its job");
  }
  const { ledger } = await completedLedgerOf(reader, job);
  return {
    pricingId: pricing.pricingId,
    status: "unchanged",
    document,
    job,
    ledger,
    createdAt: pricing.createdAt,
    assumptions: pricing.assumptions,
  };
}
