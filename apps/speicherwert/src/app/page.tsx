import Link from "next/link";
import { getHubLoginUrlForSpeicherwert, getSpeicherGrenzeCalculateUrl } from "@pv-auth/session";

import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { FLOW_MESSAGES } from "@/calculation/messages";
import { isCalculationEnabled } from "@/server/config";
import { serverReadiness } from "@/server/readiness";
import { SPEICHER_GRENZE_PRODUCT_KEY } from "@/server/flow";

export const dynamic = "force-dynamic";

type SourceListRow = {
  id: string;
  created_at: string;
  summary_address: string | null;
  summary_pv_kwp: number | null;
  summary_consumption_kwh: number | null;
};

const number = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const date = (iso: string) =>
  new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });

function Title() {
  return (
    <h1 className="text-[1.875rem] font-bold leading-none tracking-[-0.035em] text-ink sm:text-[2.375rem]">
      Finanzieller Speichernutzen
    </h1>
  );
}

export default async function Home() {
  // Logged on every fresh evaluation, also while the flow is off: rollout step 4
  // (docs/deploy.md) reads the deployment's readiness from this log line.
  const readiness = await serverReadiness();
  if (!isCalculationEnabled()) {
    return (
      <div className="min-w-0 px-layout-gap pb-10 pt-5">
        <Title />
        <p className="mt-4 max-w-reading text-base text-ink-secondary">
          Diese Anwendung befindet sich im Aufbau. Eine Berechnung ist hier noch nicht möglich.
        </p>
      </div>
    );
  }

  const user = await getServerUser();
  if (!user) {
    return (
      <div className="min-w-0 px-layout-gap pb-10 pt-5">
        <Title />
        <p className="mt-4 max-w-reading text-base text-ink-secondary">
          Bitte melden Sie sich an, um den Speicherwert einer SPEICHERGRENZE-Berechnung zu berechnen.
        </p>
        <p className="mt-3">
          <a className="font-semibold text-accent-text underline" href={getHubLoginUrlForSpeicherwert()}>
            Anmelden
          </a>
        </p>
      </div>
    );
  }

  if (!readiness.ready) {
    return (
      <div className="min-w-0 px-layout-gap pb-10 pt-5">
        <Title />
        <p className="mt-4 max-w-reading text-base text-ink-secondary">{FLOW_MESSAGES.unavailable}</p>
      </div>
    );
  }

  const session = await createServerSupabaseClient();
  const { data, error } = await session
    .from("calculations")
    .select("id, created_at, summary_address, summary_pv_kwp, summary_consumption_kwh")
    .eq("product_key", SPEICHER_GRENZE_PRODUCT_KEY)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("Die gespeicherten Berechnungen konnten nicht geladen werden.");
  const rows = (data ?? []) as SourceListRow[];

  return (
    <div className="min-w-0 px-layout-gap pb-10 pt-5">
      <Title />
      <p className="mt-4 max-w-reading text-base text-ink-secondary">
        Wählen Sie eine gespeicherte SPEICHERGRENZE-Berechnung. Der Speicherwert wird auf ihrer
        Grundlage berechnet.
      </p>
      {rows.length === 0 ? (
        <p className="mt-6 text-base text-ink-secondary">
          Noch keine SPEICHERGRENZE-Berechnung vorhanden.{" "}
          <a className="font-semibold text-accent-text underline" href={getSpeicherGrenzeCalculateUrl()}>
            Jetzt berechnen
          </a>
        </p>
      ) : (
        <ul className="mt-6 max-w-reading divide-y divide-line-soft border-y border-line-soft">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/berechnung/${row.id}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3 text-ink hover:bg-surface-muted/40"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{row.summary_address ?? "Ohne Adresse"}</span>
                  <span className="block text-sm text-ink-secondary">
                    {row.summary_pv_kwp !== null ? `${number.format(row.summary_pv_kwp)} kWp` : ""}
                    {row.summary_consumption_kwh !== null
                      ? ` · ${number.format(row.summary_consumption_kwh)} kWh/a Haushalt`
                      : ""}
                  </span>
                </span>
                <span className="font-mono text-xs text-ink-muted">{date(row.created_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
