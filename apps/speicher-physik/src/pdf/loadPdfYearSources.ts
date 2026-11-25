import type { AccessRpcClient } from "@/lib/calculationAccess";
import { loadRecordedSolarDays } from "@/lib/solarDaysStore";
import { loadRecordedYearSeries } from "@/lib/yearSeriesStore";

import type { PdfYearPageSources } from "./yearAnalysisModel";

/**
 * Reads the stored year series and, when present, the stored solar days.
 * A missing artifact returns null. This function does not simulate and
 * does not write.
 */
export async function loadPdfYearSources(
  supabase: AccessRpcClient,
  calculationId: string,
): Promise<PdfYearPageSources | null> {
  const year = await loadRecordedYearSeries(supabase, calculationId);
  if (year.status !== "ready") return null;
  const solar = await loadRecordedSolarDays(supabase, calculationId);
  return {
    document: year.document,
    solar: solar.status === "ready" ? solar.document : null,
  };
}
