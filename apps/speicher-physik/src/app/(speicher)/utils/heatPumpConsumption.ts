/**
 * Shared heat-pump consumption rule (annual electricity in kWh).
 * Used by the calculate form and by the server so the rule cannot drift.
 * No calculation physics.
 *
 * An enabled heat pump needs a finite consumption above zero. Without it the
 * scenario would leave the heat pump out (`resolveProductionHeatPump`) while
 * the request and the stored report still say it is enabled. A disabled or
 * omitted heat pump needs no consumption.
 */

export const HEAT_PUMP_CONSUMPTION_MESSAGE =
  "Bitte geben Sie den jährlichen Stromverbrauch der Wärmepumpe ein.";

/** True for a finite number above zero. */
export function isValidHeatPumpConsumption(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Throws a user-facing German Error when `heatPumpEnabled` is `true` and the
 * consumption is missing or invalid. Call before PVGIS / load / kernel.
 * Returns the params unchanged; nothing is corrected.
 */
export function assertValidHeatPumpConsumption<
  T extends { heatPumpEnabled?: unknown; heatPumpConsumptionKWh?: unknown },
>(params: T): T {
  if (
    params.heatPumpEnabled === true &&
    !isValidHeatPumpConsumption(params.heatPumpConsumptionKWh)
  ) {
    throw new Error(HEAT_PUMP_CONSUMPTION_MESSAGE);
  }
  return params;
}
