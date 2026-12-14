/**
 * Server-written provenance of a SPEICHERGRENZE calculation (B11,
 * docs/internal/speicherwert-model.md §8c; migration
 * 20261214120000_calculation_provenance.sql).
 *
 * After the calculation row and its PV profile are stored, the server asks
 * the database to issue a record that binds the calculation and its owner to
 * exactly what the server wrote. The database computes all digests itself
 * and refuses if the stored row or PV already differs (an edit racing the
 * server). Only a service-role client can call it; the owner id is the one
 * the server verified from the session.
 *
 * A failed or impossible record does not withhold the report; Speicherwert
 * then answers "recalculation required" for that calculation.
 */
import type { AccessRpcClient } from "./calculationAccess";

export const CALCULATION_PROVENANCE_FORMAT = "speicher-grenze-provenance/v1";

/** Service-role client plus the session-verified owner. Server only. */
export type TrustedCalculationWriter = {
  client: AccessRpcClient;
  userId: string;
};

export type ProvenanceExpectation = {
  input: unknown;
  result_snapshot: unknown;
  input_schema_version: unknown;
  result_schema_version: unknown;
  battery_model_version: unknown;
  pv_weather_format: string | null;
  pv_weather_sha256: string | null;
};

export type StoredPvForProvenance = { formatVersion: string; sha256: string } | null;

/** The bound fields of the row the server passed to `record_completed_calculation`. */
export function provenanceExpectation(
  row: Record<string, unknown>,
  pv: StoredPvForProvenance,
): ProvenanceExpectation {
  return {
    input: row.input,
    result_snapshot: row.result_snapshot,
    input_schema_version: row.input_schema_version ?? null,
    result_schema_version: row.result_schema_version ?? null,
    battery_model_version: row.battery_model_version ?? null,
    pv_weather_format: pv ? pv.formatVersion : null,
    pv_weather_sha256: pv ? pv.sha256 : null,
  };
}

export type ProvenanceOutcome =
  | { status: "recorded" }
  | { status: "unavailable" }
  | { status: "failed"; code: string };

/** Creates the trusted writer, or null when the service-role key is not configured. */
export async function createTrustedCalculationWriter(
  userId: string,
): Promise<TrustedCalculationWriter | null> {
  const { createServiceRoleClient } = await import("@/lib/supabase/serviceRole");
  const client = createServiceRoleClient();
  if (!client || !userId) return null;
  return { client, userId };
}

/**
 * Issues the record for a calculation the server just stored. Never throws;
 * every non-recorded outcome is logged with the calculation id.
 */
export async function recordCalculationProvenance(args: {
  userId: string;
  calculationId: string;
  row: Record<string, unknown>;
  pv: StoredPvForProvenance;
  writer?: TrustedCalculationWriter | null;
}): Promise<ProvenanceOutcome> {
  try {
    const writer = args.writer === undefined
      ? await createTrustedCalculationWriter(args.userId)
      : args.writer;
    if (!writer) {
      console.error(
        "Calculation provenance not recorded: service-role key not configured",
        args.calculationId,
      );
      return { status: "unavailable" };
    }
    const { error } = await writer.client.rpc("record_calculation_provenance", {
      p_user_id: writer.userId,
      p_calculation_id: args.calculationId,
      p_expected: provenanceExpectation(args.row, args.pv),
    });
    if (error) {
      const code = /PVN_[A-Z_]+/.exec(error.message)?.[0] ?? "PVN_PROVENANCE_RPC";
      console.error("Calculation provenance not recorded", args.calculationId, code);
      return { status: "failed", code };
    }
    return { status: "recorded" };
  } catch (error) {
    console.error("Calculation provenance not recorded", args.calculationId, error);
    return { status: "failed", code: "PVN_PROVENANCE_RPC" };
  }
}
