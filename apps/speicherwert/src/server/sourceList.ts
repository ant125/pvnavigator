import "server-only";

import { ZERO_STORAGE_BASELINE_LOAD_KEY } from "@energy-simulation/core/zeroStorageBaseline";
import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "@pv-core/calculations";
import {
  assessSourceCalculations,
  MAX_SOURCE_BATCH,
  type AssessableSource,
  type SourceAssessment,
  type SpeicherwertRpcClient,
  type TrustedWriter,
} from "@speicherwert/store";

import type { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatKwh, formatNumberDe, formatWithUnit } from "@/report/format";
import { EV_STRATEGY_LABEL, HEAT_PUMP_LABEL, pvSystemLabel } from "@/report/labels";
import type { SourceSummary } from "@/report/model";

import { SPEICHER_GRENZE_PRODUCT_KEY } from "./flow";
import { sourceSummaryOf } from "./sourceSummary";

type SessionClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

export type SourceFact = { label: string; value: string };

/** One stored SPEICHERGRENZE calculation as the start page shows it. */
export type SourceEntry = {
  id: string;
  address: string | null;
  createdAt: string;
  facts: SourceFact[];
};

export type SourceList = {
  /** Usable now, grouped by property; newest first in and between groups. */
  usable: Array<{ key: string; address: string | null; entries: SourceEntry[] }>;
  /** The check itself failed: says nothing about the calculation, can be repeated. */
  unchecked: SourceEntry[];
  /** Definitive: needs a new SPEICHERGRENZE calculation. */
  recalculation: SourceEntry[];
  /** Stored data contradict themselves. */
  invalid: SourceEntry[];
  /** More calculations exist than the newest {@link MAX_SOURCE_BATCH} checked here. */
  hasMore: boolean;
};

/**
 * Only the snapshot parts the reuse policy and the list read; a full
 * snapshot is far larger. Every value comes from the user's own row (RLS).
 */
const SOURCE_LIST_SELECT = [
  "id, created_at, address_key, summary_address, summary_pv_kwp, summary_consumption_kwh",
  "input, result_schema_version, battery_model_version",
  "snapshot_ev:result_snapshot->ev",
  "snapshot_baseline:result_snapshot->zero_storage_baseline_version",
  "snapshot_baseline_load:result_snapshot->speicherGrenz->averageLoadWithoutStorageKwhAnnual",
  "snapshot_presentation:result_snapshot->presentation",
].join(", ");

export type SourceListRow = {
  id: string;
  created_at: string;
  address_key: string | null;
  summary_address: string | null;
  summary_pv_kwp: number | null;
  summary_consumption_kwh: number | null;
  input: unknown;
  result_schema_version: unknown;
  battery_model_version: unknown;
  snapshot_ev: unknown;
  snapshot_baseline: unknown;
  /** Load of the 0 kWh case; required with baseline v3, otherwise null. */
  snapshot_baseline_load: unknown;
  snapshot_presentation: unknown;
};

function assessableOf(row: SourceListRow): AssessableSource {
  return {
    id: row.id,
    input: row.input,
    result_schema_version: row.result_schema_version,
    battery_model_version: row.battery_model_version,
    result_snapshot: {
      ev: row.snapshot_ev,
      // An absent marker arrives as null; the policy distinguishes "absent" from any value.
      ...(row.snapshot_baseline === null ? {} : { zero_storage_baseline_version: row.snapshot_baseline }),
      speicherGrenz: { [ZERO_STORAGE_BASELINE_LOAD_KEY]: row.snapshot_baseline_load },
    },
  };
}

/** What tells two calculations of one property apart. */
export function factsOf(source: SourceSummary): SourceFact[] {
  const facts: SourceFact[] = [
    { label: "PV-Anlage", value: pvSystemLabel(source) },
    { label: "Haushalt", value: `${formatKwh(source.annualConsumptionKwh)} pro Jahr` },
  ];
  if (source.heatPump) {
    facts.push({
      label: "Wärmepumpe",
      value: `${HEAT_PUMP_LABEL[source.heatPump.technology]}, ${formatKwh(source.heatPump.annualConsumptionKwh)}`,
    });
  }
  if (source.ev) {
    facts.push({
      label: "Elektroauto",
      value: `${formatNumberDe(source.ev.annualKm)} km, ${EV_STRATEGY_LABEL[source.ev.strategy]}`,
    });
  }
  if (source.backupReserveKwh > 0) {
    facts.push({ label: "Notstromreserve", value: formatKwh(source.backupReserveKwh, 1) });
  }
  if (source.planningCapacityKwh !== null) {
    facts.push({ label: "Planungsgröße", value: formatKwh(source.planningCapacityKwh) });
  }
  return facts;
}

