/**
 * Gate for the sample report route (/beispiel).
 *
 * The sample is for local review only. It is served in `next dev` and,
 * when explicitly opted in, with SPEICHERWERT_SAMPLE_REPORT=1 (for example
 * a local `next start`). Every other environment, including Vercel
 * deployments without that variable, answers 404.
 */
export const SAMPLE_REPORT_ENV = "SPEICHERWERT_SAMPLE_REPORT";

export function isSampleReportEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env[SAMPLE_REPORT_ENV] === "1") return true;
  return env.NODE_ENV === "development";
}
