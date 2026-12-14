/**
 * Speicherwert job flow (B9, persistence only; no UI, no route). Server-only.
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
 * 2. runJobChunk — load the pinned PV (checksum + coordinates), prepare the
 *    scenario from the frozen source input, simulate one operating-year
 *    window, validate it, store header (set-once) and years (insert-once).
 * 3. finalizeJob — load all stored years, validate the full 1–15 ledger
 *    without physics, compute the manifest digest, finalize in the database.
 * 4. loadCompletedLedger / priceCompletedJob — reprice a completed ledger
 *    with @energy-economics/core; physics is not touched.
 */
import {
  assessSourceReuseV1,
  DEFAULT_OPERATING_YEARS,
  normalizePvSurfacesForSpeicherAction,
  prepareScenario,
  simulateOperatingYears,
  type OperatingYearSimulationResult,
  type SimulateOperatingYearsOptions,
  type SourceReuseRecalculationReason,
} from "@energy-simulation/core";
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
  scenarioInputFromJob,
  type SourceCalculationRow,
} from "./jobInput";
import {
  assembleLedger,
  capacityCurveById,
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
import { decodeJsonPayload, encodeJsonPayload, PAYLOAD_CAPS } from "./payloadCodec";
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
  | { status: "created" | "existing"; job: SpeicherwertJobSummary }
  | { status: "recalculation-required"; reason: RecalculationRequiredReason; message: string };

/** German customer-facing text; the reason code is the stable contract. */
export const RECALCULATION_REQUIRED_MESSAGE =
  "Für diese Berechnung ist eine neue SPEICHERGRENZE-Berechnung nötig, bevor der Speicherwert berechnet werden kann.";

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
    message: RECALCULATION_REQUIRED_MESSAGE,
  });
  const provenance = await checkSourceProvenance(ctx.writer, source.id);
  if (provenance.status === "missing") return recalculation("source-provenance-missing");
  if (provenance.status !== "valid") return recalculation("source-provenance-mismatch");
  const assessment = assessSourceReuseV1(source);
  if (assessment.status !== "reusable") return recalculation(assessment.reason);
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
    ...options,
  });
  try {
    const job = await rpcCreateJob(ctx.writer, source.id, jobInput);
    return { status: job.created ? "created" : "existing", job };
  } catch (caught) {
    // The database is authoritative: a race (e.g. PV removed) still ends as a clear result.
    if (caught instanceof SpeicherwertStoreError && DB_RECALCULATION_REASON[caught.code]) {
      return recalculation(DB_RECALCULATION_REASON[caught.code]);
    }
    throw caught;
  }
}

// ---------------------------------------------------------------------------
// 2. Chunks
// ---------------------------------------------------------------------------

export type StoredPartStatus = "stored" | "unchanged";

export type ChunkOutcome = {
  jobId: string;
  operatingYears: number[];
  header: StoredPartStatus;
  years: Array<{ operatingYear: number; status: StoredPartStatus; contentSha256: string }>;
  validation: LedgerValidationReport;
};

export async function storeLedgerResult(
  writer: TrustedWriter,
  job: SpeicherwertJobSummary,
  result: OperatingYearSimulationResult,
): Promise<Omit<ChunkOutcome, "validation">> {
  const header = encodeJsonPayload(ledgerHeaderOf(result), PAYLOAD_CAPS.header);
  const headerResult = (await callWrite(writer, "store_speicherwert_ledger_header", {
    p_job_id: job.job_id,
    p_format_version: LEDGER_HEADER_FORMAT,
    p_payload_base64: header.base64,
    p_sha256: header.sha256,
    p_content_sha256: header.contentSha256,
    p_uncompressed_bytes: header.uncompressedBytes,
  })) as { status: StoredPartStatus };
  const years: ChunkOutcome["years"] = [];
  for (const doc of ledgerYearsOf(result)) {
    const encoded = encodeJsonPayload(doc, PAYLOAD_CAPS.year);
    const stored = (await callWrite(writer, "store_speicherwert_ledger_year", {
      p_job_id: job.job_id,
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

export type RunChunkOptions = {
  onProgress?: SimulateOperatingYearsOptions["onProgress"];
};

export async function runJobChunk(
  ctx: SpeicherwertServerContext,
  jobId: string,
  operatingYears: readonly number[],
  options: RunChunkOptions = {},
): Promise<ChunkOutcome> {
  const job = await rpcLoadJob(ctx.reader, jobId);
  const jobInput = job.job_input;
  assertJobInputRunnable(jobInput);
  const allowed = new Set(jobInput.simulation.operatingYears);
  if (operatingYears.length === 0 || operatingYears.some((t) => !allowed.has(t))) {
    fail("CHUNK", `Operating years ${operatingYears.join(",")} are not part of the job`);
  }
  const doc = await loadJobPvDocument(ctx.reader, job);
  const scenario = await prepareScenario(
    scenarioInputFromJob(jobInput, (year) => {
      const series = doc.seriesByYear[year];
      if (!series) fail("PV_MISSING", `Pinned PV has no year ${year}`);
      return series;
    }),
  );
  const result = await simulateOperatingYears(scenario, {
    nominalCapacitiesKwh: jobInput.simulation.nominalCapacitiesKwh,
    operatingYears,
    capacityCurve: capacityCurveById(jobInput.simulation.capacityCurveId),
    backupReserveKwh: jobInput.simulation.backupReserveKwh,
    onProgress: options.onProgress,
  });
  const validation = validateLedger(result, ledgerExpectationFromJob(jobInput, job.source_ev_first, operatingYears));
  const stored = await storeLedgerResult(ctx.writer, job, result);
  return { ...stored, validation };
}

/** Operating-year windows of the job (default 3 × 5). */
export function jobChunkWindows(job: SpeicherwertJobSummary): number[][] {
  const size = job.job_input.simulation.chunkOperatingYears;
  const years = job.job_input.simulation.operatingYears ?? DEFAULT_OPERATING_YEARS;
  const windows: number[][] = [];
  for (let i = 0; i < years.length; i += size) windows.push(years.slice(i, i + size));
  return windows;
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
  const job = await rpcLoadJob(reader, jobId);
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

/** Pricing is computed on the server from the stored ledger and persisted through the trusted writer. */
export async function priceCompletedJob(
  ctx: SpeicherwertServerContext,
  jobId: string,
  assumptions: PricingAssumptions,
): Promise<{ pricingId: string; status: StoredPartStatus; document: PricingDocument }> {
  const { job, ledger } = await loadCompletedLedger(ctx.reader, jobId);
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
  return { pricingId: stored.pricing_id, status: stored.status, document };
}

export async function loadPricings(
  reader: SpeicherwertRpcClient,
  jobId: string,
): Promise<Array<{ pricingId: string; assumptions: Record<string, unknown>; document: PricingDocument }>> {
  const rows = await rpcLoadPricings(reader, jobId);
  return rows.map((row) => ({
    pricingId: row.pricing_id,
    assumptions: row.assumptions,
    document: decodeJsonPayload(row.payload_base64, {
      sha256: row.sha256,
      contentSha256: row.content_sha256,
      uncompressedBytes: row.uncompressed_bytes,
      maxUncompressed: PAYLOAD_CAPS.pricing.maxUncompressed,
    }) as PricingDocument,
  }));
}
