/**
 * Whether a saved SPEICHERGRENZE calculation can be opened in SPEICHERWERT
 * (display only; SPEICHERWERT checks again and decides).
 *
 * `recalculation-required` is definitive: outdated versions, or no valid
 * server-written provenance record. `unknown` means the check itself did not
 * succeed; it must never be shown as a required recalculation.
 */
import { assessSourceReuseV1 } from "@energy-simulation/core";

import { createTrustedCalculationWriter, type TrustedCalculationWriter } from "./calculationProvenance";

export type SpeicherwertSourceStatus = "usable" | "recalculation-required" | "unknown";

export async function speicherwertSourceStatus(args: {
  userId: string;
  calculationId: string;
  row: {
    input: unknown;
    result_snapshot: unknown;
    result_schema_version: unknown;
    battery_model_version: unknown;
  };
  writer?: TrustedCalculationWriter | null;
}): Promise<SpeicherwertSourceStatus> {
  try {
    if (assessSourceReuseV1(args.row).status === "recalculation-required") return "recalculation-required";
  } catch {
    // Unreadable metadata: SPEICHERWERT explains it.
    return "unknown";
  }
  try {
    const writer = args.writer === undefined ? await createTrustedCalculationWriter(args.userId) : args.writer;
    if (!writer) throw new Error("service-role key not configured");
    const { data, error } = await writer.client.rpc("check_calculation_provenance", {
      p_user_id: writer.userId,
      p_calculation_id: args.calculationId,
    });
    if (error) throw new Error(error.message);
    const status = (data as { status?: unknown } | null)?.status;
    if (status === "valid") return "usable";
    if (status === "missing" || status === "mismatch") return "recalculation-required";
    throw new Error("unexpected provenance status");
  } catch (error) {
    console.error(
      "Speicherwert source check failed",
      args.calculationId,
      error instanceof Error ? error.message : "",
    );
    return "unknown";
  }
}
