/**
 * Readiness of the Speicherwert server path (B11). Must report `ready` before
 * the real calculation flow is enabled on a deployment:
 * - the simulation build id resolves (on Vercel from VERCEL_DEPLOYMENT_ID);
 * - a service-role key is configured (presence only; never read or logged);
 * - the database has the Speicherwert server schema and accepts the
 *   service-role client (`speicherwert_server_readiness`, service_role only).
 * Problems are reported as codes; no secret or build detail beyond the
 * build-id source leaves this function.
 */
import { resolveSimulationBuildId } from "./buildId";
import { callRpc, SpeicherwertStoreError, type SpeicherwertRpcClient } from "./rpc";

export const SPEICHERWERT_SERVER_SCHEMA = "speicherwert-server/2" as const;

export type ReadinessProblem =
  | "build-id-unavailable"
  | "service-role-key-missing"
  | "database-schema-missing"
  | "database-schema-outdated"
  | "service-role-rejected"
  | "database-unreachable";

export type SpeicherwertReadiness = {
  ready: boolean;
  problems: ReadinessProblem[];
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
    const probe = (await callRpc(args.serviceClient, "speicherwert_server_readiness", {})) as { schema?: unknown } | null;
    if (probe?.schema !== SPEICHERWERT_SERVER_SCHEMA) problems.push("database-schema-outdated");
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
    buildIdSource: simulationBuildId ? (simulationBuildId.startsWith("vercel:") ? "vercel" : "local") : null,
    simulationBuildId,
  };
}
