import "server-only";

import { FLOW_MESSAGES } from "@/calculation/messages";

import { isCalculationEnabled } from "./config";
import { FlowError, requestContext } from "./flow";
import { serverReadiness } from "./readiness";

type Context = Awaited<ReturnType<typeof requestContext>>;

export function jsonError(httpStatus: number, message: string): Response {
  return Response.json({ status: "error", message }, { status: httpStatus, headers: { "cache-control": "no-store" } });
}

export function jsonOk(body: unknown): Response {
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}

/**
 * Same-origin JSON POST only: a cross-site form cannot send
 * application/json without a CORS preflight, and a browser Origin header
 * must name this host.
 */
function isSameOriginJson(request: Request): boolean {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Gate of every calculation route, in this order: feature flag (404 when
 * off), same-origin JSON, server readiness (503, logged), verified session
 * (401). Returns the request context or the response to send.
 */
export async function guardCalculationRequest(request: Request): Promise<Context | Response> {
  if (!isCalculationEnabled()) return jsonError(404, FLOW_MESSAGES.disabled);
  if (!isSameOriginJson(request)) return jsonError(400, FLOW_MESSAGES.invalidRequest);
  const readiness = await serverReadiness();
  if (!readiness.ready || !readiness.simulationBuildId) return jsonError(503, FLOW_MESSAGES.unavailable);
  try {
    return await requestContext(readiness.simulationBuildId, {
      evFirstBaselineReady: !readiness.limitations.includes("ev-first-baseline-migration-missing"),
    });
  } catch (caught) {
    return flowErrorResponse(caught, "context");
  }
}

/** Maps a failure to a response; unexpected errors are logged by code only (no payloads, no secrets). */
export function flowErrorResponse(caught: unknown, step: string): Response {
  if (caught instanceof FlowError) {
    if (caught.httpStatus >= 500) console.error(`[speicherwert] ${step} refused: ${caught.code}`);
    return jsonError(caught.httpStatus, caught.publicMessage);
  }
  const code =
    caught && typeof caught === "object" && "code" in caught && typeof caught.code === "string"
      ? caught.code
      : caught instanceof Error
        ? caught.name
        : "unknown";
  console.error(`[speicherwert] ${step} failed: ${code}`, caught instanceof Error ? caught.message : "");
  return jsonError(500, FLOW_MESSAGES.failed);
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
