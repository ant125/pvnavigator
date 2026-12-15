/**
 * Comparison of Speicherwert documents (ledgers, pricing documents) produced
 * by different build pipelines (B11).
 *
 * Within one build a ledger is reproduced exactly; persisted retries are
 * compared by content SHA-256 in the database (insert-once). Across build
 * pipelines (e.g. Vercel x64 vs a local production build, or vite-node vs the
 * Next bundle) the floating-point results differ in the last bits (measured
 * ≤ 7e-11 kWh and ≤ 4e-11 € on 2026-12-15). Such comparisons use absolute
 * tolerances of 1e-6 kWh and 1e-6 EUR (owner decision, 2026-12-15).
 *
 * Structure is checked separately and exactly: object keys, array lengths,
 * value types, every non-numeric value, and every number that is an axis or
 * an input (years, nominal and effective capacities, state of health, power
 * limits, reserve, prices per kWh, growth rates). Only computed energy
 * (`…Kwh`) and money (`…Eur`) values are compared with a tolerance.
 */

export const CROSS_BUILD_TOLERANCE = { kwh: 1e-6, eur: 1e-6 } as const;

export type CrossBuildTolerance = { kwh: number; eur: number };

/** `…Kwh` keys that are axes or inputs, not computed energy: compared exactly. */
const EXACT_KWH_KEYS = new Set([
  "nominalCapacityKwh",
  "nominalCapacitiesKwh",
  "effectiveCapacityKwh",
  "usableCapacityKwh",
  "backupReserveKwh",
]);

type NumericClass = "kwh" | "eur" | "exact";

/** Unit class of a number by the name of the property that holds it. */
export function numericClassOf(key: string): NumericClass {
  if (key.endsWith("EurPerKwh")) return "exact";
  if (key.endsWith("Kwh")) return EXACT_KWH_KEYS.has(key) ? "exact" : "kwh";
  if (key.endsWith("Eur")) return "eur";
  return "exact";
}

export type StructureDifference = { path: string; a: unknown; b: unknown };
export type NumericViolation = { path: string; unit: "kWh" | "EUR"; a: number; b: number; absDiff: number };

export type CrossBuildComparison = {
  /** Shape, types, non-numeric values and axis/input numbers: exact. */
  structure: { equal: boolean; differenceCount: number; differences: StructureDifference[] };
  /** Computed kWh and EUR values: absolute tolerance. */
  numeric: {
    withinTolerance: boolean;
    compared: { kwh: number; eur: number };
    /** Values that are not bit-identical (Object.is), within or outside tolerance. */
    differing: { kwh: number; eur: number };
    maxAbsDiff: { kwh: number; eur: number };
    violationCount: number;
    violations: NumericViolation[];
  };
  /** structure.equal && numeric.withinTolerance */
  equal: boolean;
};

const MAX_LISTED = 20;

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function compareAcrossBuilds(
  a: unknown,
  b: unknown,
  tolerance: CrossBuildTolerance = CROSS_BUILD_TOLERANCE,
): CrossBuildComparison {
  const differences: StructureDifference[] = [];
  let differenceCount = 0;
  const violations: NumericViolation[] = [];
  let violationCount = 0;
  const compared = { kwh: 0, eur: 0 };
  const differing = { kwh: 0, eur: 0 };
  const maxAbsDiff = { kwh: 0, eur: 0 };

  const structural = (path: string, x: unknown, y: unknown) => {
    differenceCount += 1;
    if (differences.length < MAX_LISTED) differences.push({ path, a: x, b: y });
  };

  const walk = (x: unknown, y: unknown, path: string, key: string) => {
    const tx = typeOf(x);
    const ty = typeOf(y);
    if (tx !== ty) return structural(path, x, y);
    if (tx === "array") {
      const xa = x as unknown[];
      const ya = y as unknown[];
      if (xa.length !== ya.length) return structural(`${path}.length`, xa.length, ya.length);
      // Array elements inherit the unit of the property holding the array.
      xa.forEach((item, i) => walk(item, ya[i], `${path}[${i}]`, key));
      return;
    }
    if (tx === "object") {
      const xo = x as Record<string, unknown>;
      const yo = y as Record<string, unknown>;
      const keys = new Set([...Object.keys(xo), ...Object.keys(yo)]);
      for (const k of [...keys].sort()) {
        const child = path ? `${path}.${k}` : k;
        if (!(k in xo) || !(k in yo)) structural(child, xo[k], yo[k]);
        else walk(xo[k], yo[k], child, k);
      }
      return;
    }
    if (tx !== "number") {
      if (x !== y) structural(path, x, y);
      return;
    }
    const xn = x as number;
    const yn = y as number;
    const cls = numericClassOf(key);
    if (cls === "exact" || !Number.isFinite(xn) || !Number.isFinite(yn)) {
      if (!Object.is(xn, yn)) structural(path, xn, yn);
      return;
    }
    compared[cls] += 1;
    if (Object.is(xn, yn)) return;
    differing[cls] += 1;
    const diff = Math.abs(xn - yn);
    if (diff > maxAbsDiff[cls]) maxAbsDiff[cls] = diff;
    if (diff > tolerance[cls]) {
      violationCount += 1;
      if (violations.length < MAX_LISTED) {
        violations.push({ path, unit: cls === "kwh" ? "kWh" : "EUR", a: xn, b: yn, absDiff: diff });
      }
    }
  };

  walk(a, b, "", "");
  return {
    structure: { equal: differenceCount === 0, differenceCount, differences },
    numeric: {
      withinTolerance: violationCount === 0,
      compared,
      differing,
      maxAbsDiff,
      violationCount,
      violations,
    },
    equal: differenceCount === 0 && violationCount === 0,
  };
}
