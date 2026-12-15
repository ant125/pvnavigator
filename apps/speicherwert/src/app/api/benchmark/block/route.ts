import { benchmarkEnabled } from "@/benchmark/gate";
import { BENCHMARK_WINDOWS, pingPayload, runWorkerBlockBenchmark } from "@/benchmark/runWorkerBlockBenchmark";

// Bench branch only: Preview-only worker-thread block benchmark (no database).
// Same runtime settings as the real block route /api/jobs/[jobId]/block.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const notFound = () => new Response("Not found", { status: 404 });
const noStore = { "cache-control": "no-store" };

/**
 * GET ?window=1-5|6-10|11-15[&mode=worker|inline][&payloads=1] runs one block.
 * GET ?ping=1 answers immediately (lightweight request during an active block).
 */
export async function GET(request: Request): Promise<Response> {
  if (!benchmarkEnabled()) return notFound();
  const url = new URL(request.url);
  if (url.searchParams.get("ping") === "1") return Response.json(pingPayload(), { headers: noStore });
  const window = url.searchParams.get("window") ?? "";
  if (!(window in BENCHMARK_WINDOWS)) {
    return Response.json({ error: `window must be one of ${Object.keys(BENCHMARK_WINDOWS).join(", ")}` }, { status: 400 });
  }
  const mode = url.searchParams.get("mode") ?? "worker";
  if (mode !== "worker" && mode !== "inline") return Response.json({ error: "mode must be worker or inline" }, { status: 400 });
  const started = performance.now();
  try {
    const result = await runWorkerBlockBenchmark(window, {
      mode,
      includePayloads: url.searchParams.get("payloads") === "1",
    });
    return Response.json({ ...result, handlerMs: Math.round(performance.now() - started) }, { headers: noStore });
  } catch (error) {
    return Response.json(
      { error: (error as Error).message, code: (error as { code?: string }).code ?? null, handlerMs: Math.round(performance.now() - started) },
      { status: 500, headers: noStore },
    );
  }
}
