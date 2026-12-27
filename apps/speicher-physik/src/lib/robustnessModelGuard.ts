import { BATTERY_MODEL_VERSION } from "../../../../packages/pv-core";

/**
 * Whether an open robustness analysis of a saved report may be continued by
 * the running code (battery model {@link BATTERY_MODEL_VERSION}).
 *
 * The continuation merges new profile rows into the stored snapshot, so it
 * must not mix battery models within one report:
 * - same model as the report: allowed;
 * - report from 1.2.0 without backup reserve: allowed. Model 1.3.0 only adds
 *   the reserve maintenance; without a reserve both models are bit-identical
 *   (all reserve-free golden masters and scenarios A–E, 2026-12-26);
 * - any other model, or 1.2.0 with a reserve: refused. The stored report and
 *   its finished profile rows stay unchanged; a new calculation is needed.
 */
export type RobustnessModelGuard =
  | { status: "allowed" }
  | { status: "refused"; message: string };

const RESERVE_FREE_EQUIVALENT_MODELS: ReadonlySet<string> = new Set(["1.2.0"]);

export const ROBUSTNESS_MODEL_REFUSED_MESSAGE =
  "Diese Robustheitsanalyse wurde mit einem älteren Batteriemodell begonnen und kann mit dem " +
  "aktuellen Modell nicht fortgesetzt werden, weil sich sonst Ergebnisse zweier Modelle in " +
  "einem Bericht mischen würden. Ihr gespeicherter Bericht bleibt unverändert. Für eine " +
  "vollständige Robustheitsanalyse wählen Sie „Eingaben bearbeiten“ und starten Sie die " +
  "Berechnung neu; sie wird als neue Berechnung gespeichert.";

export function robustnessContinuationModelGuard(row: {
  battery_model_version: unknown;
  input: unknown;
}): RobustnessModelGuard {
  const version = row.battery_model_version;
  if (version === BATTERY_MODEL_VERSION) return { status: "allowed" };
  const input =
    row.input && typeof row.input === "object" && !Array.isArray(row.input)
      ? (row.input as Record<string, unknown>)
      : {};
  const reserve = input.backupReserveKwh;
  const reserveFree =
    reserve === undefined || reserve === null || (typeof reserve === "number" && reserve === 0);
  if (typeof version === "string" && RESERVE_FREE_EQUIVALENT_MODELS.has(version) && reserveFree) {
    return { status: "allowed" };
  }
  return { status: "refused", message: ROBUSTNESS_MODEL_REFUSED_MESSAGE };
}
