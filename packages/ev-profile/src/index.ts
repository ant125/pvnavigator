/**
 * SpeicherGrenze EV v1 home-charging profile.
 *
 * Pure module: no app imports, no filesystem, no PVGIS, no stationary
 * battery physics, no report copy. Hidden behavioural defaults are not
 * applied. User-entered kWh/100 km is the charging-energy input.
 *
 * Calendar WD/SA/SU classification is reused from `@bdew-profile/loader/calendar`.
 *
 * Do not import in client components.
 */

export {
  EV_ENERGY_ABS_TOL_KWH,
  EV_ENERGY_REL_TOL,
  EV_METHODOLOGY_SOURCE_IDS,
  EV_MODEL_VERSION,
  EV_PV_SURPLUS_PREFERENCE_SOURCE_ID,
  EV_SURPLUS_METHODOLOGY_SOURCE_IDS,
  EV_REFERENCE_DAY_COUNTS,
  EV_SLOTS_PER_DAY,
  EV_SOLVER_MAX_PASSES,
  EV_STEPS_PER_NON_LEAP_YEAR,
  EV_TIME_STEP_HOURS,
} from "./constants";
export { createEvProfile } from "./createEvProfile";
export {
  EV_ALL_DAY_ASSUMED_CHARGE_END_SLOT,
  EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID,
  EV_ALL_DAY_ASSUMED_CHARGE_START_SLOT,
  dayIsFullyConnected,
  isAllDayHomeWindow,
  ordinaryEventSlot,
  ordinarySlotAcceptsHomeCharge,
} from "./ordinaryAllDay";
export {
  availableEvPvSurplusKwh,
  createEvSurplusProfile,
  evSurplusYearSignature,
  prepareEvSurplusYear,
  simulateEvHorizon,
  solveCyclicEvHorizon,
} from "./surplusDispatch";
export type { EvSurplusYearContext } from "./surplusDispatch";
export {
  EV_AUTOMATIC_SINGLE_MAX_KW,
  EV_MIN_POWER_SINGLE_KW,
  EV_MIN_POWER_THREE_KW,
  EV_SURPLUS_SINGLE_PHASE_POWER_KW,
  EV_SURPLUS_THREE_PHASE_POWER_KW,
  isEvWallboxPhaseMode,
  phaseBandForSurplusPower,
  phaseModeAllowsMaxPower,
  surplusSlotEnergyKwh,
} from "./phaseLimits";
export type { EvWallboxPhaseMode } from "./phaseLimits";
export {
  EV_AUTOMATIC_PHASE_SWITCH_SOURCE_ID,
  EV_CHARGE_POWER_PHASE_LIMITS_SOURCE_ID,
  EV_DEPARTURE_TARGET_TRIP_ONLY_SOURCE_ID,
  EV_SURPLUS_STORAGE_FIRST_SOURCE_ID,
  EV_WEATHER_YEAR_PERFECT_FORESIGHT_SOURCE_ID,
  WALLBOX_INSPEKTION_2025_SOURCE_ID,
  evPhasedSurplusMethodologySourceIds,
} from "./constants";
export type {
  EvChargingStrategy,
  EvHorizonInput,
  EvHorizonResult,
  EvSurplusProfileResult,
} from "./surplusDispatch";
export { EvProfileError } from "./errors";
export { preflightEvProfile } from "./preflight";
export {
  evClock,
  evWindowBounded,
  evWindowUnavailable,
} from "./windows";
export { METHODIK_EV_REFERENCE_INPUT } from "./methodikReference";
export { workplaceIndex } from "./workplace";
export type {
  CreateEvProfileInput,
  EvAvailability,
  EvClockTime,
  EvDayCounts,
  EvDayType,
  EvErrorCode,
  EvHomeWindow,
  EvHomeWindows,
  EvIssue,
  EvIssueKind,
  EvModelDay,
  EvNotableCode,
  EvPreflightResult,
  EvProfile15MinResult,
  EvProfileMeta,
  EvSolverGuards,
  EvTypicalDailyKm,
  EvWorkplaceEvent,
  EvWorkplaceInput,
  EvYearPass,
} from "./types";
