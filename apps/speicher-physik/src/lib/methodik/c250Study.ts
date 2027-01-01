import study from "./data/c250Study.json";

/**
 * Own numerical investigation behind Abbildung 3 and 4 of
 * `/methodik/technische-speicherdimensionierung`. The JSON is an unrounded
 * extract of archived results (`scripts/extractC250StudyData.mjs`); nothing
 * is simulated here. The investigation ran on kernel schema 1.2.0; the
 * recalculation with schema 1.3.0 is recorded in `provenance.recalculation`.
 */
export const C250_STUDY = study;

export type C250Configuration = {
  id: string;
  pvKwp: number;
  householdKwh: number;
  heatPump: boolean;
  ev: boolean;
  /** Largest investigated capacity with at least the threshold; `null` if none qualifies. */
  limitKwh: number | null;
  /** Mean annual equivalent DC full cycles, same order as `capacitiesKwh`. */
  meanCycles: readonly number[];
};

export type C250Curves = {
  capacitiesKwh: readonly number[];
  thresholdCyclesPerYear: number;
  heatPump: { annualKwh: number };
  ev: { homeChargePowerKw: number };
  configurations: readonly C250Configuration[];
};

export type C250Interannual = {
  configurationId: string;
  capacityKwh: number;
  thresholdCyclesPerYear: number;
  weatherYears: readonly number[];
  annualCycles: readonly number[];
};

/** Props of Abbildung 3: figure data without provenance. */
export const C250_CURVES: C250Curves = {
  capacitiesKwh: study.capacitiesKwh,
  thresholdCyclesPerYear: study.thresholdCyclesPerYear,
  heatPump: { annualKwh: study.heatPump.annualKwh },
  ev: { homeChargePowerKw: study.ev.homeChargePowerKw },
  configurations: study.configurations.map(
    ({ id, pvKwp, householdKwh, heatPump, ev, limitKwh, meanCycles }) => ({
      id,
      pvKwp,
      householdKwh,
      heatPump,
      ev,
      limitKwh,
      meanCycles,
    })
  ),
};

/** Props of Abbildung 4. */
export const C250_INTERANNUAL: C250Interannual = {
  ...study.interannual,
  thresholdCyclesPerYear: study.thresholdCyclesPerYear,
  weatherYears: study.weatherYears,
};
