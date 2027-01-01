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

/** Compact form for the selector; the details below the chart spell out every value. */
export function compactConfigurationLabel(c: C250Configuration): string {
  const loads = [c.heatPump ? "WP" : "", c.ev ? "EV" : ""].filter(Boolean);
  return [
    c.id,
    `${c.pvKwp}${NBSP}kWp`,
    `${formatDeNumber(c.householdKwh, 0)}${NBSP}kWh`,
    ...(loads.length > 0 ? [loads.join(" + ")] : []),
  ].join(" · ");
}

/** Long form for the legend and the chart description. */
export function configurationLabel(c: C250Configuration): string {
  const loads = [c.heatPump ? "Wärmepumpe" : "", c.ev ? "Elektroauto" : ""].filter(Boolean);
  return `${c.id}: ${c.pvKwp}${NBSP}kWp, Haushalt ${formatDeNumber(c.householdKwh, 0)}${NBSP}kWh, ${
    loads.length > 0 ? loads.join(" und ") : "ohne Zusatzlast"
  }`;
}

/** Owner-approved sentence for a configuration without a qualifying capacity. */
function missingLimitSentence(study: C250Curves): string {
  const sizes = study.capacitiesKwh;
  return `Keine der untersuchten Speicherkapazitäten von ${sizes[0]} bis ${sizes[sizes.length - 1]}${NBSP}kWh erreicht im Jahresmittel ${study.thresholdCyclesPerYear} äquivalente DC-Vollzyklen.`;
}

/** Value next to the term "Technische Speichergrenze C250". */
export function limitLabel(c: C250Configuration, study: C250Curves): string {
  return c.limitKwh === null ? missingLimitSentence(study) : `${c.limitKwh}${NBSP}kWh`;
}

/** Complete sentence for descriptions and announcements. */
export function limitSentence(c: C250Configuration, study: C250Curves): string {
  return c.limitKwh === null
    ? missingLimitSentence(study)
    : `Technische Speichergrenze: ${c.limitKwh}${NBSP}kWh.`;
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
