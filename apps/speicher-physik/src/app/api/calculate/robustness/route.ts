import { getServerUser } from "@/lib/auth";
import {
  runStoredRobustnessBatch,
  type RobustnessBatchKind,
} from "@/lib/robustnessBatch";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
  const offset = record.offset;
  if (typeof calculationId !== "string" || !isKind(record.kind) || typeof offset !== "number") {
    return Response.json({ message: "Ungültige Anfrage." }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const loaded = await supabase
    .from("calculations")
    .select("id, input, result_snapshot")
    .eq("id", calculationId)
    .maybeSingle();
  if (loaded.error || !loaded.data) {
    return Response.json(
      { message: "Die Berechnung wurde nicht gefunden." },
      { status: 404 },
    );
  }

  try {
    const updated = await runStoredRobustnessBatch({
      input: loaded.data.input,
      snapshot: loaded.data.result_snapshot,
      kind: record.kind,
      offset,
    });
    const saved = await supabase
      .from("calculations")
      .update({ result_snapshot: updated.snapshot })
      .eq("id", calculationId);
    if (saved.error) {
      console.error("Failed to store a robustness batch");
      return Response.json(
        { message: "Die Robustheitsanalyse konnte nicht gespeichert werden." },
        { status: 503 },
      );
    }
    return Response.json(updated.result);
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