/** Stored summary columns only; older inputs may lack the detailed fields. */
function summaryFactsOf(row: SourceListRow): SourceFact[] {
  const facts: SourceFact[] = [];
  if (row.summary_pv_kwp !== null) facts.push({ label: "PV-Anlage", value: formatWithUnit(row.summary_pv_kwp, "kWp", 1) });
  if (row.summary_consumption_kwh !== null) {
    facts.push({ label: "Haushalt", value: `${formatKwh(row.summary_consumption_kwh)} pro Jahr` });
  }
  return facts;
}

const normalized = (address: string) => address.trim().toLocaleLowerCase("de-DE").replace(/\s+/g, " ");

/** Same property: stored address key, else the address text. Rows without either are never merged. */
function groupKeyOf(row: SourceListRow): string {
  if (row.address_key?.trim()) return `key:${row.address_key.trim()}`;
  if (row.summary_address?.trim()) return `label:${normalized(row.summary_address)}`;
  return `id:${row.id}`;
}

/** Sorts assessed rows (newest first) into the sections of the start page. */
export function buildSourceList(
  rows: readonly SourceListRow[],
  assessments: ReadonlyMap<string, SourceAssessment>,
  hasMore: boolean,
): SourceList {
  const list: SourceList = { usable: [], unchecked: [], recalculation: [], invalid: [], hasMore };
  const groups = new Map<string, SourceList["usable"][number]>();
  for (const row of rows) {
    const address = row.summary_address?.trim() || null;
    const entry = (facts: SourceFact[]): SourceEntry => ({ id: row.id, address, createdAt: row.created_at, facts });
    const status = assessments.get(row.id)?.status ?? "check-failed";
    if (status === "check-failed") list.unchecked.push(entry(summaryFactsOf(row)));
    else if (status === "recalculation-required") list.recalculation.push(entry(summaryFactsOf(row)));
    else if (status === "invalid") list.invalid.push(entry(summaryFactsOf(row)));
    else {
      let facts: SourceFact[];
      try {
        facts = factsOf(
          sourceSummaryOf({
            input: row.input,
            summaryAddress: row.summary_address,
            presentation: row.snapshot_presentation,
            capacityAxis: DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
          }),
        );
      } catch (caught) {
        console.error("[speicherwert] source unreadable", row.id, caught instanceof Error ? caught.message : "");
        list.invalid.push(entry(summaryFactsOf(row)));
        continue;
      }
      const key = groupKeyOf(row);
      let group = groups.get(key);
      if (!group) {
        group = { key, address, entries: [] };
        groups.set(key, group);
        list.usable.push(group);
      }
      group.entries.push(entry(facts));
    }
  }
  return list;
}

/** Assesses with one database request and logs what was not a clear answer. */
export async function assessSources(
  writer: TrustedWriter,
  sources: readonly AssessableSource[],
): Promise<Map<string, SourceAssessment>> {
  const assessments = await assessSourceCalculations(writer, sources);
  const failed = new Set<string>();
  for (const [id, assessment] of assessments) {
    if (assessment.status === "invalid") console.error("[speicherwert] source invalid", id, assessment.message);
    if (assessment.status === "check-failed") failed.add(assessment.code);
  }
  if (failed.size > 0) console.error(`[speicherwert] source check failed: ${[...failed].join(", ")}`);
  return assessments;
}

/**
 * The user's newest SPEICHERGRENZE calculations with their compatibility:
 * two database requests, independent of the number of calculations. Returns
 * null when the calculations themselves could not be read.
 */
export async function loadSourceList(
  session: Pick<SessionClient, "from">,
  service: SpeicherwertRpcClient,
  /** Verified by Supabase Auth (getServerUser). */
  userId: string,
): Promise<SourceList | null> {
  const { data, error } = await session
    .from("calculations")
    .select(SOURCE_LIST_SELECT)
    .eq("user_id", userId)
    .eq("product_key", SPEICHER_GRENZE_PRODUCT_KEY)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(MAX_SOURCE_BATCH + 1);
  if (error) {
    console.error(`[speicherwert] calculations read failed: ${error.message}`);
    return null;
  }
  const found = (data ?? []) as unknown as SourceListRow[];
  const rows = found.slice(0, MAX_SOURCE_BATCH);
  const assessments = await assessSources({ client: service, userId }, rows.map(assessableOf));
  return buildSourceList(rows, assessments, found.length > rows.length);
}
