/**
 * Energy conservation between the two EV plans of an EV-first calculation
 * (baseline v3): the plan of the battery runs and the plan of the 0 kWh case.
 *
 * Household, heat pump, PV, trips and charging windows are the same in both,
 * so their annual loads can only differ by home charging. Each plan covers a
 * cyclic year (vehicle battery ends where it started), therefore
 *
 *   home charging + accepted workplace charging = driving demand D
 *   0 ≤ accepted workplace charging ≤ min(declared workplace energy W, D)
 *
 * and the annual loads differ by at most min(W, D); without workplace
 * charging they are equal. The added tolerance is the solver's own closure
 * tolerance (`assertEvConservation`), not a chosen limit.
 */
import { EV_ENERGY_ABS_TOL_KWH, EV_ENERGY_REL_TOL } from "@ev-profile/loader";

function nonNegative(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`EV input ${label} must be a finite number ≥ 0`);
  }
  return value;
}

/** Largest possible |annual load without storage − annual load with storage| [kWh]. */
export function evFirstLoadDifferenceLimitKwh(ev: unknown): number {
  if (!ev || typeof ev !== "object") throw new Error("EV input missing");
  const input = ev as Record<string, unknown>;
  const demand =
    (nonNegative(input.annualKm, "annualKm") *
      nonNegative(input.consumptionKwhPer100Km, "consumptionKwhPer100Km")) /
    100;
  const workplace = input.workplace as Record<string, unknown> | undefined;
  const declared =
    workplace?.enabled === true
      ? nonNegative(workplace.kwhPerMonth, "workplace.kwhPerMonth") * 12
      : 0;
  // Per plan: demand split, served demand and cyclic energy close within the
  // solver tolerance, and unserved demand is at most the absolute tolerance.
  const closure = Math.max(EV_ENERGY_ABS_TOL_KWH, EV_ENERGY_REL_TOL * demand);
  const perPlan = 2 * closure + EV_ENERGY_ABS_TOL_KWH;
  return Math.min(declared, demand) + 2 * perPlan;
}
