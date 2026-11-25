/**
 * Display-only quotation of Orth, Weniger and Meissner (2022),
 * registry id `orth-2022-auslegung-solarstromspeicher`.
 *
 * The published upper bound is an independent plausibility check.
 * It is not an input to the technical boundary or the purchase size.
 */

const PV_KW_PER_1000_KWH_MINIMUM = 0.5;
const USABLE_KWH_PER_KWP = 1.5;
const USABLE_KWH_PER_1000_KWH = 1.5;

/**
 * Published upper bound of usable storage capacity.
 * Returns null when the paper's surplus condition is not met or the
 * inputs cannot support the comparison.
 */
export function htw2022UsableUpperBoundKwh(
  pvKwp: number,
  householdConsumptionKwh: number,
): number | null {
  if (!(pvKwp > 0) || !(householdConsumptionKwh > 0)) return null;
  const thousands = householdConsumptionKwh / 1000;
  if (pvKwp / thousands < PV_KW_PER_1000_KWH_MINIMUM) return null;
  const bound = Math.min(
    USABLE_KWH_PER_KWP * pvKwp,
    USABLE_KWH_PER_1000_KWH * thousands,
  );
  if (!Number.isFinite(bound) || bound <= 0) return null;
  return Math.round(bound * 100) / 100;
}
