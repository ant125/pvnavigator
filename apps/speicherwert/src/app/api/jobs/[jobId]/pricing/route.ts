import { validatePrices } from "@/calculation/prices";
import { flowErrorResponse, guardCalculationRequest, jsonError, jsonOk, readJson } from "@/server/api";
import { priceJob } from "@/server/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Prices the stored ledger of a completed job with the entered tariffs (no physics). */
export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }): Promise<Response> {
  const guarded = await guardCalculationRequest(request);
  if (guarded instanceof Response) return guarded;
  const { jobId } = await params;
  const body = await readJson(request);
  const parsed = validatePrices({
    importCtPerKwh: body?.importCtPerKwh,
    feedInCtPerKwh: body?.feedInCtPerKwh,
  });
  if (!parsed.ok) return jsonError(400, Object.values(parsed.errors).join(" "));
  try {
    return jsonOk(await priceJob(guarded.ctx, guarded.session, jobId, parsed.prices));
  } catch (caught) {
    return flowErrorResponse(caught, "pricing");
  }
}
