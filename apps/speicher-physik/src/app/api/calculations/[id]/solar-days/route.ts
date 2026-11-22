import { isPvNavigatorUuid } from "@pv-auth/session";

import { getServerUser } from "@/lib/auth";
import { loadRecordedSolarDays } from "@/lib/solarDaysStore";
import { buildSolarDayView } from "@/lib/solarDaysView";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UNAUTHENTICATED_MESSAGE =
  "Bitte melden Sie sich an, um die Solarbedingungen zu öffnen.";

/**
 * One owned civil day. The full hourly year stays on the server.
 * `hours=1` adds the 24 Europe/Berlin hours of that day.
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

  const params = new URL(request.url).searchParams;
  const month = Number(params.get("month"));
  const day = Number(params.get("day"));
  const hours = params.get("hours");
  if (hours !== null && hours !== "1") {
    return Response.json({ message: "Ungültige Ansicht." }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const loaded = await loadRecordedSolarDays(supabase, id);
  if (loaded.status === "unavailable") {
    return Response.json(
      { status: "unavailable", reason: loaded.reason },
      { status: loaded.reason === "missing" ? 404 : 422 },
    );
  }

  try {
    return Response.json({
      status: "ready",
      sha256: loaded.sha256,
      ...buildSolarDayView(loaded.document, month, day, {
        includeHours: hours === "1",
      }),
    });
  } catch {
    return Response.json({ message: "Ungültiger Tag." }, { status: 400 });
  }
}
