import {
  EV_ENERGY_ABS_TOL_KWH,
  EV_MODEL_VERSION,
  EV_SLOTS_PER_DAY,
  EV_SOLVER_MAX_PASSES,
  EV_SURPLUS_METHODOLOGY_SOURCE_IDS,
  EV_TIME_STEP_HOURS,
  evPhasedSurplusMethodologySourceIds,
} from "./constants";
import {
  dayIsFullyConnected,
  ordinaryEventSlot,
  ordinarySlotAcceptsHomeCharge,
} from "./ordinaryAllDay";
import {
  buildEvModelDays,
  countEvDayTypes,
  evYearSlotCount,
  isLeapYear,
} from "./calendar";
import { assertEvConservation, assertEvProfileBounds } from "./invariants";
import { infeasible, invalidInput } from "./errors";
import { normalizeDrivingDistances, type EvNormalization } from "./normalize";
import { nearlyEqual } from "./numeric";
import { validateEvProfileInput } from "./validate";
import { countAvailableSlots, materializeHomeAvailability } from "./windows";
import {
  declaredWorkplaceKwh,
  placeWorkplaceEvents,
  workplaceOfferByDay,
} from "./workplace";
import { allocatePhasedInterval } from "./phaseAllocation";
import type { EvWallboxPhaseMode } from "./phaseLimits";
import type {
  CreateEvProfileInput,
  EvAvailability,
  EvProfileMeta,
  EvSolverGuards,
} from "./types";

/**
 * PV-Überschuss bevorzugen.
 *
 * Continuous vehicle energy. The departure is the existing daily event
 * boundary (first unavailable slot, or slot 0 when the day is fully
 * connected). The target at that boundary is the upcoming trip plus the
 * configured reserve, capped by usable capacity.
 *
 * PV surplus is taken on connected slots with free capacity, including
 * above the target. Grid energy is only the remaining shortfall, placed
 * on the latest connected slots before the departure that still have
 * power headroom. A midnight slot is not a trigger.
 *
 * Forecast: the supplied surplus series is known for the whole horizon
 * before the grid slots are chosen (perfect foresight of that series).
 * No extra EV loss factor: AC kWh equals the change in vehicle energy.
 */

export type EvChargingStrategy = "unmanaged" | "pv-surplus";

export type EvHorizonInput = {
  dailyKm: readonly number[];
  consumptionKwhPer100Km: number;
  usableBatteryCapacityKwh: number;
  maxHomeChargePowerKw: number;
  /** Length `days × 96`. True when home charging is allowed. */
  connected: readonly boolean[];
  /** Per day, slot 0–95 at which drive then workplace is applied. */
  eventBoundarySlot: readonly number[];
  workplaceOfferByDay: ArrayLike<number>;
  energyStartKwh: number;
  strategy: EvChargingStrategy;
  /**
   * Energy that must still be in the vehicle at departure, in addition
   * to the upcoming trip. Required for `pv-surplus`. Ignored by unmanaged.
   */
  reserveKwh?: number;
  /**
   * AC surplus the car may take, after inflexible load and auxiliary.
   * Length `days × 96`. Required for `pv-surplus`.
   */
  pvSurplusKwh?: ArrayLike<number>;
  /**
   * Wallbox phase band. Absent keeps the continuous 0…Pmax surplus path.
   * Present applies 1.38/4.14 kW and the automatic 3.68 kW single-phase cap.
   */
  phaseMode?: EvWallboxPhaseMode;
  /**
   * Year solver. Slots after the last departure may hold the grid top-up
   * the first departure cannot cover from the start of the same pass.
   * The next pass starts from `energyEndKwh`.
   */
  cyclicTail?: boolean;
  /**
   * Departures already built for this calendar and driving profile.
   * Present only when the year context is reused across storage sizes.
   * The trip energy and event slots stay those of a fresh build.
   */
  preparedDepartures?: readonly { day: number; slot: number; trip: number }[];
  preparedIsEvent?: readonly boolean[];
};

export type EvHorizonResult = {
  /** Home AC energy, surplus plus grid. Unmanaged charging lives here too. */
  homeKwh: number[];
  surplusKwh: number[];
  gridKwh: number[];
  /** Vehicle energy at the start of the slot, before drive and before charge. */
  energyBeforeSlotKwh: number[];
  energyStartKwh: number;
  energyEndKwh: number;
  drivingServedKwh: number;
  drivingUnservedKwh: number;
  workplaceAcceptedKwh: number;
  workplaceRejectedKwh: number;
  homeChargedKwh: number;
  surplusChargedKwh: number;
  gridChargedKwh: number;
  /** Grid energy that did not fit into the connection window before departure. */
  uncoveredGridKwh: number;
  minEnergyKwh: number;
  maxEnergyKwh: number;
};

