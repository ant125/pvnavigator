/**
 * Facts about the evaluation that the landing page quotes. Read from the
 * constants the simulation and the economics run with, so page text cannot
 * drift from the model (docs/internal/speicherwert-model.md §4, §5, §8a).
 */
import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH, DEFAULT_MULTI_YEAR_YEARS } from "@pv-core/calculations";
import { linearUsableCapacityFraction } from "@energy-simulation/core";

import { GROWTH_OPTIONS } from "./storedSolar";

/** 28 usable capacities 3–30 kWh in 1 kWh steps; weather years 2006–2020. The 10/15-year horizons are operating years. */
export function modelScope() {
  const sizes = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;
  const years = DEFAULT_MULTI_YEAR_YEARS;
  return {
    sizeCount: sizes.length,
    minKwh: sizes[0],
    maxKwh: sizes[sizes.length - 1],
    weatherYearCount: years.length,
    firstWeatherYear: years[0],
    lastWeatherYear: years[years.length - 1],
  };
}

/** Linear ageing scenario: remaining usable capacity after 10 and 15 years, in percent (the 15-year value is an extrapolation). */
export function ageingScenario() {
  return {
    after10Pct: Math.round(linearUsableCapacityFraction(10) * 100),
    after15Pct: Math.round(linearUsableCapacityFraction(15) * 100),
  };
}

/** "1 %, 2 % oder 3 %", from the economics engine's scenario set. */
export function growthRatesText(): string {
  const rates = GROWTH_OPTIONS.map((o) => `${o.pct} %`);
  return `${rates.slice(0, -1).join(", ")} oder ${rates[rates.length - 1]}`;
}
