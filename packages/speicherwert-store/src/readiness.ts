/**
 * Readiness of the Speicherwert server path (B11). Must report `ready` before
 * the real calculation flow is enabled on a deployment:
 * - the simulation build id resolves (on Vercel from VERCEL_DEPLOYMENT_ID);
 * - a service-role key is configured (presence only; never read or logged);
 * - the database has the Speicherwert server schema, its source policy
 *   accepts this build's battery model, and it accepts the service-role client
 *   (`speicherwert_server_readiness`, service_role only).
 * Problems are reported as codes; no secret or build detail beyond the
 * build-id source leaves this function.
 */
import { BATTERY_MODEL_VERSION } from "@pv-core/calculations";
import { resolveSimulationBuildId } from "./buildId";
import { callRpc, SpeicherwertStoreError, type SpeicherwertRpcClient } from "./rpc";

/**
 * `/3` = migration 20261226120000 (source policy battery model 1.3.1; the
 * migration was written for 1.3.0 and corrected to 1.3.1 before release). The
 * probe also reports the model its source policy accepts; it must equal this
 * build's `BATTERY_MODEL_VERSION`, so a future model bump without its
 * migration is detected as well.
 */
export const SPEICHERWERT_SERVER_SCHEMA = "speicherwert-server/3" as const;

export type ReadinessProblem =
  | "build-id-unavailable"
  | "service-role-key-missing"
  | "database-schema-missing"
  | "database-schema-outdated"
  | "service-role-rejected"
  | "database-unreachable";

/**
 * Missing capability that affects only some calculations. It never makes the
 * server "not ready"; jobs that need the capability are refused instead.
 * - `ev-first-baseline-migration-missing`: the database does not list
 *   migration 20270101120000, so it would refuse every new EV-first source.
 */
export type ReadinessLimitation = "ev-first-baseline-migration-missing";

/** Migration that lets the database accept `zero-storage-baseline/v3`. */
export const EV_FIRST_BASELINE_V3_MIGRATION = "20270101120000" as const;

export type SpeicherwertReadiness = {
  ready: boolean;
  problems: ReadinessProblem[];
  /** Known only when the database answered with the expected schema; otherwise empty. */
  limitations: ReadinessLimitation[];
  /** `vercel` or `local`; null when the build id is unavailable. */
  buildIdSource: "vercel" | "local" | null;
  simulationBuildId: string | null;
};

export async function checkSpeicherwertReadiness(args: {
  serviceClient: SpeicherwertRpcClient;
  env?: Record<string, string | undefined>;
  serviceRoleKeyEnv?: string;
}): Promise<SpeicherwertReadiness> {
  const env = args.env ?? process.env;
  const problems: ReadinessProblem[] = [];
  const limitations: ReadinessLimitation[] = [];
  let simulationBuildId: string | null = null;
  try {
    simulationBuildId = resolveSimulationBuildId(env);
  } catch {
    problems.push("build-id-unavailable");
  }
  if (!env[args.serviceRoleKeyEnv ?? "SUPABASE_SERVICE_ROLE_KEY"]?.trim()) {
    problems.push("service-role-key-missing");
  }
  try {
    const probe = (await callRpc(args.serviceClient, "speicherwert_server_readiness", {})) as
      | { schema?: unknown; sourceBatteryModelVersion?: unknown; migrations?: unknown }
      | null;
    if (
      probe?.schema !== SPEICHERWERT_SERVER_SCHEMA ||
      probe.sourceBatteryModelVersion !== BATTERY_MODEL_VERSION
    ) {
      problems.push("database-schema-outdated");
    } else if (
      !Array.isArray(probe.migrations) ||
      !probe.migrations.includes(EV_FIRST_BASELINE_V3_MIGRATION)
    ) {
      limitations.push("ev-first-baseline-migration-missing");
    }
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "";
    if (caught instanceof SpeicherwertStoreError && caught.code === "PVN_SPEICHERWERT_SERVER_ONLY") {
      problems.push("service-role-rejected");
    } else if (/permission denied/i.test(message)) {
      problems.push("service-role-rejected");
    } else if (/could not find the function|does not exist|PGRST202/i.test(message)) {
      problems.push("database-schema-missing");
    } else {
      problems.push("database-unreachable");
    }
  }
  return {
    ready: problems.length === 0,
    problems,
    limitations,
    buildIdSource: simulationBuildId ? (simulationBuildId.startsWith("vercel:") ? "vercel" : "local") : null,
    simulationBuildId,
  };
}