export type EvSurplusProfileResult = {
  profile: number[];
  /** Grid top-up only. The stationary battery must not serve this slice. */
  gridOnlyKwh: number[];
  surplusKwh: number[];
  meta: EvProfileMeta;
};

const DEFAULT_GUARDS: EvSolverGuards = {
  initialEnergyKwh: 0,
  maxPasses: EV_SOLVER_MAX_PASSES,
  energyAbsTolKwh: EV_ENERGY_ABS_TOL_KWH,
};

function assertBounds(energy: number, capacity: number, context: string): void {
  if (
    energy < -EV_ENERGY_ABS_TOL_KWH ||
    energy > capacity + EV_ENERGY_ABS_TOL_KWH
  ) {
    throw infeasible(
      "VEHICLE_ENERGY_OUT_OF_BOUNDS",
      `EV vehicle energy left [0, capacity] (${context})`,
      { energy, capacity, context }
    );
  }
}

/**
 * Surplus offered to the car: PV left after inflexible load and the
 * stationary system's auxiliary draw. Negative results are zero.
 * The home battery has not taken this energy yet.
 */
export function availableEvPvSurplusKwh(
  pvKwh: ArrayLike<number>,
  inflexibleLoadKwh: ArrayLike<number>,
  auxiliaryKwhPerStep: number
): number[] {
  if (pvKwh.length !== inflexibleLoadKwh.length) {
    throw invalidInput(
      "INVALID_SURPLUS_SERIES",
      "PV and inflexible load series must have the same length",
      { pv: pvKwh.length, load: inflexibleLoadKwh.length }
    );
  }
  if (!Number.isFinite(auxiliaryKwhPerStep) || auxiliaryKwhPerStep < 0) {
    throw invalidInput(
      "INVALID_SURPLUS_SERIES",
      "auxiliary energy per step must be a finite number ≥ 0",
      { auxiliaryKwhPerStep }
    );
  }
  const out = new Array<number>(pvKwh.length);
  for (let i = 0; i < pvKwh.length; i++) {
    const pv = pvKwh[i];
    const load = inflexibleLoadKwh[i];
    if (!Number.isFinite(pv) || pv < 0 || !Number.isFinite(load) || load < 0) {
      throw invalidInput(
        "INVALID_SURPLUS_SERIES",
        "PV and inflexible load must be finite and ≥ 0",
        { index: i, pv, load }
      );
    }
    const raw = pv - load - auxiliaryKwhPerStep;
    out[i] = raw > 0 ? raw : 0;
  }
  return out;
}

function requireSurplusInput(input: EvHorizonInput, steps: number): {
  reserveKwh: number;
  pvSurplusKwh: ArrayLike<number>;
} {
  const reserveKwh = input.reserveKwh ?? Number.NaN;
  if (!Number.isFinite(reserveKwh) || reserveKwh < 0) {
    throw invalidInput(
      "INVALID_RESERVE",
      "PV-surplus strategy requires a finite reserve ≥ 0 kWh",
      { reserveKwh: input.reserveKwh }
    );
  }
  const pvSurplusKwh = input.pvSurplusKwh;
  if (pvSurplusKwh == null || pvSurplusKwh.length !== steps) {
    throw invalidInput(
      "INVALID_SURPLUS_SERIES",
      "PV-surplus strategy requires one surplus value per slot",
      { length: pvSurplusKwh?.length ?? 0, steps }
    );
  }
  return { reserveKwh, pvSurplusKwh };
}

/**
 * One forward horizon. `pv-surplus` plans each departure from the energy
 * at the previous departure. Unmanaged charging matches ordinary EV v1:
 * a bounded window fills free capacity while connected. A full-day mask
 * writes that load only from 11:00 to 16:00 and books mileage there.
 */
type YearScratch = {
  home: number[];
  surplus: number[];
  grid: number[];
  before: number[];
  isEvent: boolean[];
  rangeA: number[];
  rangeB: number[];
  steps: number;
};

let yearScratch: YearScratch | null = null;

function yearBuffers(steps: number): YearScratch {
  if (!yearScratch || yearScratch.steps < steps) {
    yearScratch = {
      home: new Array<number>(steps).fill(0),
      surplus: new Array<number>(steps).fill(0),
      grid: new Array<number>(steps).fill(0),
      before: new Array<number>(steps).fill(0),
      isEvent: new Array<boolean>(steps).fill(false),
      rangeA: new Array<number>(steps).fill(0),
      rangeB: new Array<number>(steps).fill(0),
      steps,
    };
    return yearScratch;
  }
  yearScratch.home.fill(0, 0, steps);
  yearScratch.surplus.fill(0, 0, steps);
  yearScratch.grid.fill(0, 0, steps);
  yearScratch.before.fill(0, 0, steps);
  if (!yearScratch.isEvent) {
    yearScratch.isEvent = new Array<boolean>(yearScratch.steps).fill(false);
  }
  yearScratch.isEvent.fill(false, 0, steps);
  return yearScratch;
}

