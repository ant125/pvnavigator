import "server-only";

import { Worker } from "node:worker_threads";

import {
  SpeicherwertStoreError,
  type BlockComputer,
  type BlockComputeRequest,
  type BlockComputeResult,
} from "@speicherwert/store";

import type { BlockWorkerMessage } from "./protocol";

/**
 * Runs the CPU part of a Speicherwert block in a Node worker thread (B11), so
 * page loads, start/progress requests and the lease renewal timer of the
 * main thread keep running while a block computes. Database access, the lease
 * and all writes stay in the main thread (`runNextJobBlock`).
 *
 * - One fresh worker per block; it is terminated after the result, on abort
 *   (lease lost) and on timeout, so its memory is returned after every block.
 * - At most one worker per process. The per-instance slot of
 *   `runNextJobBlock` already admits one block at a time; a second worker
 *   here would be a programming error and is refused.
 * - Worker crash, exit without result, or timeout → SpeicherwertStoreError
 *   `PVN_SPEICHERWERT_WORKER_FAILED` / `_WORKER_TIMEOUT`. The caller releases
 *   the lease; the browser retries (HTTP 500) and the next request recomputes
 *   the window. Errors raised by the computation keep their store code.
 */

/** Below the block route's maxDuration (300 s); a block takes ≈ 30–50 s. */
export const BLOCK_WORKER_TIMEOUT_MS = 270_000;

type Log = (event: string, details: Record<string, unknown>) => void;

export type WorkerBlockComputerOptions = {
  /** Default: the bundled block worker. Tests pass small worker scripts. */
  spawn?: () => Worker;
  timeoutMs?: number;
  log?: Log;
};

const ACTIVE_WORKERS_KEY = Symbol.for("pvnavigator.speicherwert.activeBlockWorkers");

function activeWorkers(): { count: number } {
  const store = globalThis as unknown as Record<symbol, { count: number } | undefined>;
  return (store[ACTIVE_WORKERS_KEY] ??= { count: 0 });
}

/**
 * The worker runs the self-contained bundle of blockWorker.ts made by
 * scripts/build-block-worker.mjs (before `next dev` / `next build`). Next.js
 * copies the file referenced by `new URL(…, import.meta.url)` into
 * .next/server/assets and adds it to the route's file trace; it does not
 * bundle worker entries itself (Turbopack, Next 16.0).
 */
function spawnBundledBlockWorker(): Worker {
  return new Worker(new URL("../../../worker-dist/block-worker.mjs", import.meta.url));
}

const defaultLog: Log = (event, details) => {
  const line = `[speicherwert] block worker ${JSON.stringify({ event, ...details })}`;
  if (event === "failed") console.error(line);
  else console.info(line);
};

function windowLabel(years: readonly number[]): string {
  return years.length > 0 ? `${years[0]}-${years[years.length - 1]}` : "";
}

export function createWorkerBlockComputer(options: WorkerBlockComputerOptions = {}): BlockComputer {
  const spawn = options.spawn ?? spawnBundledBlockWorker;
  const timeoutMs = options.timeoutMs ?? BLOCK_WORKER_TIMEOUT_MS;
  const log = options.log ?? defaultLog;

  return (request: BlockComputeRequest, { onProgress, signal }) =>
    new Promise<BlockComputeResult>((resolve, reject) => {
      signal.throwIfAborted();
      const active = activeWorkers();
      if (active.count > 0) {
        reject(new SpeicherwertStoreError("PVN_SPEICHERWERT_WORKER_BUSY", "A block worker is already running"));
        return;
      }
      const years = windowLabel(request.operatingYears);
      const started = Date.now();
      let settled = false;
      let worker: Worker;
      try {
        worker = spawn();
      } catch (caught) {
        reject(new SpeicherwertStoreError("PVN_SPEICHERWERT_WORKER_FAILED", `Worker start failed: ${(caught as Error).message}`));
        return;
      }
      active.count += 1;
      log("start", { years, threadId: worker.threadId });

      let progressChain: Promise<void> = Promise.resolve();
      const finish = (outcome: { output: BlockComputeResult } | { error: unknown }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        active.count -= 1;
        void worker.terminate().catch(() => undefined);
        const ms = Date.now() - started;
        if ("output" in outcome) {
          log("done", { years, ms });
          resolve(outcome.output);
        } else {
          const error = outcome.error;
          log("failed", { years, ms, code: (error as { code?: unknown })?.code ?? "unknown" });
          reject(error);
        }
      };
      const failed = (code: string, message: string) => finish({ error: new SpeicherwertStoreError(code, message) });

      const onAbort = () => finish({ error: signal.reason });
      signal.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(
        () => failed("PVN_SPEICHERWERT_WORKER_TIMEOUT", `Block worker exceeded ${timeoutMs} ms`),
        timeoutMs,
      );
      timer.unref?.();

      worker.on("message", (message: BlockWorkerMessage) => {
        if (settled) return;
        if (message?.type === "progress") {
          // Progress hooks run in order; a failing hook (lease renewal) ends the block.
          progressChain = progressChain
            .then(() => (settled ? undefined : onProgress(message.progress)))
            .catch((caught: unknown) => finish({ error: caught }));
        } else if (message?.type === "done") {
          // Deliver the result only after every progress hook has run.
          progressChain = progressChain.then(() => finish({ output: message.output }));
        } else if (message?.type === "error") {
          failed(message.code, message.message);
        } else {
          failed("PVN_SPEICHERWERT_WORKER_FAILED", "Unexpected worker message");
        }
      });
      worker.on("messageerror", () => failed("PVN_SPEICHERWERT_WORKER_FAILED", "Worker message could not be read"));
      worker.on("error", (caught) => failed("PVN_SPEICHERWERT_WORKER_FAILED", `Worker error: ${caught.message}`));
      worker.on("exit", (exitCode) => {
        // A normal exit follows "done"/"error"; the result may still wait for progress hooks.
        void progressChain.then(() => failed("PVN_SPEICHERWERT_WORKER_FAILED", `Worker exited (${exitCode}) without a result`));
      });

      worker.postMessage(request);
    });
}

const PROCESS_COMPUTER_KEY = Symbol.for("pvnavigator.speicherwert.workerBlockComputer");

/** The worker computer used by the block route (one per process). */
export function processWorkerBlockComputer(): BlockComputer {
  const store = globalThis as unknown as Record<symbol, BlockComputer | undefined>;
  return (store[PROCESS_COMPUTER_KEY] ??= createWorkerBlockComputer());
}
