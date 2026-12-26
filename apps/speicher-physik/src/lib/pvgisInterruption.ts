/**
 * Scheduled PVGIS service interruption (European Commission, JRC).
 *
 * The announcement covers the web application and the API: 23 December 2026
 * to 3 January 2027 inclusive, expected resumption 4 January 2027. The source
 * is the PVGIS entry `pvgis-jrc` of `@pv-methodology/registry`.
 *
 * This is the only place that holds the dates. The window is evaluated per
 * request (`isPvgisInterruptionActive(new Date())`); nothing is frozen at
 * build time. After `endsAt` the new-calculation form returns without a
 * deployment. It is a planned-maintenance notice only: PVGIS errors outside
 * the window still end in the regular, explicit calculation error, and the
 * window does not promise that PVGIS is back at the stated time.
 *
 * Europe/Berlin is UTC+1 (CET) on all days of the window, so the Berlin
 * midnights below are fixed UTC instants without a daylight-saving gap.
 */
export const PVGIS_INTERRUPTION = {
  /** 23 December 2026, 00:00 Europe/Berlin (inclusive). */
  startsAt: "2026-12-22T23:00:00.000Z",
  /** 4 January 2027, 00:00 Europe/Berlin (exclusive) = 3 January 2027, 23:00 UTC. */
  endsAt: "2027-01-03T23:00:00.000Z",
  /** German display date of `endsAt` in Europe/Berlin. */
  resumesOnLabel: "4. Januar 2027",
  /** Entry of `@pv-methodology/registry` that holds the official JRC link. */
  sourceId: "pvgis-jrc",
} as const;

/** True while `now` lies in [startsAt, endsAt). An invalid date is never inside the window. */
export function isPvgisInterruptionActive(now: Date = new Date()): boolean {
  const t = now.getTime();
  if (!Number.isFinite(t)) return false;
  return t >= Date.parse(PVGIS_INTERRUPTION.startsAt) && t < Date.parse(PVGIS_INTERRUPTION.endsAt);
}
