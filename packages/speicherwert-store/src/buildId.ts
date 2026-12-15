/**
 * Simulation build id (B11 build pinning).
 *
 * The operating-year simulation is deterministic within one build, but its
 * floating-point results differ between build pipelines (bundler output,
 * Node version, CPU architecture; measured up to ~7e-11 kWh, see
 * docs/internal/speicherwert-model.md §8c). An unfinished job is therefore
 * pinned to the build that created it; another build must not add ledger
 * rows to it.
 *
 * Resolution (no silent fallback):
 * - On Vercel: `vercel:<VERCEL_DEPLOYMENT_ID>:node-<version>-<arch>`. Every
 *   deployment is its own build, also for the same commit.
 * - Elsewhere: `local:<SPEICHERWERT_SIMULATION_BUILD_ID>:node-<version>-<arch>`.
 *   The operator must change the value whenever the simulation code or its
 *   build changes (e.g. the commit SHA of a production build); `next dev`
 *   recompiles on edit and is not a stable build.
 * - On Vercel without a deployment id, or locally without the variable: error.
 */
import { SpeicherwertStoreError } from "./rpc";

export const SIMULATION_BUILD_ID_ENV = "SPEICHERWERT_SIMULATION_BUILD_ID" as const;

/** Same pattern as the database check (speicherwert_jobs_simulation_build_id). */
const BUILD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:+/-]{0,199}$/;

export type BuildRuntime = { version: string; arch: string };

export function assertSimulationBuildId(id: unknown): asserts id is string {
  if (typeof id !== "string" || !BUILD_ID_PATTERN.test(id)) {
    throw new SpeicherwertStoreError("PVN_SPEICHERWERT_BUILD_ID", "Invalid simulation build id");
  }
}

export function resolveSimulationBuildId(
  env: Record<string, string | undefined> = process.env,
  runtime: BuildRuntime = { version: process.version, arch: process.arch },
): string {
  const runtimeTag = `node-${runtime.version}-${runtime.arch}`;
  const deployment = env.VERCEL_DEPLOYMENT_ID?.trim();
  let id: string;
  if (deployment) {
    id = `vercel:${deployment}:${runtimeTag}`;
  } else if (env.VERCEL) {
    throw new SpeicherwertStoreError(
      "PVN_SPEICHERWERT_BUILD_ID_MISSING",
      "VERCEL_DEPLOYMENT_ID is not available; the simulation build cannot be identified",
    );
  } else {
    const local = env[SIMULATION_BUILD_ID_ENV]?.trim();
    if (!local) {
      throw new SpeicherwertStoreError(
        "PVN_SPEICHERWERT_BUILD_ID_MISSING",
        `${SIMULATION_BUILD_ID_ENV} is not set; the simulation build cannot be identified`,
      );
    }
    id = `local:${local}:${runtimeTag}`;
  }
  assertSimulationBuildId(id);
  return id;
}

/** Build id of the server context, resolved from the environment when not set explicitly. */
export function simulationBuildIdOf(ctx: { simulationBuildId?: string }): string {
  const id = ctx.simulationBuildId ?? resolveSimulationBuildId();
  assertSimulationBuildId(id);
  return id;
}
