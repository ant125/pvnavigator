import type { C250Configuration, C250Curves, C250Interannual } from "./c250Study";
import { formatDeNumber } from "./formatDe";

/** German labels and statistics of Abbildung 3 and 4; no data import, so that client bundles stay small. */

const NBSP = "\u00a0";

export function heatPumpLabel(c: C250Configuration, study: C250Curves): string {
  return c.heatPump
    ? `Luft/Wasser, ${formatDeNumber(study.heatPump.annualKwh, 0)}${NBSP}kWh pro Jahr`
    : "keine";
}

export function evLabel(c: C250Configuration, study: C250Curves): string {
  return c.ev
    ? `Heimladung mit bis zu ${formatDeNumber(study.ev.homeChargePowerKw, 0)}${NBSP}kW`
    : "keines";
}

/** Short form for the selector and the legend. */
export function configurationLabel(c: C250Configuration): string {
  const loads = [c.heatPump ? "Wärmepumpe" : "", c.ev ? "Elektroauto" : ""].filter(Boolean);
  return `${c.id}: ${c.pvKwp}${NBSP}kWp, Haushalt ${formatDeNumber(c.householdKwh, 0)}${NBSP}kWh, ${
    loads.length > 0 ? loads.join(" und ") : "ohne Zusatzlast"
  }`;
}

export function limitLabel(c: C250Configuration, study: C250Curves): string {
  if (c.limitKwh !== null) return `${c.limitKwh}${NBSP}kWh`;
  const sizes = study.capacitiesKwh;
  return `nicht ermittelt: Keine untersuchte Kapazität von ${sizes[0]} bis ${sizes[sizes.length - 1]}${NBSP}kWh erfüllt das Kriterium`;
}

export function interannualStatistics(data: C250Interannual) {
  const values = data.annualCycles;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  const belowThreshold = values.filter((v) => v < data.thresholdCyclesPerYear).length;
  return {
    mean: values.reduce((sum, v) => sum + v, 0) / values.length,
    median: (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    belowThreshold,
    atLeastThreshold: values.length - belowThreshold,
  };
}
