import { getServerUser } from "@/lib/auth";
import { createTrustedCalculationWriter } from "@/lib/calculationProvenance";
import {
  runPersistedRobustnessBatch,
  type RobustnessBatchKind,
} from "@/lib/robustnessBatch";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadRecordedPvWeather } from "@/lib/pvWeatherStore";
import {
  PV_WEATHER_CORRUPT_MESSAGE,
  PV_WEATHER_MISSING_MESSAGE,
} from "@/lib/pvWeatherFormat";
import { readRobustnessContinuation } from "@/lib/wpuqRobustnessStats";
import { readRobustnessCalculationStatus } from "@/lib/robustnessStatus";
import { robustnessContinuationModelGuard } from "@/lib/robustnessModelGuard";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UNAUTHENTICATED_MESSAGE =
  "Bitte melden Sie sich an, um die Berechnung fortzusetzen.";

function isKind(value: unknown): value is RobustnessBatchKind {
  return value === "household" || value === "wasserwasser";
}

export async function POST(request: Request): Promise<Response> {
  const user = await getServerUser();
  if (!user) {
    return Response.json({ message: UNAUTHENTICATED_MESSAGE }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Ungültige Anfrage." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ message: "Ungültige Anfrage." }, { status: 400 });
  }
  const record = body as Record<string, unknown>;
  const calculationId = record.calculationId;
  if (typeof calculationId !== "string") {
    return Response.json({ message: "Ungültige Anfrage." }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const loaded = await supabase
    .from("calculations")
    .select("id, input, result_snapshot, battery_model_version")
    .eq("id", calculationId)
    .maybeSingle();
  if (loaded.error || !loaded.data) {
    return Response.json(
      { message: "Die Berechnung wurde nicht gefunden." },
      { status: 404 },
    );
  }

  if (record.mode === "status") {
    return Response.json(readRobustnessCalculationStatus(loaded.data.result_snapshot));
  }

  const offset = record.offset;
  if (!isKind(record.kind) || typeof offset !== "number") {
    return Response.json({ message: "Ungültige Anfrage." }, { status: 400 });
  }

  // Never finish a saved report's analysis with a different battery model.
  const modelGuard = robustnessContinuationModelGuard(loaded.data);
  if (modelGuard.status === "refused") {
    return Response.json({ message: modelGuard.message }, { status: 409 });
  }

  try {
    const snapshot = loaded.data.result_snapshot;
    const continuation =
      snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
        ? readRobustnessContinuation(
            (snapshot as Record<string, unknown>).robustnessContinuation,
          )
        : null;
    let pvByYear: Record<number, number[]> = {};
    if (continuation) {
      const weather = await loadRecordedPvWeather(supabase, calculationId);
      if (weather.status === "unauthenticated") {
        return Response.json({ message: UNAUTHENTICATED_MESSAGE }, { status: 401 });
      }
      if (weather.status === "missing") {
        return Response.json({ message: PV_WEATHER_MISSING_MESSAGE }, { status: 409 });
      }
      if (weather.status !== "ready") {
        return Response.json({ message: PV_WEATHER_CORRUPT_MESSAGE }, { status: 409 });
      }
      if (
        continuation.pvWeatherSha256 &&
        continuation.pvWeatherSha256 !== weather.sha256
      ) {
        return Response.json({ message: PV_WEATHER_CORRUPT_MESSAGE }, { status: 409 });
      }
      pvByYear = weather.document.seriesByYear;
    }
    // Trusted writes keep the Speicherwert provenance record valid. Without
    // the service-role key the owner-scoped writes still save the analysis,
    // but the record no longer matches (Speicherwert: recalculation required).
    const trusted = await createTrustedCalculationWriter(user.id);
    if (!trusted) {
      console.error(
        "Robustness continuation without trusted writer: provenance not renewed",
        calculationId,
      );
    }
    const result = await runPersistedRobustnessBatch({
      trusted,
      supabase,
      calculationId,
      input: loaded.data.input,
      snapshot,
      kind: record.kind,
      offset,
      pvByYear,
    });
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Die Robustheitsanalyse ist fehlgeschlagen.",
      },
      { status: 400 },
    );
  }
}
