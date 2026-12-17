import { SPEICHERWERT_EVALUATION_QUERY } from "@pv-auth/session";

import { PRICE_QUERY, type PriceInput } from "./prices";

function formatCtInput(value: number): string {
  return String(value).replace(".", ",");
}

/**
 * While a calculation runs: the prices, so a reload resumes it. Drops a
 * saved-evaluation reference: the page must not reopen the old result.
 */
export function urlWithPrices(href: string, prices: PriceInput): URL {
  const url = new URL(href);
  url.searchParams.delete(SPEICHERWERT_EVALUATION_QUERY.jobId);
  url.searchParams.delete(SPEICHERWERT_EVALUATION_QUERY.pricingId);
  url.searchParams.set(PRICE_QUERY.importCtPerKwh, formatCtInput(prices.importCtPerKwh));
  url.searchParams.set(PRICE_QUERY.feedInCtPerKwh, formatCtInput(prices.feedInCtPerKwh));
  return url;
}

/**
 * After a stored pricing: the URL names exactly that evaluation and no
 * prices, so a reload only reads it (no job, block or pricing request).
 */
export function urlWithEvaluation(href: string, evaluation: { jobId: string; pricingId: string }): URL {
  const url = new URL(href);
  url.searchParams.delete(PRICE_QUERY.importCtPerKwh);
  url.searchParams.delete(PRICE_QUERY.feedInCtPerKwh);
  url.searchParams.set(SPEICHERWERT_EVALUATION_QUERY.jobId, evaluation.jobId);
  url.searchParams.set(SPEICHERWERT_EVALUATION_QUERY.pricingId, evaluation.pricingId);
  return url;
}
