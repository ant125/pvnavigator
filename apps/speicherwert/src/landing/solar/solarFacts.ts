/**
 * Model facts quoted by the landing page, read from the constants the
 * simulation and the economics run with (via `../modelFacts` and
 * `../storedSolar`), so the page text cannot drift from the model.
 * Server-only in practice: `../modelFacts` pulls in the simulation packages,
 * which must not reach the browser bundle. Client components receive these
 * values as props.
 */
import { ageingScenario, modelScope } from "../modelFacts";
import { GROWTH_OPTIONS } from "../storedSolar";
import type { DemoFacts } from "./reference";

export function demoFacts(): DemoFacts {
  const scope = modelScope();
  const ageing = ageingScenario();
  return {
    sizeCount: scope.sizeCount,
    minKwh: scope.minKwh,
    maxKwh: scope.maxKwh,
    weatherYearCount: scope.weatherYearCount,
    firstWeatherYear: scope.firstWeatherYear,
    lastWeatherYear: scope.lastWeatherYear,
    ageingAfter10Pct: ageing.after10Pct,
    ageingAfter15Pct: ageing.after15Pct,
  };
}

/** "2 % pro Jahr (Standard); 1 % und 3 % zum Vergleich", from the economics engine's scenario set. */
export function growthScenarioText(): string {
  const standard = GROWTH_OPTIONS.find((o) => o.isDefault)!;
  const others = GROWTH_OPTIONS.filter((o) => !o.isDefault).map((o) => `${o.pct} %`);
  return `${standard.pct} % pro Jahr (Standard); ${others.join(" und ")} zum Vergleich`;
}
