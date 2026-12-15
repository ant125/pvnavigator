import "server-only";

/**
 * The real calculation flow is off unless this variable is exactly "1".
 * Default (unset) everywhere, including production: the pages answer 404 and
 * the API refuses. Enabling it is a rollout decision (docs/deploy.md).
 */
export const CALCULATION_ENABLED_ENV = "SPEICHERWERT_CALCULATION_ENABLED";

export function isCalculationEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env[CALCULATION_ENABLED_ENV] === "1";
}
