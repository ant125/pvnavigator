/**
 * AC charge power feasible under IEC 61851-1 (6 A minimum) and the
 * Wallbox-Inspektion 2025 phase bands.
 *
 * 1.38 kW = 6 A × 230 V. 4.14 kW = 3 × 1.38 kW.
 * Automatic single-phase ceiling is 16 A × 230 V = 3.68 kW.
 * A 22 kW wallbox does not use 32 A on one phase (7.36 kW).
 *
 * Power inside a slot is the physical setpoint. Slot energy may be lower
 * when the vehicle finishes before the quarter-hour ends.
 */

export const EV_PHASE_VOLTAGE_V = 230;
export const EV_MIN_PHASE_CURRENT_A = 6;
export const EV_AUTOMATIC_SINGLE_PHASE_CURRENT_A = 16;

export const EV_MIN_POWER_SINGLE_KW =
  (EV_MIN_PHASE_CURRENT_A * EV_PHASE_VOLTAGE_V) / 1000;

export const EV_MIN_POWER_THREE_KW = EV_MIN_POWER_SINGLE_KW * 3;

export const EV_AUTOMATIC_SINGLE_MAX_KW =
  (EV_AUTOMATIC_SINGLE_PHASE_CURRENT_A * EV_PHASE_VOLTAGE_V) / 1000;

export const EV_SURPLUS_SINGLE_PHASE_POWER_KW = [2.3, 3.7] as const;
export const EV_SURPLUS_THREE_PHASE_POWER_KW = [11, 22] as const;

export type EvWallboxPhaseMode = "single" | "three" | "automatic";

export type EvPhaseBand = {
  phases: 1 | 3;
  minPowerKw: number;
  maxPowerKw: number;
};

export function isEvWallboxPhaseMode(
  value: unknown
): value is EvWallboxPhaseMode {
  return value === "single" || value === "three" || value === "automatic";
}

export function phaseModeAllowsMaxPower(
  mode: EvWallboxPhaseMode,
  maxPowerKw: number
): boolean {
  if (mode === "single") {
    return (EV_SURPLUS_SINGLE_PHASE_POWER_KW as readonly number[]).includes(
      maxPowerKw
    );
  }
  return (EV_SURPLUS_THREE_PHASE_POWER_KW as readonly number[]).includes(
    maxPowerKw
  );
}

const phaseBands = new Map<string, EvPhaseBand>();

/** Same band objects are safe: callers only read phases and power limits. */
function phaseBand(phases: 1 | 3, minPowerKw: number, maxPowerKw: number): EvPhaseBand {
  const key = `${phases}:${minPowerKw}:${maxPowerKw}`;
  let band = phaseBands.get(key);
  if (!band) {
    band = { phases, minPowerKw, maxPowerKw };
    phaseBands.set(key, band);
  }
  return band;
}

/** Phase selected from surplus power, before the vehicle-room cap. */
export function phaseBandForSurplusPower(
  surplusPowerKw: number,
  mode: EvWallboxPhaseMode,
  maxPowerKw: number
): EvPhaseBand | null {
  if (!Number.isFinite(surplusPowerKw) || surplusPowerKw < 0) return null;
  if (mode === "single") {
    if (surplusPowerKw < EV_MIN_POWER_SINGLE_KW) return null;
    return phaseBand(1, EV_MIN_POWER_SINGLE_KW, maxPowerKw);
  }
  if (mode === "three") {
    if (surplusPowerKw < EV_MIN_POWER_THREE_KW) return null;
    return phaseBand(3, EV_MIN_POWER_THREE_KW, maxPowerKw);
  }
  if (surplusPowerKw >= EV_MIN_POWER_THREE_KW) {
    return phaseBand(3, EV_MIN_POWER_THREE_KW, maxPowerKw);
  }
  if (surplusPowerKw >= EV_MIN_POWER_SINGLE_KW) {
    return phaseBand(1, EV_MIN_POWER_SINGLE_KW, EV_AUTOMATIC_SINGLE_MAX_KW);
  }
  return null;
}

/** Highest band a grid-only slot may use. */
export function phaseBandForGrid(
  mode: EvWallboxPhaseMode,
  maxPowerKw: number
): EvPhaseBand {
  if (mode === "single") {
    return phaseBand(1, EV_MIN_POWER_SINGLE_KW, maxPowerKw);
  }
  return phaseBand(3, EV_MIN_POWER_THREE_KW, maxPowerKw);
}

/**
 * Surplus energy the vehicle can take in one slot.
 * Below the phase minimum the slot stays off.
 * A remainder smaller than `P_min · Δt` is accepted only as the end of
 * a charge that already had enough surplus power to start.
 */
export type SurplusSlotEnergy = { energyKwh: number; band: EvPhaseBand | null };

export function writeSurplusSlotEnergy(
  args: {
    offerKwh: number;
    roomKwh: number;
    mode: EvWallboxPhaseMode;
    maxPowerKw: number;
    dtHours: number;
  },
  out: SurplusSlotEnergy
): void {
  const { offerKwh, roomKwh, mode, maxPowerKw, dtHours } = args;
  if (offerKwh <= 0 || roomKwh <= 0 || dtHours <= 0) {
    out.energyKwh = 0;
    out.band = null;
    return;
  }
  const band = phaseBandForSurplusPower(offerKwh / dtHours, mode, maxPowerKw);
  if (!band) {
    out.energyKwh = 0;
    out.band = null;
    return;
  }
  const minEnergy = band.minPowerKw * dtHours;
  const available = Math.min(band.maxPowerKw * dtHours, offerKwh);
  if (available + 1e-12 < minEnergy) {
    out.energyKwh = 0;
    out.band = null;
    return;
  }
  out.band = band;
  out.energyKwh = roomKwh < minEnergy ? roomKwh : Math.min(available, roomKwh);
}

export function surplusSlotEnergyKwh(args: {
  offerKwh: number;
  roomKwh: number;
  mode: EvWallboxPhaseMode;
  maxPowerKw: number;
  dtHours: number;
}): SurplusSlotEnergy {
  const out: SurplusSlotEnergy = { energyKwh: 0, band: null };
  writeSurplusSlotEnergy(args, out);
  return out;
}
