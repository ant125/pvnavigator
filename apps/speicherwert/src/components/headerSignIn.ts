import {
  canonicalSpeicherwertEvaluationRef,
  getHubLoginUrlForSpeicherwert,
  getHubLoginUrlForSpeicherwertEvaluation,
  getHubLoginUrlForSpeicherwertWorkspace,
  SPEICHERWERT_EVALUATION_QUERY,
} from "@pv-auth/session";

const WORKSPACE_PATH = /^\/berechnung\/?$/;
const CALCULATION_PATH = /^\/berechnung\/([^/]+)\/?$/;

type SearchParamsLike = { get(name: string): string | null };

/**
 * Hub sign-in target of the header link. A saved evaluation
 * (`/berechnung/<calc>?auftrag=<job>&bewertung=<pricing>`, three UUIDs)
 * returns to exactly that evaluation. The calculation workspace `/berechnung`
 * returns to the workspace (`next=speicherwert-berechnung`). Every other page,
 * and any malformed evaluation URL, returns to the landing page
 * (`next=speicherwert`).
 */
export function headerSignInUrl(pathname: string | null, search: SearchParamsLike | null): string {
  const match = pathname ? CALCULATION_PATH.exec(pathname) : null;
  const jobId = search?.get(SPEICHERWERT_EVALUATION_QUERY.jobId);
  const pricingId = search?.get(SPEICHERWERT_EVALUATION_QUERY.pricingId);
  if (match && jobId && pricingId) {
    const ref = canonicalSpeicherwertEvaluationRef({ calculationId: match[1], jobId, pricingId });
    if (ref) return getHubLoginUrlForSpeicherwertEvaluation(ref);
  }
  if (pathname && WORKSPACE_PATH.test(pathname)) return getHubLoginUrlForSpeicherwertWorkspace();
  return getHubLoginUrlForSpeicherwert();
}
