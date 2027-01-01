/**
 * Thin wrappers over the Speicherwert RPCs
 * (supabase/migrations/20261213120000_speicherwert_jobs.sql).
 *
 * Trust boundary:
 * - Reads (`load_speicherwert_*`, `load_calculation_pv_weather`) use the
 *   signed-in user's session client; the database scopes them by auth.uid().
 * - Authoritative writes (create + PV pinning, ledger header/years,
 *   finalization, pricing) go through a {@link TrustedWriter}: a service-role
 *   client that exists only on the server, plus the user id verified from the
 *   session by {@link createSpeicherwertServerContext}. The database grants
 *   these functions to service_role only and checks that the user owns the
 *   job / source calculation.
 */
import type { SpeicherwertJobInput } from "./jobInput";

export type SpeicherwertRpcClient = {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Server-side write path. `client` must be a service-role client; never expose it to a browser. */
export type TrustedWriter = {
  client: SpeicherwertRpcClient;
  /** User id verified from the session on the server (not taken from a request body). */
  userId: string;
};

export type SpeicherwertServerContext = {
  /** The signed-in user's session client (owner-scoped reads). */
  reader: SpeicherwertRpcClient;
  writer: TrustedWriter;
  /**
   * Simulation build id of this server (see resolveSimulationBuildId). Needed
   * only to create and compute jobs; resolved from the environment when
   * absent. Reading and repricing completed jobs never use it.
   */
  simulationBuildId?: string;
  /**
   * False when the readiness check found the database without the EV-first
   * baseline v3 migration: new EV-first jobs are then refused before the
   * database would call their source invalid. Absent = not checked.
   */
  evFirstBaselineReady?: boolean;
};

/** Minimal shape of a Supabase session client (auth.getUser verifies the JWT with Supabase Auth). */
export type SessionClient = SpeicherwertRpcClient & {
  auth: {
    getUser(): PromiseLike<{ data: { user: { id: string } | null }; error: { message: string } | null }>;
  };
};

export class SpeicherwertStoreError extends Error {
  /** `PVN_SPEICHERWERT_*` code from the database, or a local code. */
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "SpeicherwertStoreError";
    this.code = code;
  }
}

function codeOf(message: string): string {
  const match = /PVN_[A-Z_]+/.exec(message);
  return match ? match[0] : "PVN_SPEICHERWERT_RPC";
}

export async function callRpc(
  client: SpeicherwertRpcClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new SpeicherwertStoreError(codeOf(error.message), `${fn}: ${error.message}`);
  return data;
}

export type SpeicherwertJobSummary = {
  job_id: string;
  status: "pending" | "complete";
  source_calculation_id: string;
  job_input: SpeicherwertJobInput;
  job_input_sha256: string;
  source_ev_first: boolean;
  source_zero_storage_baseline_version: string | null;
  source_input: Record<string, unknown>;
  source_household_load_pipeline: string;
  battery_model_version: string;
  zero_storage_baseline_version: string;
  /** Build that created the job; null for jobs created before build pinning. */
  simulation_build_id: string | null;
  pv_source: "source-calculation";
  pv_sha256: string;
  header_content_sha256: string | null;
  ledger_years: number[];
  /** Window of the block currently leased (token never exposed), else null. */
  block_lease_operating_years: number[] | null;
  block_lease_expires_at: string | null;
  ledger_sha256: string | null;
  validation: Record<string, unknown> | null;
  created?: boolean;
  /** create only: a completed job of another (or the same) build with identical inputs was returned. */
  reused_completed?: boolean;
  finalized?: boolean;
};

function asSummary(data: unknown, fn: string): SpeicherwertJobSummary {
  if (!data || typeof data !== "object" || typeof (data as { job_id?: unknown }).job_id !== "string") {
    throw new SpeicherwertStoreError("PVN_SPEICHERWERT_RPC", `${fn}: malformed job summary`);
  }
  return data as SpeicherwertJobSummary;
}

/**
 * Builds the server context: verifies the session with Supabase Auth and
 * binds that user id to the service-role writer.
 */
export async function createSpeicherwertServerContext(
  session: SessionClient,
  serviceRoleClient: SpeicherwertRpcClient,
  options: { simulationBuildId?: string } = {},
): Promise<SpeicherwertServerContext> {
  const { data, error } = await session.auth.getUser();
  if (error || !data.user?.id) {
    throw new SpeicherwertStoreError("PVN_SPEICHERWERT_UNAUTHENTICATED", "No verified session");
  }
  const ctx: SpeicherwertServerContext = {
    reader: session,
    writer: { client: serviceRoleClient, userId: data.user.id },
  };
  if (options.simulationBuildId !== undefined) ctx.simulationBuildId = options.simulationBuildId;
  return ctx;
}

/** Server-only write RPC; the verified user id is always sent as p_user_id. */
export async function callWrite(
  writer: TrustedWriter,
  fn: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (!writer.userId) {
    throw new SpeicherwertStoreError("PVN_SPEICHERWERT_UNAUTHENTICATED", "Writer has no verified user");
  }
  return callRpc(writer.client, fn, { ...args, p_user_id: writer.userId });
}

export async function rpcCreateJob(
  writer: TrustedWriter,
  sourceCalculationId: string,
  jobInput: SpeicherwertJobInput,
): Promise<SpeicherwertJobSummary> {
  return asSummary(
    await callWrite(writer, "create_speicherwert_job", {
      p_source_calculation_id: sourceCalculationId,
      p_job_input: jobInput,
    }),
    "create_speicherwert_job",
  );
}

export async function rpcLoadJob(
  client: SpeicherwertRpcClient,
  jobId: string,
): Promise<SpeicherwertJobSummary> {
  return asSummary(await callRpc(client, "load_speicherwert_job", { p_job_id: jobId }), "load_speicherwert_job");
}

export type StoredPayloadRow = {
  format_version: string;
  payload_base64: string;
  sha256: string;
  uncompressed_bytes: number;
  compressed_bytes: number;
};

export type LedgerRow = StoredPayloadRow & {
  part: "header" | "year";
  operating_year: number | null;
  content_sha256: string;
  header_content_sha256: string;
  pv_sha256: string;
};

export type PricingRow = StoredPayloadRow & {
  pricing_id: string;
  created_at: string;
  economics_version: string;
  assumptions: Record<string, unknown>;
  assumptions_sha256: string;
  ledger_sha256: string;
  content_sha256: string;
};

export function rowsOf<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") return [data as T];
  return [];
}

export async function rpcLoadLedger(client: SpeicherwertRpcClient, jobId: string): Promise<LedgerRow[]> {
  return rowsOf<LedgerRow>(await callRpc(client, "load_speicherwert_ledger", { p_job_id: jobId }));
}

export async function rpcLoadPricings(client: SpeicherwertRpcClient, jobId: string): Promise<PricingRow[]> {
  return rowsOf<PricingRow>(await callRpc(client, "load_speicherwert_pricings", { p_job_id: jobId }));
}
