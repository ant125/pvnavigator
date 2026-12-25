/**
 * Annual consumption total shown in the report's Stammdaten
 * („Gesamtverbrauch“): the entered household consumption plus, when the heat
 * pump is part of the calculation, its entered consumption. Presentation of
 * stored inputs only; no physics.
 *
 * A disabled heat pump is a legitimately absent component and adds nothing.
 * Missing required data is not read as zero: without a valid household value,
 * or with an enabled heat pump that has no valid consumption, the total is
 * unavailable (`null`). Such a snapshot is incomplete or damaged; new requests
 * are rejected before simulation (`assertValidHeatPumpConsumption`,
 * `withValidatedAnnualConsumption`).
 */
import { isValidHeatPumpConsumption } from "@/app/(speicher)/utils/heatPumpConsumption";

export function reportConsumptionTotalKwh(input: {
  annualConsumptionKwh: number | undefined;
  heatPumpEnabled: boolean | undefined;
  heatPumpConsumptionKwh: number | undefined;
}): number | null {
  const household = input.annualConsumptionKwh;
  if (typeof household !== "number" || !Number.isFinite(household)) return null;
  if (input.heatPumpEnabled !== true) return household;
  return isValidHeatPumpConsumption(input.heatPumpConsumptionKwh)
    ? household + input.heatPumpConsumptionKwh
    : null;
}
