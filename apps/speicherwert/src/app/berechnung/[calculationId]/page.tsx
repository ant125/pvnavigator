import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "@pv-core/calculations";
import {
  getHubLoginUrlForSpeicherwertCalculation,
  getSpeicherGrenzeCalculateUrl,
  getSpeicherGrenzeResultUrl,
} from "@pv-auth/session";

import { RECALCULATION_REQUIRED_MESSAGE } from "@speicherwert/store";

import { CalculationFlow } from "@/calculation/CalculationFlow";
import { FLOW_MESSAGES } from "@/calculation/messages";
import { PRICE_QUERY, validatePrices } from "@/calculation/prices";
import { RetryButton } from "@/components/RetryButton";
import { SECONDARY_BUTTON } from "@/components/ui";
import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ReportTitle } from "@/report/ReportTitle";
import { isCalculationEnabled } from "@/server/config";
import { loadSourceRow, type SourceRow } from "@/server/flow";
import { serverReadiness } from "@/server/readiness";
import { createServiceRoleClient } from "@/server/serviceClient";
import { assessSources } from "@/server/sourceList";
import { sourceSummaryOf } from "@/server/sourceSummary";

export const metadata: Metadata = {
  title: "Speicherwert berechnen | SPEICHERWERT",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function PageHeader() {
  return (
    <div className="mb-title-section-gap sm:mb-6">
      <ReportTitle />
    </div>
  );
}

/** Page without price form: one message and what to do next. */
function MessagePage({
  title,
  message,
  children,
}: {
  title?: string;
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 px-layout-gap pb-10 pt-5 sm:pt-7">
      <PageHeader />
      <div className="max-w-reading space-y-4 text-base text-ink-secondary" role="status">
        {title ? <h2 className="text-[1.5rem] font-bold leading-[1.15] text-ink">{title}</h2> : null}
        <p>{message}</p>
        {children}
      </div>
    </div>
  );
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
  const signInUrl = getHubLoginUrlForSpeicherwertCalculation(calculationId);
  if (!user) {
    return (
      <MessagePage message={FLOW_MESSAGES.unauthenticated}>
        <p>
          <a className="font-semibold text-accent-text underline" href={signInUrl}>
            Anmelden
          </a>
        </p>
      </MessagePage>
    );
  }

  const readiness = await serverReadiness();
  const service = createServiceRoleClient();
  if (!readiness.ready || !service) {
    return (
      <MessagePage message={FLOW_MESSAGES.unavailable}>
        <RetryButton label="Erneut versuchen" />
      </MessagePage>
    );
  }

  let row: SourceRow | null;
  try {
    row = await loadSourceRow(await createServerSupabaseClient(), calculationId);
  } catch (caught) {
    console.error("[speicherwert] source read failed", caught instanceof Error ? caught.message : "");
    return (
      <MessagePage title="Prüfung gerade nicht möglich" message={FLOW_MESSAGES.sourceCheckFailed}>
        <RetryButton />
      </MessagePage>
    );
  }
  if (!row) notFound();
  const speicherGrenzeUrl = getSpeicherGrenzeResultUrl(row.id) ?? getSpeicherGrenzeCalculateUrl();

  // Before tariff entry, so nobody enters prices for a calculation that cannot
  // be used. Job creation checks again and stays authoritative.
  const assessment = (await assessSources({ client: service, userId: user.id }, [row])).get(row.id);
  if (assessment?.status === "recalculation-required" || assessment?.status === "invalid") {
    return (
      <MessagePage
        title={assessment.status === "invalid" ? "Nicht verwendbar" : "Neuberechnung nötig"}
        message={
          assessment.status === "invalid" ? FLOW_MESSAGES.sourceInvalid : RECALCULATION_REQUIRED_MESSAGE
        }
      >
        <p>
          <a className={SECONDARY_BUTTON} href={speicherGrenzeUrl}>
            In SPEICHERGRENZE öffnen
          </a>
        </p>
      </MessagePage>
    );
  }
  if (assessment?.status !== "usable") {
    return (
      <MessagePage title="Prüfung gerade nicht möglich" message={FLOW_MESSAGES.sourceCheckFailed}>
        <RetryButton />
      </MessagePage>
    );
  }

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
    <div className="min-w-0 px-layout-gap pb-3 pt-5 sm:pt-7">
      <PageHeader />
      <CalculationFlow
        calculationId={row.id}
        source={source}
        initialPrices={parsed.ok ? parsed.prices : null}
        initialFields={initialFields}
        speicherGrenzeUrl={speicherGrenzeUrl}
        signInUrl={signInUrl}
      />
    </div>
  );
}
