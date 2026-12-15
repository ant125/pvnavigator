import { benchmarkEnabled } from "@/benchmark/gate";
import { BENCHMARK_WINDOWS, runChunkBenchmark } from "@/benchmark/runChunkBenchmark";

// Bench branch only: Preview-only five-year-block benchmark (no database).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: Request): Promise<Response> {
  if (!benchmarkEnabled()) return notFound();
  const url = new URL(request.url);
  const window = url.searchParams.get("window") ?? "";
  if (!(window in BENCHMARK_WINDOWS)) {
    return Response.json({ error: `window must be one of ${Object.keys(BENCHMARK_WINDOWS).join(", ")}` }, { status: 400 });
  }
  const started = performance.now();
  try {
    const result = await runChunkBenchmark(window, { includePayloads: url.searchParams.get("payloads") === "1" });
    return Response.json(
      { ...result, handlerMs: Math.round(performance.now() - started) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      { error: (error as Error).message, code: (error as { code?: string }).code ?? null, handlerMs: Math.round(performance.now() - started) },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
