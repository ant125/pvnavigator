/**
 * Browser side of the Speicherwert calculation flow: start (or resume /
 * reuse) the job, request the operating-year blocks one after another, then
 * price the stored ledger. All computing happens on the server; this module
 * only sequences requests, waits on `busy`, and retries transient failures.
 * React-free so it can be tested with a fetch stub.
 */
import type { SpeicherwertReport } from "@/report/model";

import { FLOW_MESSAGES } from "./messages";
import type { PriceInput } from "./prices";

export type JobProgress = {
  jobId: string;
  complete: boolean;
  storedOperatingYears: number[];
  operatingYearCount: number;
  chunkOperatingYears: number;
  activeWindow: number[] | null;
};

export type StartResponse =
  | { status: "started"; reusedCompleted: boolean; progress: JobProgress }
  | { status: "recalculation-required"; reason: string; message: string };

export type BlockResponse =
  | { status: "running"; progress: JobProgress }
  | { status: "complete"; progress: JobProgress }
  | { status: "busy"; reason: string; retryAfterSeconds: number; message: string; progress: JobProgress }
  | { status: "restart-required"; message: string };

export type ProgressResponse = { status: "progress"; progress: JobProgress };

export type PriceResponse =
  | { status: "priced"; report: SpeicherwertReport; pricingId: string }
  | { status: "recalculation-required"; reason: string; message: string };

export type FlowEvent =
  | { kind: "progress"; progress: JobProgress }
  | { kind: "waiting"; message: string; seconds: number; progress?: JobProgress }
  | { kind: "pricing" };

export type FlowOutcome =
  /** `pricingId`: the stored evaluation of this report. */
  | { kind: "report"; report: SpeicherwertReport; jobId: string; pricingId: string }
  | { kind: "restart-required"; message: string }
  | { kind: "recalculation-required"; message: string }
  /** `signInRequired`: the session expired; only a new sign-in helps. */
  | { kind: "error"; message: string; signInRequired?: boolean };

/** Waits before the 1st, 2nd and 3rd retry of a transient failure (network, 5xx). */
export const TRANSIENT_RETRY_SECONDS = [3, 6, 12] as const;
/** Upper bound of consecutive `busy` answers (≈ 15 min at 10 s) before giving up. */
export const MAX_BUSY_WAITS = 90;

const TRANSIENT_STATUS = new Set([500, 502, 503, 504]);

/** Operating-year windows of the job, in order (e.g. 1–5, 6–10, 11–15). */
export function blockWindows(progress: JobProgress): number[][] {
  const windows: number[][] = [];
  for (let first = 1; first <= progress.operatingYearCount; first += progress.chunkOperatingYears) {
    const last = Math.min(first + progress.chunkOperatingYears - 1, progress.operatingYearCount);
    windows.push(Array.from({ length: last - first + 1 }, (_, i) => first + i));
  }
  return windows;
}

/** First window that is not completely stored, or null when all years are present. */
export function nextWindow(progress: JobProgress): number[] | null {
  const stored = new Set(progress.storedOperatingYears);
  return blockWindows(progress).find((w) => w.some((year) => !stored.has(year))) ?? null;
}

class Aborted extends Error {}

function abortableSleep(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Aborted());
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, seconds * 1000);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Aborted());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export type RunCalculationArgs = {
  calculationId: string;
  prices: PriceInput;
  /** Set when the job is known to be complete: only reprice. */
  jobId: string | null;
  signal: AbortSignal;
  onEvent: (event: FlowEvent) => void;
  fetchImpl?: typeof fetch;
  sleep?: (seconds: number, signal: AbortSignal) => Promise<void>;
};

type PostFailure = { ok: false; message: string; signInRequired?: boolean };
type PostResult<T> = { ok: true; data: T } | PostFailure;

const errorOutcome = ({ message, signInRequired }: PostFailure): FlowOutcome =>
  signInRequired ? { kind: "error", message, signInRequired } : { kind: "error", message };

