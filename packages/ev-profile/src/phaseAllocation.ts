/**
 * Quarter-hour home charging with a phase band and a consistent grid top-up.
 *
 * Surplus is taken in time order. Grid covers only the shortfall to the
 * departure target and is placed on the latest connected slots. A second
 * walk applies that grid before later surplus, then adds grid if the
 * higher state of charge left a new shortfall. Vehicle energy stays inside
 * [0, capacity].
 */

import { EV_ENERGY_ABS_TOL_KWH, EV_TIME_STEP_HOURS } from "./constants";
import {
  phaseBandForGrid,
  writeSurplusSlotEnergy,
  type EvPhaseBand,
  type EvWallboxPhaseMode,
  type SurplusSlotEnergy,
} from "./phaseLimits";

const MAX_PASSES = 6;

export type PhasedIntervalInput = {
  from: number;
  to: number;
  energy0: number;
  /** Vehicle energy required at `to`, before the event on `to`. */
  target: number;
  /** Extra grid energy the year tail must still hold. */
  extraGridKwh: number;
  capacity: number;
  maxPowerKw: number;
  mode: EvWallboxPhaseMode;
  connected: readonly boolean[];
  offerKwh: ArrayLike<number>;
  dtHours?: number;
};

export type PhasedIntervalResult = {
  surplus: number[];
  grid: number[];
  endEnergy: number;
  uncoveredGridKwh: number;
};

type Walk = {
  surplus: number[];
  grid: number[];
  energyBefore: number[];
  endEnergy: number;
  band: Array<EvPhaseBand | null>;
};

/**
 * One solver runs to completion before the next starts. The buffers are
 * copied into the returned interval, so a later call cannot change it.
 */
type IntervalScratch = {
  surplus: number[];
  grid: number[];
  energyBefore: number[];
  band: Array<EvPhaseBand | null>;
  plan: number[];
  extra: number[];
  length: number;
};

let intervalScratch: IntervalScratch | null = null;
const slotEnergy: SurplusSlotEnergy = { energyKwh: 0, band: null };

function intervalBuffers(n: number): IntervalScratch {
  if (!intervalScratch || intervalScratch.length < n) {
    const length = Math.max(n, intervalScratch?.length ?? 0, 96);
    intervalScratch = {
      surplus: new Array<number>(length).fill(0),
      grid: new Array<number>(length).fill(0),
      energyBefore: new Array<number>(length).fill(0),
      band: new Array<EvPhaseBand | null>(length).fill(null),
      plan: new Array<number>(length).fill(0),
      extra: new Array<number>(length).fill(0),
      length,
    };
  }
  return intervalScratch;
}

function clipGridToRoom(
  requested: number,
  room: number,
  surplus: number,
  band: EvPhaseBand | null,
  gridBand: EvPhaseBand,
  dtHours: number
): number {
  if (requested <= 0 || room <= 0) return 0;
  const active = surplus > 0 ? band ?? gridBand : gridBand;
  const maxEnergy = active.maxPowerKw * dtHours;
  const headroom = maxEnergy - surplus;
  return Math.min(requested, room, Math.max(0, headroom));
}

function walkInterval(
  input: PhasedIntervalInput,
  gridPlan: readonly number[],
  dtHours: number,
  buffers: IntervalScratch
): Walk {
  const n = input.to - input.from;
  const { surplus, grid, energyBefore, band } = buffers;
  surplus.fill(0, 0, n);
  grid.fill(0, 0, n);
  band.fill(null, 0, n);
  let energy = input.energy0;
  const gridBand = phaseBandForGrid(input.mode, input.maxPowerKw);

  for (let offset = 0; offset < n; offset++) {
    const slot = input.from + offset;
    energyBefore[offset] = energy;
    if (!input.connected[slot]) continue;
    const room0 = Math.max(0, input.capacity - energy);
    const planned = Math.max(0, gridPlan[offset] ?? 0);
    const takenGrid = Math.min(planned, room0);
    energy += takenGrid;
    const room1 = Math.max(0, input.capacity - energy);
    const offer = Math.max(0, input.offerKwh[slot] ?? 0);
    writeSurplusSlotEnergy(
      {
        offerKwh: offer,
        roomKwh: room1,
        mode: input.mode,
        maxPowerKw: input.maxPowerKw,
        dtHours,
      },
      slotEnergy
    );
    const headroom =
      (slotEnergy.band?.maxPowerKw ?? gridBand.maxPowerKw) * dtHours -
      slotEnergy.energyKwh;
    const gridFit = Math.min(takenGrid, Math.max(0, headroom));
    // Grid was applied before surplus. If the shared phase cannot hold both,
    // keep surplus (it is already in the vehicle) and shed the excess grid.
    const gridKept = Math.min(gridFit, takenGrid);
    if (gridKept < takenGrid) energy -= takenGrid - gridKept;
    surplus[offset] = slotEnergy.energyKwh;
    grid[offset] = gridKept;
    band[offset] = slotEnergy.band;
    energy += slotEnergy.energyKwh;
  }

  return { surplus, grid, energyBefore, endEnergy: energy, band };
}

