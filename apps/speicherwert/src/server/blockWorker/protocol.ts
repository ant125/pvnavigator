import type { BlockComputeResult, BlockProgress } from "@speicherwert/store/compute";

/** Messages from the block worker to the main thread (structured clone). */
export type BlockWorkerMessage =
  | { type: "progress"; progress: BlockProgress }
  | { type: "done"; output: BlockComputeResult }
  | { type: "error"; code: string; message: string };
