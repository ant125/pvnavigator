/**
 * Concurrent deferred-robustness HTTP windows for one calculation.
 *
 * Default stays 1 (sequential client). Preview/load tests raise it with
 * `NEXT_PUBLIC_ROBUSTNESS_BATCH_PARALLELISM` without code changes.
 * Allowed values: 1, 2, 4.
 */

export const ROBUSTNESS_BATCH_PARALLELISM_DEFAULT = 1;

export const ROBUSTNESS_BATCH_PARALLELISM_ALLOWED = [1, 2, 4] as const;

export type RobustnessBatchParallelism =
  (typeof ROBUSTNESS_BATCH_PARALLELISM_ALLOWED)[number];

export function resolveRobustnessBatchParallelism(
  envValue: string | undefined = process.env.NEXT_PUBLIC_ROBUSTNESS_BATCH_PARALLELISM,
): RobustnessBatchParallelism {
  if (envValue == null || envValue.trim() === "") {
    return ROBUSTNESS_BATCH_PARALLELISM_DEFAULT;
  }
  const parsed = Number.parseInt(envValue, 10);
  if (
    parsed === 1 ||
    parsed === 2 ||
    parsed === 4
  ) {
    return parsed;
  }
  return ROBUSTNESS_BATCH_PARALLELISM_DEFAULT;
}

export const ROBUSTNESS_BATCH_PARALLELISM = resolveRobustnessBatchParallelism();