function detachHorizon(result: EvHorizonResult, steps: number): EvHorizonResult {
  return {
    ...result,
    homeKwh: result.homeKwh.slice(0, steps),
    surplusKwh: result.surplusKwh.slice(0, steps),
    gridKwh: result.gridKwh.slice(0, steps),
    energyBeforeSlotKwh: result.energyBeforeSlotKwh.slice(0, steps),
  };
}

export function simulateEvHorizon(input: EvHorizonInput): EvHorizonResult {
  return detachHorizon(simulateEvHorizonInPlace(input), input.dailyKm.length * EV_SLOTS_PER_DAY);
}

function simulateEvHorizonInPlace(input: EvHorizonInput): EvHorizonResult {
  const days = input.dailyKm.length;
  const steps = days * EV_SLOTS_PER_DAY;
  const capacity = input.usableBatteryCapacityKwh;
  const maxSlot = input.maxHomeChargePowerKw * EV_TIME_STEP_HOURS;
  if (
    days < 1 ||
    input.connected.length !== steps ||
    input.eventBoundarySlot.length !== days ||
    !Number.isFinite(maxSlot) ||
    maxSlot < 0
  ) {
    throw invalidInput(
      "INVALID_SURPLUS_SERIES",
      "EV horizon lengths must match the day count",
      {
        days,
        connected: input.connected.length,
        boundaries: input.eventBoundarySlot.length,
      }
    );
  }

  const surplusMode = input.strategy === "pv-surplus";
  const ordinaryFullDay = surplusMode
    ? null
    : Array.from({ length: days }, (_, day) =>
        dayIsFullyConnected(input.connected, day)
      );
  const surplusInput = surplusMode
    ? requireSurplusInput(input, steps)
    : null;
  const reserveKwh = surplusInput?.reserveKwh ?? 0;
  const pvSurplusKwh = surplusInput?.pvSurplusKwh;

  const buffers = yearBuffers(steps);
  const homeKwh = buffers.home;
  const surplusKwh = buffers.surplus;
  const gridKwh = buffers.grid;
  const energyBeforeSlotKwh = buffers.before;
  const prepared = input.preparedDepartures;
  const isEvent = prepared && input.preparedIsEvent
    ? input.preparedIsEvent
    : buffers.isEvent;

  type Departure = { day: number; slot: number; trip: number };
  const departures: readonly Departure[] = prepared ?? [];
  if (!prepared) {
    const built: Departure[] = [];
    for (let day = 0; day < days; day++) {
      const boundary = ordinaryEventSlot(
        input.eventBoundarySlot[day],
        ordinaryFullDay?.[day] ?? false
      );
      if (
        !Number.isInteger(boundary) ||
        boundary < 0 ||
        boundary >= EV_SLOTS_PER_DAY
      ) {
        throw invalidInput(
          "INVALID_WINDOW",
          "event boundary slot must be an integer in 0–95",
          { day, boundary }
        );
      }
      const slot = day * EV_SLOTS_PER_DAY + boundary;
      buffers.isEvent[slot] = true;
      const km = input.dailyKm[day];
      if (!Number.isFinite(km) || km < 0) {
        throw invalidInput("INVALID_TYPICAL_KM", "daily km must be finite and ≥ 0", {
          day,
          km,
        });
      }
      built.push({
        day,
        slot,
        trip: (km * input.consumptionKwhPer100Km) / 100,
      });
    }
    (departures as Departure[]).push(...built);
  }

  let energy = input.energyStartKwh;
  assertBounds(energy, capacity, "start");
  let drivingServedKwh = 0;
  let drivingUnservedKwh = 0;
  let workplaceAcceptedKwh = 0;
  let workplaceRejectedKwh = 0;
  let uncoveredGridKwh = 0;
  let minEnergyKwh = energy;
  let maxEnergyKwh = energy;

  const note = (value: number): void => {
    if (value < minEnergyKwh) minEnergyKwh = value;
    if (value > maxEnergyKwh) maxEnergyKwh = value;
  };

  const applyDrive = (demand: number): void => {
    const served = Math.min(energy, demand);
    energy -= served;
    drivingServedKwh += served;
    drivingUnservedKwh += demand - served;
    assertBounds(energy, capacity, "after driving");
    note(energy);
  };

  const applyWorkplace = (day: number): void => {
    const offer = input.workplaceOfferByDay[day] ?? 0;
    const free = Math.max(0, capacity - energy);
    const accepted = Math.min(free, offer);
    energy += accepted;
    workplaceAcceptedKwh += accepted;
    workplaceRejectedKwh += offer - accepted;
    assertBounds(energy, capacity, "after workplace");
    note(energy);
  };

  const takeSurplus = (slot: number, energyNow: number): number => {
    if (!input.connected[slot] || !pvSurplusKwh) return 0;
    const offer = pvSurplusKwh[slot] ?? 0;
    if (!Number.isFinite(offer) || offer < 0) {
      throw invalidInput(
        "INVALID_SURPLUS_SERIES",
        "PV surplus values must be finite and ≥ 0",
        { slot, offer }
      );
    }
    return Math.min(offer, maxSlot, Math.max(0, capacity - energyNow));
  };

  /**
   * Write home energy on `[from, to)`.
   * Surplus is taken in time order. Grid, including `extraGridKwh`,
   * is placed on the latest connected slots with remaining power room.
   * Returns energy at `to`, before any event that falls on `to`.
   */
  const applyRange = (
    from: number,
    to: number,
    energy0: number,
    target: number,
    extraGridKwh: number
  ): number => {
    if (from >= to) return energy0;
    if (!surplusMode) {
      let cursor = energy0;
      for (let slot = from; slot < to; slot++) {
        if (!isEvent[slot]) energyBeforeSlotKwh[slot] = cursor;
        const day = Math.floor(slot / EV_SLOTS_PER_DAY);
        const slotInDay = slot - day * EV_SLOTS_PER_DAY;
        let add = 0;
        if (
          ordinarySlotAcceptsHomeCharge(
            slotInDay,
            input.connected[slot],
            ordinaryFullDay?.[day] ?? false
          )
        ) {
          add = Math.min(maxSlot, Math.max(0, capacity - cursor));
        }
        homeKwh[slot] = add;
        cursor += add;
        assertBounds(cursor, capacity, "after unmanaged home charging");
        note(cursor);
      }
      return cursor;
    }

    if (input.phaseMode) {
      const allocated = allocatePhasedInterval({
        from,
        to,
        energy0,
        target,
        extraGridKwh,
        capacity,
        maxPowerKw: input.maxHomeChargePowerKw,
        mode: input.phaseMode,
        connected: input.connected,
        offerKwh: pvSurplusKwh ?? [],
        dtHours: EV_TIME_STEP_HOURS,
      });
      let cursor = energy0;
      for (let slot = from; slot < to; slot++) {
        if (!isEvent[slot]) energyBeforeSlotKwh[slot] = cursor;
        const offset = slot - from;
        const surplus = allocated.surplus[offset] ?? 0;
        const grid = allocated.grid[offset] ?? 0;
        surplusKwh[slot] = surplus;
        gridKwh[slot] = grid;
        homeKwh[slot] = surplus + grid;
        cursor += surplus + grid;
        assertBounds(cursor, capacity, "after phased home charging");
        note(cursor);
      }
      uncoveredGridKwh += allocated.uncoveredGridKwh;
      return cursor;
    }

    const slotSurplus = buffers.rangeA;
    const rangeWidth = to - from;
    slotSurplus.fill(0, 0, rangeWidth);
    let cursor = energy0;
    for (let slot = from; slot < to; slot++) {
      const take = takeSurplus(slot, cursor);
      slotSurplus[slot - from] = take;
      cursor += take;
    }
    const afterSurplus = cursor;
    const shortfall = Math.max(0, target - afterSurplus);
    let remain = shortfall + Math.max(0, extraGridKwh);
    const slotGrid = buffers.rangeB;
    slotGrid.fill(0, 0, rangeWidth);
    for (let slot = to - 1; slot >= from && remain > EV_ENERGY_ABS_TOL_KWH; slot--) {
      if (!input.connected[slot]) continue;
      const headroom = maxSlot - slotSurplus[slot - from];
      const add = Math.min(remain, Math.max(0, headroom));
      if (add <= 0) continue;
      slotGrid[slot - from] = add;
      remain -= add;
    }
    if (remain > EV_ENERGY_ABS_TOL_KWH) uncoveredGridKwh += remain;

    cursor = energy0;
    for (let slot = from; slot < to; slot++) {
      if (!isEvent[slot]) energyBeforeSlotKwh[slot] = cursor;
      const add = slotSurplus[slot - from] + slotGrid[slot - from];
      surplusKwh[slot] = slotSurplus[slot - from];
      gridKwh[slot] = slotGrid[slot - from];
      homeKwh[slot] = add;
      cursor += add;
      assertBounds(cursor, capacity, "after surplus home charging");
      note(cursor);
    }
    return cursor;
  };

  const targetFor = (trip: number): number =>
    Math.min(capacity, trip + reserveKwh);

  let cursorSlot = 0;
  for (const departure of departures) {
    energy = applyRange(
      cursorSlot,
      departure.slot,
      energy,
      surplusMode ? targetFor(departure.trip) : 0,
      0
    );
    energyBeforeSlotKwh[departure.slot] = energy;
    applyDrive(departure.trip);
    applyWorkplace(departure.day);
    cursorSlot = departure.slot;
  }

  let extraTailGrid = 0;
  if (surplusMode && input.cyclicTail && departures.length > 0) {
    // First departure of this horizon. Its global slot is on day 0,
    // so the head is [0, that slot). The tail is what remains after
    // the last departure.
    extraTailGrid = input.phaseMode
      ? tailGridForPhasedFirstDeparture({
          from: cursorSlot,
          steps,
          energy,
          capacity,
          maxPowerKw: input.maxHomeChargePowerKw,
          mode: input.phaseMode,
          connected: input.connected,
          pvSurplusKwh: pvSurplusKwh!,
          headEnd: departures[0].slot,
          target: targetFor(departures[0].trip),
        })
      : tailGridForFirstDeparture({
          from: cursorSlot,
          steps,
          energy,
          capacity,
          maxSlot,
          connected: input.connected,
          pvSurplusKwh: pvSurplusKwh!,
          headEnd: departures[0].slot,
          target: targetFor(departures[0].trip),
        });
  }

  energy = applyRange(
    cursorSlot,
    steps,
    energy,
    0,
    extraTailGrid
  );

  let homeChargedKwh = 0;
  let surplusChargedKwh = 0;
  let gridChargedKwh = 0;
  for (let i = 0; i < steps; i++) {
    homeChargedKwh += homeKwh[i];
    surplusChargedKwh += surplusKwh[i];
    gridChargedKwh += gridKwh[i];
  }

  return {
    homeKwh,
    surplusKwh,
    gridKwh,
    energyBeforeSlotKwh,
    energyStartKwh: input.energyStartKwh,
    energyEndKwh: energy,
    drivingServedKwh,
    drivingUnservedKwh,
    workplaceAcceptedKwh,
    workplaceRejectedKwh,
    homeChargedKwh,
    surplusChargedKwh,
    gridChargedKwh,
    uncoveredGridKwh,
    minEnergyKwh,
    maxEnergyKwh,
  };
}

