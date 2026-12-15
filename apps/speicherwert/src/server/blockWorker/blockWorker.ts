/**
 * Worker-thread entry for one Speicherwert block (B11). Receives one
 * BlockComputeRequest, runs the CPU part (scenario, simulation, validation)
 * and posts progress, then the result or an error. No database access, no
 * secrets: the main thread loads the pinned PV and owns the lease and writes.
 * Not loaded directly: scripts/build-block-worker.mjs bundles it into
 * worker-dist/block-worker.mjs, which workerBlockComputer.ts spawns.
 */
import { parentPort } from "node:worker_threads";

import { computeLedgerBlock, type BlockComputeRequest } from "@speicherwert/store/compute";

import type { BlockWorkerMessage } from "./protocol";

const port = parentPort;
if (!port) throw new Error("blockWorker must run as a worker thread");

port.once("message", (request: BlockComputeRequest) => {
  const send = (message: BlockWorkerMessage) => port.postMessage(message);
  computeLedgerBlock(request, (progress) => send({ type: "progress", progress }))
    .then((output) => send({ type: "done", output }))
    .catch((caught: unknown) => {
      const error = caught as { code?: unknown; message?: unknown };
      send({
        type: "error",
        code: typeof error?.code === "string" ? error.code : "PVN_SPEICHERWERT_WORKER_FAILED",
        message: typeof error?.message === "string" ? error.message : String(caught),
      });
    })
    .finally(() => port.close());
});
