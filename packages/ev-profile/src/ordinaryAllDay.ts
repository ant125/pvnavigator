/**
 * Ordinary charging for a full civil day at home.
 *
 * The connection stays 00:00–24:00. The home-charging load is a scheduled
 * window, 11:00–16:00. The day's mileage is booked once at 11:00. That
 * step is an accounting boundary, not a departure, and it does not open
 * a charge at 00:00. PV-surplus dispatch does not use this window.
 */

import { EV_SLOTS_PER_DAY } from "./constants";
import type { EvHomeWindow } from "./types";

/** 11:00, inclusive. Quarter-hours from midnight. */
export const EV_ALL_DAY_ASSUMED_CHARGE_START_SLOT = 44;

/** 16:00, exclusive. */
export const EV_ALL_DAY_ASSUMED_CHARGE_END_SLOT = 64;

export const EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID =
  "ev-v1-all-day-assumed-charge-window" as const;

export function isAllDayHomeWindow(window: EvHomeWindow): boolean {
  return (
    window.kind === "bounded" &&
    window.start.hour === 0 &&
    window.start.minute === 0 &&
    window.end.hour === 24 &&
    window.end.minute === 0
  );
}

export function dayIsFullyConnected(
  connected: ArrayLike<boolean>,
  dayIndex: number
): boolean {
  const offset = dayIndex * EV_SLOTS_PER_DAY;
  for (let slot = 0; slot < EV_SLOTS_PER_DAY; slot++) {
    if (!connected[offset + slot]) return false;
  }
  return true;
}

/**
 * Full-day ordinary charging books the day's driving energy at 11:00.
 * Every other day keeps its availability boundary.
 */
export function ordinaryEventSlot(boundarySlot: number, fullDay: boolean): number {
  return fullDay ? EV_ALL_DAY_ASSUMED_CHARGE_START_SLOT : boundarySlot;
}

export function ordinarySlotAcceptsHomeCharge(
  slotInDay: number,
  connected: boolean,
  fullDay: boolean
): boolean {
  if (!connected) return false;
  if (!fullDay) return true;
  return (
    slotInDay >= EV_ALL_DAY_ASSUMED_CHARGE_START_SLOT &&
    slotInDay < EV_ALL_DAY_ASSUMED_CHARGE_END_SLOT
  );
}
