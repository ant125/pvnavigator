import { SOURCE_REUSE_POLICY_V1 } from "@energy-simulation/core";

import type { SourceListRow } from "@/server/sourceList";

/** Stored SPEICHERGRENZE row as the start page selects it (test data). */
export function sourceRow(id: string, over: Partial<SourceListRow> = {}): SourceListRow {
  return {
    id,
    created_at: "2026-12-16T09:30:00Z",
    address_key: "addr-1",
    summary_address: "Teststraße 1, 80331 München",
    summary_pv_kwp: 9.8,
    summary_consumption_kwh: 4500,
    input: {
      pvSystemKwP: 9.8,
      tiltDeg: 35,
      azimuthDeg: 180,
      annualConsumptionKWh: 4500,
      heatPumpEnabled: false,
      ev: { enabled: false },
    },
    result_schema_version: SOURCE_REUSE_POLICY_V1.resultSchemaVersion,
    battery_model_version: SOURCE_REUSE_POLICY_V1.batteryModelVersion,
    snapshot_ev: { enabled: false },
    snapshot_baseline: null,
    snapshot_baseline_load: null,
    snapshot_presentation: { recommendedPlanningSize: 8 },
    ...over,
  };
}
