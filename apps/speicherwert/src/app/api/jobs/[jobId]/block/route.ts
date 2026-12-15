import { flowErrorResponse, guardCalculationRequest, jsonOk } from "@/server/api";
import { processWorkerBlockComputer } from "@/server/blockWorker/workerBlockComputer";
import { nextBlock } from "@/server/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** One five-year block: ≈ 50 s on Vercel (B7 benchmark), well inside the limit (worker timeout 270 s). */
export const maxDuration = 300;

/**
 * Computes and stores the next operating-year block of the job (one per
 * request). The simulation runs in a worker thread; this thread keeps the
 * database access and the lease, and stays free for other requests.
 */
export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }): Promise<Response> {
  const guarded = await guardCalculationRequest(request);
  if (guarded instanceof Response) return guarded;
  const { jobId } = await params;
  try {
    return jsonOk(await nextBlock(guarded.ctx, jobId, processWorkerBlockComputer()));
  } catch (caught) {
    return flowErrorResponse(caught, "block");
  }
}
