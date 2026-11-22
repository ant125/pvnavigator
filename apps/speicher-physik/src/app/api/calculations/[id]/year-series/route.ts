import { isPvNavigatorUuid } from "@pv-auth/session";

import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadRecordedYearSeries } from "@/lib/yearSeriesStore";
import {
  buildYearSeriesDay,
  buildYearSeriesSummary,
} from "@/lib/yearSeriesView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UNAUTHENTICATED_MESSAGE =
  "Bitte melden Sie sich an, um die Jahresreihe zu öffnen.";

/**
 * On-demand read of one owned year series.
 * The result-page HTML and the PDF do not embed this payload.
 * The Jahresenergieanalyse fetches `summary` after the report is shown.
 * `summary` returns the year and twelve months. `day` returns 96 steps.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getServerUser();
  if (!user) {
    return Response.json({ message: UNAUTHENTICATED_MESSAGE }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isPvNavigatorUuid(id)) {
    return Response.json(
      { status: "unavailable", reason: "missing" },
      { status: 404 },
    );
  }

  const view = new URL(request.url).searchParams.get("view") ?? "summary";
  if (view !== "summary" && view !== "day") {
    return Response.json({ message: "Ungültige Ansicht." }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const loaded = await loadRecordedYearSeries(supabase, id);
  if (loaded.status === "unavailable") {
    return Response.json(
      { status: "unavailable", reason: loaded.reason },
      { status: loaded.reason === "missing" ? 404 : 422 },
    );
  }

  if (view === "summary") {
    return Response.json({
      status: "ready",
      sha256: loaded.sha256,
      gzipBytes: loaded.gzipBytes,
      ...buildYearSeriesSummary(loaded.document),
    });
  }

  const params = new URL(request.url).searchParams;
  const month = Number(params.get("month"));
  const day = Number(params.get("day"));
  try {
    return Response.json({
      status: "ready",
      sha256: loaded.sha256,
      ...buildYearSeriesDay(loaded.document, month, day),
    });
  } catch {
    return Response.json({ message: "Ungültiger Tag." }, { status: 400 });
  }
}