function tailGridForPhasedFirstDeparture(args: {
  from: number;
  steps: number;
  energy: number;
  capacity: number;
  maxPowerKw: number;
  mode: EvWallboxPhaseMode;
  connected: readonly boolean[];
  pvSurplusKwh: ArrayLike<number>;
  headEnd: number;
  target: number;
}): number {
  const evaluate = (extraGridKwh: number): number => {
    const tail = allocatePhasedInterval({
      from: args.from,
      to: args.steps,
      energy0: args.energy,
      target: 0,
      extraGridKwh,
      capacity: args.capacity,
      maxPowerKw: args.maxPowerKw,
      mode: args.mode,
      connected: args.connected,
      offerKwh: args.pvSurplusKwh,
    });
    const head = allocatePhasedInterval({
      from: 0,
      to: args.headEnd,
      energy0: tail.endEnergy,
      target: args.target,
      extraGridKwh: 0,
      capacity: args.capacity,
      maxPowerKw: args.maxPowerKw,
      mode: args.mode,
      connected: args.connected,
      offerKwh: args.pvSurplusKwh,
    });
    return head.endEnergy;
  };

  if (evaluate(0) >= args.target - EV_ENERGY_ABS_TOL_KWH) return 0;
  const maxGrid = args.capacity;
  if (evaluate(maxGrid) < args.target - EV_ENERGY_ABS_TOL_KWH) return maxGrid;
  let lo = 0;
  let hi = maxGrid;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (evaluate(mid) >= args.target) hi = mid;
    else lo = mid;
  }
  return hi;
}

