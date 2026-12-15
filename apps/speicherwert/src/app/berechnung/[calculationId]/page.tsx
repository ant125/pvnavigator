import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "@pv-core/calculations";
import {
  getHubLoginUrlForSpeicherwert,
  getSpeicherGrenzeCalculateUrl,
  getSpeicherGrenzeResultUrl,
} from "@pv-auth/session";

import { CalculationFlow } from "@/calculation/CalculationFlow";
import { FLOW_MESSAGES } from "@/calculation/messages";
import { PRICE_QUERY, validatePrices } from "@/calculation/prices";
import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isCalculationEnabled } from "@/server/config";
import { loadSourceRow } from "@/server/flow";
import { serverReadiness } from "@/server/readiness";
import { sourceSummaryOf } from "@/server/sourceSummary";

export const metadata: Metadata = {
  title: "Speicherwert berechnen | SPEICHERWERT",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function PageHeader() {
  return (
    <div className="mb-title-section-gap min-w-0">
      <h1 className="text-[1.875rem] font-bold leading-none tracking-[-0.035em] text-ink sm:text-[2.375rem] lg:text-[2.875rem]">
        Ihr Speichernutzen
      </h1>
      <p className="mt-1.5 text-[1.125rem] leading-[1.45] text-ink-secondary">Finanzielle Analyse</p>
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <div className="max-w-reading space-y-3 text-base text-ink-secondary">{children}</div>;
}

const queryValue = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/**
 * Speicherwert of one SPEICHERGRENZE calculation of the signed-in user.
 * Off (404) unless SPEICHERWERT_CALCULATION_ENABLED=1; refuses while the
 * server readiness check fails. Prices in the URL resume the calculation.
 */
export default async function BerechnungPage({
  params,
  searchParams,
}: {
  params: Promise<{ calculationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isCalculationEnabled()) notFound();
  const { calculationId } = await params;
  const query = await searchParams;

  const user = await getServerUser();
  if (!user) {
    return (
      <div className="min-w-0 px-layout-gap pb-10 pt-5">
        <PageHeader />
        <Message>
          <p>{FLOW_MESSAGES.unauthenticated}</p>
          <p>
            <a className="font-semibold text-accent-text underline" href={getHubLoginUrlForSpeicherwert()}>
              Anmelden
            </a>
          </p>
        </Message>
      </div>
    );
  }

  const readiness = await serverReadiness();
  if (!readiness.ready) {
    return (
      <div className="min-w-0 px-layout-gap pb-10 pt-5">
        <PageHeader />
        <Message>
          <p>{FLOW_MESSAGES.unavailable}</p>
        </Message>
      </div>
    );
  }

  const session = await createServerSupabaseClient();
  const row = await loadSourceRow(session, calculationId);
  if (!row) notFound();
  const snapshot = row.result_snapshot as Record<string, unknown> | null;
  const source = sourceSummaryOf({
    input: row.input,
    summaryAddress: row.summary_address,
    presentation: snapshot?.presentation,
    capacityAxis: DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  });

  const initialFields = {
    importCtPerKwh: queryValue(query[PRICE_QUERY.importCtPerKwh]),
    feedInCtPerKwh: queryValue(query[PRICE_QUERY.feedInCtPerKwh]),
  };
  const parsed = validatePrices(initialFields);

  return (
    <div className="min-w-0 px-layout-gap pb-3 pt-5">
      <PageHeader />
      <CalculationFlow
        calculationId={row.id}
        source={source}
        initialPrices={parsed.ok ? parsed.prices : null}
        initialFields={initialFields}
        speicherGrenzeUrl={getSpeicherGrenzeResultUrl(row.id) ?? getSpeicherGrenzeCalculateUrl()}
      />
    </div>
  );
}
