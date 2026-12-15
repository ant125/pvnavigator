import { ReportDataError, type SourceEv, type SourceHeatPump, type SourceSummary } from "@/report/model";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteOf(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ReportDataError(`Quelle: ${label} fehlt.`);
  }
  return value;
}

function heatPumpOf(input: Record<string, unknown>): SourceHeatPump | null {
  if (input.heatPumpEnabled !== true) return null;
  const technology = input.heatPumpTechnology;
  if (technology !== "luftwasser" && technology !== "wasserwasser") {
    throw new ReportDataError("Quelle: unbekannte Wärmepumpenart.");
  }
  return { technology, annualConsumptionKwh: finiteOf(input.heatPumpConsumptionKWh, "Wärmepumpenverbrauch") };
}

/** Same classification as the source gate: PV surplus without `phaseMode` is EV-first. */
function evOf(input: Record<string, unknown>): SourceEv | null {
  const ev = input.ev;
  if (!isRecord(ev) || ev.enabled !== true) return null;
  const annualKm = finiteOf(ev.annualKm, "Jahresfahrleistung");
  if (ev.chargingStrategy !== "pv-surplus") return { annualKm, strategy: "unmanaged" };
  return { annualKm, strategy: ev.phaseMode != null ? "pv-surplus-storage-first" : "pv-surplus-ev-first" };
}

/** A SPEICHERGRENZE size, shown only when it lies on the compared capacity axis. */
export function sizeOnAxis(presentation: unknown, key: string, axis: readonly number[]): number | null {
  if (!isRecord(presentation)) return null;
  const value = presentation[key];
  return typeof value === "number" && axis.includes(value) ? value : null;
}

/**
 * Display facts of a SPEICHERGRENZE input (stored row before the job exists,
 * the job's frozen copy afterwards). Reads only; nothing is derived.
 */
export function sourceSummaryOf(args: {
  input: unknown;
  summaryAddress: string | null;
  presentation: unknown;
  capacityAxis: readonly number[];
}): SourceSummary {
  if (!isRecord(args.input)) throw new ReportDataError("Quelle ohne Eingaben.");
  const input = args.input;
  const reserve = input.backupReserveKwh ?? 0;
  return {
    locationLabel: args.summaryAddress?.trim() || null,
    pvSystemKwP: finiteOf(input.pvSystemKwP, "PV-Leistung"),
    tiltDeg: finiteOf(input.tiltDeg, "Neigung"),
    azimuthDeg: finiteOf(input.azimuthDeg, "Ausrichtung"),
    pvSurfaceCount: Array.isArray(input.pvSurfaces) && input.pvSurfaces.length > 0 ? input.pvSurfaces.length : 1,
    annualConsumptionKwh: finiteOf(input.annualConsumptionKWh, "Jahresverbrauch"),
    heatPump: heatPumpOf(input),
    ev: evOf(input),
    backupReserveKwh: finiteOf(reserve, "Notstromreserve"),
    planningCapacityKwh: sizeOnAxis(args.presentation, "recommendedPlanningSize", args.capacityAxis),
  };
}
