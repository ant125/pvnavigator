/**
 * The benchmark endpoint exists only on Vercel Preview deployments of the
 * bench branch, behind the project's Deployment Protection. Fail closed:
 * Production, missing VERCEL_ENV on Vercel, and plain local servers get 404.
 * Local replay against `next start` needs SPEICHERWERT_BENCHMARK_LOCAL=1
 * and must not run on Vercel.
 */
export function benchmarkEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL === "1" || env.VERCEL_ENV !== undefined) return env.VERCEL_ENV === "preview";
  return env.SPEICHERWERT_BENCHMARK_LOCAL === "1";
}
