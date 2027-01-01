import "server-only";

import { checkSpeicherwertReadiness, type SpeicherwertReadiness, type SpeicherwertRpcClient } from "@speicherwert/store";

import { createServiceRoleClient } from "./serviceClient";

/** A passing result is reused for a minute, a failing one for ten seconds. */
const READY_TTL_MS = 60_000;
const NOT_READY_TTL_MS = 10_000;

type Cached = { at: number; value: SpeicherwertReadiness };
const CACHE_KEY = Symbol.for("pvnavigator.speicherwert.readiness");
const store = globalThis as typeof globalThis & { [CACHE_KEY]?: Cached };

/** Used when no service-role key is configured: the probe is not attempted. */
const NO_SERVICE_CLIENT: SpeicherwertRpcClient = {
  rpc: async () => ({ data: null, error: { message: "PVN_SPEICHERWERT_SERVER_ONLY: no service-role key configured" } }),
};

/**
 * Readiness of this server instance (build id, service-role key, database
 * schema), evaluated on the server and logged on every fresh evaluation:
 * `[speicherwert] readiness {"ready":…,"problems":[…],"limitations":[…],"buildIdSource":…,"simulationBuildId":…}`
 * (as a warning when it is ready with limitations).
 * The key itself is never read out or logged. Calculation routes refuse
 * while it is not ready.
 */
export async function serverReadiness(
  env: Record<string, string | undefined> = process.env,
  now: number = Date.now(),
): Promise<SpeicherwertReadiness> {
  const cached = store[CACHE_KEY];
  if (cached && now - cached.at < (cached.value.ready ? READY_TTL_MS : NOT_READY_TTL_MS)) return cached.value;
  const serviceClient = createServiceRoleClient(env) ?? NO_SERVICE_CLIENT;
  const value = await checkSpeicherwertReadiness({ serviceClient, env });
  store[CACHE_KEY] = { at: now, value };
  const line = `[speicherwert] readiness ${JSON.stringify({
    ready: value.ready,
    problems: value.problems,
    limitations: value.limitations,
    buildIdSource: value.buildIdSource,
    simulationBuildId: value.simulationBuildId,
  })}`;
  if (value.ready && value.limitations.length > 0) console.warn(line);
  else if (value.ready) console.info(line);
  else console.error(line);
  return value;
}

/** Test hook: forget the cached result. */
export function resetServerReadinessCache(): void {
  delete store[CACHE_KEY];
}
