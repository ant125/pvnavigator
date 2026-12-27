import { BATTERY_MODEL_VERSION } from "../../../../packages/pv-core";

/**
 * Whether an open robustness analysis of a saved report may be continued by
 * the running code (battery model {@link BATTERY_MODEL_VERSION}).
 *
 * The continuation merges new profile rows into the stored snapshot, so it
 * must not mix battery models within one report. Only a report from the same
 * model version may be continued; any other or unreadable version is refused.
 * The stored report and its finished profile rows stay unchanged; a new
 * calculation is needed.
 *
 * Up to model 1.3.0 a reserve-free 1.2.0 report was allowed, because 1.3.0
 * only added the reserve maintenance. Model 1.3.1 corrects the normal charging
 * boundary, which also changes reserve-free results whenever the battery
 * fills, so that exception no longer holds.
 */
export type RobustnessModelGuard =
  | { status: "allowed" }
  | { status: "refused"; message: string };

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
  if (row.battery_model_version === BATTERY_MODEL_VERSION) return { status: "allowed" };
  return { status: "refused", message: ROBUSTNESS_MODEL_REFUSED_MESSAGE };
}
