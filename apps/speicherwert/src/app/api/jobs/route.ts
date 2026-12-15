import { FLOW_MESSAGES } from "@/calculation/messages";
import { flowErrorResponse, guardCalculationRequest, jsonError, jsonOk, readJson } from "@/server/api";
import { startJob } from "@/server/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts (or resumes / reuses) the Speicherwert job of a SPEICHERGRENZE calculation. */
export async function POST(request: Request): Promise<Response> {
  const guarded = await guardCalculationRequest(request);
  if (guarded instanceof Response) return guarded;
  const body = await readJson(request);
  const calculationId = body?.calculationId;
  if (typeof calculationId !== "string") return jsonError(400, FLOW_MESSAGES.invalidRequest);
  try {
    return jsonOk(await startJob(guarded.ctx, guarded.session, calculationId));
  } catch (caught) {
    return flowErrorResponse(caught, "start");
  }
}