function packShortfall(
  input: PhasedIntervalInput,
  walk: Walk,
  gap: number,
  dtHours: number,
  add: number[]
): number[] {
  const n = input.to - input.from;
  add.fill(0, 0, n);
  let remain = gap;
  const gridBand = phaseBandForGrid(input.mode, input.maxPowerKw);
  for (let offset = n - 1; offset >= 0 && remain > EV_ENERGY_ABS_TOL_KWH; offset--) {
    const slot = input.from + offset;
    if (!input.connected[slot]) continue;
    const room = Math.max(
      0,
      input.capacity -
        walk.energyBefore[offset] -
        walk.surplus[offset] -
        walk.grid[offset]
    );
    const more = clipGridToRoom(
      remain,
      room,
      walk.surplus[offset],
      walk.band[offset],
      gridBand,
      dtHours
    );
    if (more <= 0) continue;
    const minEnergy = (walk.band[offset]?.minPowerKw ?? gridBand.minPowerKw) * dtHours;
    const already = walk.surplus[offset] + walk.grid[offset];
    const total = already + more;
    const completesNeed = more >= remain - EV_ENERGY_ABS_TOL_KWH;
    if (total + EV_ENERGY_ABS_TOL_KWH < minEnergy && !completesNeed) continue;
    add[offset] = more;
    remain -= more;
  }
  return add;
}

/**
 * Surplus plus the grid top-up for one interval between events.
 * `surplus[i]` and `grid[i]` refer to slots `[from, to)`.
 */
export function allocatePhasedInterval(
  input: PhasedIntervalInput
): PhasedIntervalResult {
  const dtHours = input.dtHours ?? EV_TIME_STEP_HOURS;
  const n = input.to - input.from;
  if (n <= 0) {
    return {
      surplus: [],
      grid: [],
      endEnergy: input.energy0,
      uncoveredGridKwh: 0,
    };
  }
  const buffers = intervalBuffers(n);
  const desired = Math.min(
    input.capacity,
    input.target + Math.max(0, input.extraGridKwh)
  );
  const plan = buffers.plan;
  plan.fill(0, 0, n);
  let walk = walkInterval(input, plan, dtHours, buffers);
  let uncovered = 0;

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const gap = desired - walk.endEnergy;
    if (Math.abs(gap) <= EV_ENERGY_ABS_TOL_KWH) {
      uncovered = 0;
      break;
    }
    if (gap > 0) {
      const extra = packShortfall(input, walk, gap, dtHours, buffers.extra);
      let added = 0;
      for (let i = 0; i < n; i++) {
        plan[i] += extra[i];
        added += extra[i];
      }
      uncovered = gap - added;
      if (added <= EV_ENERGY_ABS_TOL_KWH) break;
    } else {
      let remove = -gap;
      for (let i = 0; i < n && remove > EV_ENERGY_ABS_TOL_KWH; i++) {
        const cut = Math.min(plan[i], remove);
        plan[i] -= cut;
        remove -= cut;
      }
      uncovered = 0;
    }
    walk = walkInterval(input, plan, dtHours, buffers);
    for (let i = 0; i < n; i++) plan[i] = walk.grid[i];
  }

  if (walk.endEnergy < -EV_ENERGY_ABS_TOL_KWH || walk.endEnergy > input.capacity + EV_ENERGY_ABS_TOL_KWH) {
    throw new Error("phased EV interval left the vehicle capacity");
  }

  return {
    surplus: walk.surplus.slice(0, n),
    grid: walk.grid.slice(0, n),
    endEnergy: walk.endEnergy,
    uncoveredGridKwh: Math.max(0, uncovered),
  };
}