export async function runCalculation(args: RunCalculationArgs): Promise<FlowOutcome> {
  const fetchImpl = args.fetchImpl ?? fetch;
  const sleep = args.sleep ?? abortableSleep;
  const { signal, onEvent } = args;

  /** POST with retries of transient failures; a final failure returns the server's German message. */
  async function post<T>(path: string, body: unknown): Promise<PostResult<T>> {
    for (let attempt = 0; ; attempt += 1) {
      let status = 0;
      let message: string = FLOW_MESSAGES.network;
      try {
        const response = await fetchImpl(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal,
          cache: "no-store",
        });
        status = response.status;
        const json = (await response.json().catch(() => null)) as { message?: unknown } | null;
        if (response.ok && json) return { ok: true, data: json as T };
        message = typeof json?.message === "string" ? json.message : FLOW_MESSAGES.failed;
        if (status === 401) return { ok: false, message, signInRequired: true };
        if (!TRANSIENT_STATUS.has(status)) return { ok: false, message };
      } catch (caught) {
        if (signal.aborted) throw new Aborted();
        if (!(caught instanceof TypeError)) throw caught;
      }
      if (attempt >= TRANSIENT_RETRY_SECONDS.length) return { ok: false, message };
      const seconds = TRANSIENT_RETRY_SECONDS[attempt];
      onEvent({ kind: "waiting", message: `${message} Neuer Versuch folgt.`, seconds });
      await sleep(seconds, signal);
    }
  }

  try {
    let jobId = args.jobId;
    if (!jobId) {
      const started = await post<StartResponse>("/api/jobs", { calculationId: args.calculationId });
      if (!started.ok) return errorOutcome(started);
      if (started.data.status === "recalculation-required") {
        return { kind: "recalculation-required", message: started.data.message };
      }
      let progress = started.data.progress;
      jobId = progress.jobId;
      onEvent({ kind: "progress", progress });
      let busyWaits = 0;
      while (!progress.complete) {
        const block = await post<BlockResponse>(`/api/jobs/${jobId}/block`, {});
        if (!block.ok) return errorOutcome(block);
        const answer = block.data;
        if (answer.status === "restart-required") return { kind: "restart-required", message: answer.message };
        if (answer.status === "busy") {
          busyWaits += 1;
          if (busyWaits > MAX_BUSY_WAITS) return { kind: "error", message: FLOW_MESSAGES.failed };
          progress = answer.progress;
          onEvent({ kind: "waiting", message: answer.message, seconds: answer.retryAfterSeconds, progress });
          await sleep(answer.retryAfterSeconds, signal);
          // Another request may have stored a block meanwhile; the next block
          // request answers only when its own block ends, so refresh the
          // stored progress first (same job, read only).
          const fresh: PostResult<ProgressResponse> = await post<ProgressResponse>(`/api/jobs/${jobId}/progress`, {});
          if (!fresh.ok) return errorOutcome(fresh);
          if (fresh.data.progress.jobId !== jobId) return { kind: "error", message: FLOW_MESSAGES.failed };
          progress = fresh.data.progress;
          onEvent({ kind: "progress", progress });
          continue;
        }
        busyWaits = 0;
        progress = answer.progress;
        onEvent({ kind: "progress", progress });
      }
    }
    onEvent({ kind: "pricing" });
    const priced = await post<PriceResponse>(`/api/jobs/${jobId}/pricing`, args.prices);
    if (!priced.ok) return errorOutcome(priced);
    if (priced.data.status === "recalculation-required") {
      return { kind: "recalculation-required", message: priced.data.message };
    }
    if (typeof priced.data.pricingId !== "string" || !priced.data.pricingId) {
      return { kind: "error", message: FLOW_MESSAGES.failed };
    }
    return { kind: "report", report: priced.data.report, jobId, pricingId: priced.data.pricingId };
  } catch (caught) {
    if (caught instanceof Aborted || signal.aborted) return { kind: "error", message: "aborted" };
    throw caught;
  }
}