function connectedSurplusTake(
  slot: number,
  energyNow: number,
  capacity: number,
  maxSlot: number,
  connected: readonly boolean[],
  pvSurplusKwh: ArrayLike<number>
): number {
  if (!connected[slot]) return 0;
  return Math.min(
    Math.max(0, pvSurplusKwh[slot] ?? 0),
    maxSlot,
    Math.max(0, capacity - energyNow)
  );
}

/**
 * Grid energy to add on the year tail so the next pass can meet the
 * first departure. Empty head (departure at slot 0) means the tail
 * itself must hold the target. Otherwise the head's own late grid is
 * used first, and the tail only covers what that head cannot.
 */
function tailGridForFirstDeparture(args: {
  from: number;
  steps: number;
  energy: number;
  capacity: number;
  maxSlot: number;
  connected: readonly boolean[];
  pvSurplusKwh: ArrayLike<number>;
  headEnd: number;
  target: number;
}): number {
  const {
    from,
    steps,
    energy,
    capacity,
    maxSlot,
    connected,
    pvSurplusKwh,
    headEnd,
    target,
  } = args;

  const surplusEnd = (start: number, slotFrom: number, slotTo: number): number => {
    let cursor = start;
    for (let slot = slotFrom; slot < slotTo; slot++) {
      cursor += connectedSurplusTake(
        slot,
        cursor,
        capacity,
        maxSlot,
        connected,
        pvSurplusKwh
      );
    }
    return cursor;
  };

  const maxReach = (start: number, slotFrom: number, slotTo: number): number => {
    const takes: number[] = [];
    let cursor = start;
    for (let slot = slotFrom; slot < slotTo; slot++) {
      const take = connectedSurplusTake(
        slot,
        cursor,
        capacity,
        maxSlot,
        connected,
        pvSurplusKwh
      );
      takes.push(take);
      cursor += take;
    }
    for (let slot = slotFrom; slot < slotTo; slot++) {
      if (!connected[slot]) continue;
      const add = Math.min(
        maxSlot - takes[slot - slotFrom],
        Math.max(0, capacity - cursor)
      );
      cursor += add;
    }
    return cursor;
  };

  const tailSurplus = surplusEnd(energy, from, steps);
  let room = 0;
  {
    let cursor = energy;
    for (let slot = from; slot < steps; slot++) {
      const take = connectedSurplusTake(
        slot,
        cursor,
        capacity,
        maxSlot,
        connected,
        pvSurplusKwh
      );
      cursor += take;
      if (connected[slot]) room += maxSlot - take;
    }
  }
  const maxGrid = Math.min(room, Math.max(0, capacity - tailSurplus));

  const reachable = (tailGrid: number): number =>
    maxReach(tailSurplus + tailGrid, 0, headEnd);

  if (reachable(0) >= target - EV_ENERGY_ABS_TOL_KWH) return 0;
  if (reachable(maxGrid) < target - EV_ENERGY_ABS_TOL_KWH) return maxGrid;

  let lo = 0;
  let hi = maxGrid;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (reachable(mid) >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function solveCyclicEvHorizon(
  input: Omit<EvHorizonInput, "energyStartKwh" | "cyclicTail">,
  guards: EvSolverGuards = DEFAULT_GUARDS
): { result: EvHorizonResult; solverPasses: number } {
  let start = guards.initialEnergyKwh;
  let previousHome = Number.NaN;
  let previousWorkplace = Number.NaN;

  for (let passIndex = 1; passIndex <= guards.maxPasses; passIndex++) {
    const result = simulateEvHorizonInPlace({
      ...input,
      energyStartKwh: start,
      cyclicTail: input.strategy === "pv-surplus",
    });
    const cyclic = nearlyEqual(
      result.energyEndKwh,
      result.energyStartKwh,
      guards.energyAbsTolKwh
    );
    const totalsStable =
      passIndex === 1 ||
      (nearlyEqual(result.homeChargedKwh, previousHome, guards.energyAbsTolKwh) &&
        nearlyEqual(
          result.workplaceAcceptedKwh,
          previousWorkplace,
          guards.energyAbsTolKwh
        ));
    if (cyclic && totalsStable) {
      if (result.drivingUnservedKwh > guards.energyAbsTolKwh) {
        throw infeasible(
          "DRIVING_UNSERVED",
          "required driving energy cannot be served by the EV vehicle buffer",
          {
            drivingUnservedKwh: result.drivingUnservedKwh,
            drivingServedKwh: result.drivingServedKwh,
            uncoveredGridKwh: result.uncoveredGridKwh,
            solverPasses: passIndex,
          }
        );
      }
      return {
        result: detachHorizon(result, input.dailyKm.length * EV_SLOTS_PER_DAY),
        solverPasses: passIndex,
      };
    }
    previousHome = result.homeChargedKwh;
    previousWorkplace = result.workplaceAcceptedKwh;
    start = result.energyEndKwh;
  }

  throw infeasible(
    "SOLVER_NO_CONVERGENCE",
    "EV cyclic year solver did not converge within the implementation guard",
    { maxPasses: guards.maxPasses, strategy: input.strategy }
  );
}

export type EvDeparture = { day: number; slot: number; trip: number };

/**
 * Calendar, driving distances, connection windows and workplace offers.
 * None of these depend on the PV residual or the home-battery size.
 */
export type EvSurplusYearContext = {
  signature: string;
  year: number;
  annualKm: number;
  consumptionKwhPer100Km: number;
  dayCounts: ReturnType<typeof countEvDayTypes>;
  normalization: EvNormalization;
  connected: boolean[];
  eventBoundarySlot: number[];
  workplaceOfferByDay: ArrayLike<number>;
  departures: EvDeparture[];
  isEvent: boolean[];
  availableSlots: number;
  dayCount: number;
};

function windowSignature(window: CreateEvProfileInput["homeWindow"]["WD"]): string {
  if (window.kind !== "bounded") return window.kind;
  return `bounded:${window.start.hour}:${window.start.minute}:${window.end.hour}:${window.end.minute}`;
}

export function evSurplusYearSignature(input: CreateEvProfileInput): string {
  const workplace = input.workplace.enabled
    ? `1:${input.workplace.kwhPerMonth}:${input.workplace.chargingDaysPerMonth}`
    : "0";
  return [
    input.year,
    input.annualKm,
    input.consumptionKwhPer100Km,
    input.typicalDailyKm.WD,
    input.typicalDailyKm.SA,
    input.typicalDailyKm.SU,
    windowSignature(input.homeWindow.WD),
    windowSignature(input.homeWindow.SA),
    windowSignature(input.homeWindow.SU),
    workplace,
  ].join("|");
}

export function prepareEvSurplusYear(input: CreateEvProfileInput): EvSurplusYearContext {
  validateEvProfileInput(input);
  const days = buildEvModelDays(input.year);
  evYearSlotCount(days);
  const dayCounts = countEvDayTypes(days);
  const normalization = normalizeDrivingDistances(
    input.annualKm,
    input.typicalDailyKm,
    days,
    dayCounts
  );
  const availability = materializeHomeAvailability(days, input.homeWindow);
  const steps = availability.mask.length;
  const isEvent = new Array<boolean>(steps).fill(false);
  const departures: EvDeparture[] = [];
  for (let day = 0; day < days.length; day++) {
    const boundary = ordinaryEventSlot(availability.eventBoundarySlot[day], false);
    if (
      !Number.isInteger(boundary) ||
      boundary < 0 ||
      boundary >= EV_SLOTS_PER_DAY
    ) {
      throw invalidInput(
        "INVALID_WINDOW",
        "event boundary slot must be an integer in 0–95",
        { day, boundary }
      );
    }
    const slot = day * EV_SLOTS_PER_DAY + boundary;
    isEvent[slot] = true;
    const km = normalization.dailyKm[day];
    if (!Number.isFinite(km) || km < 0) {
      throw invalidInput("INVALID_TYPICAL_KM", "daily km must be finite and ≥ 0", {
        day,
        km,
      });
    }
    departures.push({
      day,
      slot,
      trip: (km * input.consumptionKwhPer100Km) / 100,
    });
  }
  return {
    signature: evSurplusYearSignature(input),
    year: input.year,
    annualKm: input.annualKm,
    consumptionKwhPer100Km: input.consumptionKwhPer100Km,
    dayCounts,
    normalization,
    connected: availability.mask,
    eventBoundarySlot: availability.eventBoundarySlot,
    workplaceOfferByDay: workplaceOfferByDay(
      days.length,
      placeWorkplaceEvents(days, input.workplace)
    ),
    departures,
    isEvent,
    availableSlots: countAvailableSlots(availability.mask),
    dayCount: days.length,
  };
}

function availabilityFromMask(
  days: number,
  connected: readonly boolean[],
  eventBoundarySlot: readonly number[]
): EvAvailability {
  return {
    mask: connected.slice(),
    eventBoundarySlot: eventBoundarySlot.slice(),
  };
}

export function createEvSurplusProfile(
  input: CreateEvProfileInput & {
    reserveKwh: number;
    pvSurplusKwh: ArrayLike<number>;
    phaseMode?: EvWallboxPhaseMode;
    /** Reused across home-battery sizes. The residual is not part of it. */
    preparation?: EvSurplusYearContext;
  }
): EvSurplusProfileResult {
  validateEvProfileInput(input);
  if (!Number.isFinite(input.reserveKwh) || input.reserveKwh < 0) {
    throw invalidInput(
      "INVALID_RESERVE",
      "reserveKwh must be a finite number ≥ 0",
      { reserveKwh: input.reserveKwh }
    );
  }
  const prepared = input.preparation;
  if (prepared && prepared.signature !== evSurplusYearSignature(input)) {
    throw invalidInput(
      "INVALID_SURPLUS_SERIES",
      "EV year context does not match the charging input",
      { year: input.year }
    );
  }
  const context = prepared ?? prepareEvSurplusYear(input);
  if (input.pvSurplusKwh.length !== context.connected.length) {
    throw invalidInput(
      "INVALID_SURPLUS_SERIES",
      "PV surplus series length must match the EV year",
      { length: input.pvSurplusKwh.length, steps: context.connected.length }
    );
  }

  const { result: pass, solverPasses } = solveCyclicEvHorizon({
    dailyKm: context.normalization.dailyKm,
    consumptionKwhPer100Km: input.consumptionKwhPer100Km,
    usableBatteryCapacityKwh: input.usableBatteryCapacityKwh,
    maxHomeChargePowerKw: input.maxHomeChargePowerKw,
    connected: context.connected,
    eventBoundarySlot: context.eventBoundarySlot,
    workplaceOfferByDay: context.workplaceOfferByDay,
    strategy: "pv-surplus",
    reserveKwh: input.reserveKwh,
    pvSurplusKwh: input.pvSurplusKwh,
    phaseMode: input.phaseMode,
    preparedDepartures: context.departures,
    preparedIsEvent: context.isEvent,
  });

  const annualDrivingDemandKwh =
    (input.annualKm * input.consumptionKwhPer100Km) / 100;
  const annualHomeWindowCapacityKwh =
    context.availableSlots * input.maxHomeChargePowerKw * EV_TIME_STEP_HOURS;

  const meta: EvProfileMeta = {
    year: input.year,
    modelVersion: EV_MODEL_VERSION,
    methodologySourceIds: EV_SURPLUS_METHODOLOGY_SOURCE_IDS,
    calendarRemap: true,
    leapDayOmitted: isLeapYear(input.year),
    timeStepHours: EV_TIME_STEP_HOURS,
    steps: pass.homeKwh.length,
    annualKm: input.annualKm,
    consumptionKwhPer100Km: input.consumptionKwhPer100Km,
    usableBatteryCapacityKwh: input.usableBatteryCapacityKwh,
    maxHomeChargePowerKw: input.maxHomeChargePowerKw,
    windows: {
      WD: cloneWindow(input.homeWindow.WD),
      SA: cloneWindow(input.homeWindow.SA),
      SU: cloneWindow(input.homeWindow.SU),
    },
    workplace: input.workplace.enabled
      ? {
          enabled: true,
          kwhPerMonth: input.workplace.kwhPerMonth,
          chargingDaysPerMonth: input.workplace.chargingDaysPerMonth,
        }
      : { enabled: false },
    annualDrivingDemandKwh,
    drivingServedKwh: pass.drivingServedKwh,
    drivingUnservedKwh: pass.drivingUnservedKwh,
    workplaceDeclaredKwh: declaredWorkplaceKwh(input.workplace),
    workplaceAcceptedKwh: pass.workplaceAcceptedKwh,
    workplaceRejectedKwh: pass.workplaceRejectedKwh,
    homeChargedKwh: pass.homeChargedKwh,
    annualHomeWindowCapacityKwh,
    energyStartKwh: pass.energyStartKwh,
    energyEndKwh: pass.energyEndKwh,
    impliedAnnualKmFromTypicalDistances:
      context.normalization.impliedAnnualKmFromTypicalDistances,
    normalizationFactor: context.normalization.normalizationFactor,
    impliedAnnualKmFromYearCalendar:
      context.normalization.impliedAnnualKmFromYearCalendar,
    yearNormalizationFactor: context.normalization.yearNormalizationFactor,
    dayCounts: context.dayCounts,
    solverPasses,
    chargingStrategy: "pv-surplus",
    reserveKwh: input.reserveKwh,
    ...(input.phaseMode
      ? {
          phaseMode: input.phaseMode,
          surplusChargedKwh: pass.surplusChargedKwh,
          gridChargedKwh: pass.gridChargedKwh,
          methodologySourceIds: evPhasedSurplusMethodologySourceIds(
            input.phaseMode === "automatic"
          ),
        }
      : {}),
  };

  const profileResult = { profile: pass.homeKwh, meta };
  assertEvConservation(profileResult);
  assertEvProfileBounds(
    profileResult,
    availabilityFromMask(
      context.dayCount,
      context.connected,
      context.eventBoundarySlot
    ),
    input.maxHomeChargePowerKw,
    input.usableBatteryCapacityKwh
  );

  return {
    profile: pass.homeKwh,
    gridOnlyKwh: pass.gridKwh,
    surplusKwh: pass.surplusKwh,
    meta,
  };
}

function cloneWindow(window: CreateEvProfileInput["homeWindow"]["WD"]) {
  if (window.kind === "bounded") {
    return {
      kind: "bounded" as const,
      start: { ...window.start },
      end: { ...window.end },
    };
  }
  return { kind: window.kind };
}
