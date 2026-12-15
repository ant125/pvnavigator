import { flowErrorResponse, guardCalculationRequest, jsonOk } from "@/server/api";
import { jobProgress } from "@/server/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stored progress of a job (owner read, no lease, no simulation). The browser
 * reads it after a `busy` wait, so the page shows the years another request
 * stored meanwhile instead of the progress of the last busy answer.
 */
export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }): Promise<Response> {
  const guarded = await guardCalculationRequest(request);
  if (guarded instanceof Response) return guarded;
  const { jobId } = await params;
  try {
    return jsonOk(await jobProgress(guarded.ctx, jobId));
  } catch (caught) {
    return flowErrorResponse(caught, "progress");
  }
}
