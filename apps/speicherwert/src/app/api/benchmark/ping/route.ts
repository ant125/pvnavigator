import { benchmarkEnabled } from "@/benchmark/gate";
import { pingPayload } from "@/benchmark/runWorkerBlockBenchmark";

// Bench branch only: lightweight request in a separate route (may run in another function).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  if (!benchmarkEnabled()) return new Response("Not found", { status: 404 });
  return Response.json(pingPayload(), { headers: { "cache-control": "no-store" } });
}
