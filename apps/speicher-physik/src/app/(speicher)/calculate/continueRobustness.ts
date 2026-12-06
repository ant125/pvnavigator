import type { CalculationProgressEvent } from "@/lib/calculationProgress";
import {
  resolveRobustnessBatchParallelism,
  type RobustnessBatchParallelism,
} from "@/lib/robustnessBatchParallelism";
import type {
  RobustnessContinuation,
  WpuqRobustnessPayload,
} from "@/lib/wpuqRobustnessStats";
import type { WwRobustnessPayload } from "@/lib/wpuqWwRobustnessStats";

const FAILURE_MESSAGE =
  "Die Robustheitsanalyse ist fehlgeschlagen. Bitte versuchen Sie es erneut.";

type BatchResponse = {
  completed: number;
  total: number;
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
};

type CohortStatusResponse = {
  kind: "household" | "wasserwasser";
  total: number;
  completed: number;
  completedKeys: string[];
  pendingOffsets: number[];
  robustness: WpuqRobustnessPayload | null;
  wasserWasserRobustness: WwRobustnessPayload | null;
};

type StatusResponse = {
  open: boolean;
  continuation: RobustnessContinuation | null;
  household: CohortStatusResponse;
  wasserWasser: CohortStatusResponse;
};

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function errorMessage(body: Record<string, unknown> | null): string {
  return body && typeof body.message === "string" && body.message.trim()
    ? body.message
    : FAILURE_MESSAGE;
}

async function postStatus(calculationId: string): Promise<StatusResponse> {
  const response = await fetch("/api/calculate/robustness", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ calculationId, mode: "status" }),
  });
  const body = await readJson(response);
  if (!response.ok || !body || typeof body.household !== "object") {
    throw new Error(errorMessage(body));
  }
  return body as unknown as StatusResponse;
}

async function postBatch(args: {
  calculationId: string;
  kind: "household" | "wasserwasser";
  offset: number;
}): Promise<BatchResponse> {
  const response = await fetch("/api/calculate/robustness", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const body = await readJson(response);
  if (!response.ok || !body || typeof body.completed !== "number") {
    throw new Error(errorMessage(body));
  }
  return body as unknown as BatchResponse;
}

/**
 * Runs pending offsets with a fixed concurrency cap.
 * Stops scheduling after the cohort payload appears; in-flight requests finish.
 */
async function runPendingWindows(args: {
  calculationId: string;
  kind: "household" | "wasserwasser";
  pendingOffsets: readonly number[];
  parallelism: RobustnessBatchParallelism;
  onProgress: (completed: number, total: number) => void;
}): Promise<BatchResponse | null> {
  if (args.pendingOffsets.length === 0) return null;

  let next = 0;
  let latest: BatchResponse | null = null;
  let cohortDone = false;
  let firstError: Error | null = null;

  const worker = async () => {
    while (true) {
      if (cohortDone || firstError) return;
      const index = next;
      next += 1;
      if (index >= args.pendingOffsets.length) return;
      const offset = args.pendingOffsets[index];
      try {
        const batch = await postBatch({
          calculationId: args.calculationId,
          kind: args.kind,
          offset,
        });
        latest = batch;
        args.onProgress(batch.completed, batch.total);
        if (args.kind === "household" && batch.robustness) {
          cohortDone = true;
        }
        if (args.kind === "wasserwasser" && batch.wasserWasserRobustness) {
          cohortDone = true;
        }
      } catch (error) {
        firstError =
          error instanceof Error ? error : new Error(FAILURE_MESSAGE);
        return;
      }
    }
  };

  const workers = Math.max(
    1,
    Math.min(args.parallelism, args.pendingOffsets.length),
  );
  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (firstError && !cohortDone) {
    throw firstError;
  }
  return latest;
}

/**
 * Finishes a deferred robustness analysis in windows of `continuation.batchSize`.
 * Missing windows are taken from the stored server state, never from a max offset.
 * Concurrent windows are capped by `NEXT_PUBLIC_ROBUSTNESS_BATCH_PARALLELISM` (1/2/4).
 */
export async function continueDeferredRobustness(args: {
  calculationId: string;
  continuation: RobustnessContinuation;
  onProgress: (event: CalculationProgressEvent) => void;
  /**
   * Test override. Production uses {@link resolveRobustnessBatchParallelism}.
   */
  parallelism?: RobustnessBatchParallelism;
}): Promise<{
  robustness: WpuqRobustnessPayload;
  wasserWasserRobustness: WwRobustnessPayload | null;
}> {
  const parallelism =
    args.parallelism ?? resolveRobustnessBatchParallelism();

  const initial = await postStatus(args.calculationId);
  if (initial.household.robustness && initial.household.pendingOffsets.length === 0) {
    args.onProgress({
      stage: "smartmeter",
      completed: initial.household.completed,
      total: initial.household.total || args.continuation.householdCount,
    });
  }

  args.onProgress({
    stage: "smartmeter",
    completed: initial.household.completed,
    total: initial.household.total || args.continuation.householdCount,
  });

  let robustness: WpuqRobustnessPayload | null = initial.household.robustness;
  if (initial.household.pendingOffsets.length > 0) {
    const householdBatch = await runPendingWindows({
      calculationId: args.calculationId,
      kind: "household",
      pendingOffsets: initial.household.pendingOffsets,
      parallelism,
      onProgress: (completed, total) => {
        args.onProgress({ stage: "smartmeter", completed, total });
      },
    });
    robustness = householdBatch?.robustness ?? robustness;
    if (!robustness) {
      const after = await postStatus(args.calculationId);
      robustness = after.household.robustness;
      args.onProgress({
        stage: "smartmeter",
        completed: after.household.completed,
        total: after.household.total || args.continuation.householdCount,
      });
    }
  }
  if (!robustness) {
    throw new Error(FAILURE_MESSAGE);
  }

  let wasserWasserRobustness: WwRobustnessPayload | null =
    initial.wasserWasser.wasserWasserRobustness;
  if (args.continuation.wasserWasserCount > 0) {
    const wwStatus = (await postStatus(args.calculationId)).wasserWasser;
    wasserWasserRobustness = wwStatus.wasserWasserRobustness;
    args.onProgress({
      stage: "wwprofiles",
      completed: wwStatus.completed,
      total: wwStatus.total || args.continuation.wasserWasserCount,
    });
    if (wwStatus.pendingOffsets.length > 0) {
      const wwBatch = await runPendingWindows({
        calculationId: args.calculationId,
        kind: "wasserwasser",
        pendingOffsets: wwStatus.pendingOffsets,
        parallelism,
        onProgress: (completed, total) => {
          args.onProgress({ stage: "wwprofiles", completed, total });
        },
      });
      wasserWasserRobustness =
        wwBatch?.wasserWasserRobustness ?? wasserWasserRobustness;
      if (!wasserWasserRobustness) {
        const after = await postStatus(args.calculationId);
        wasserWasserRobustness = after.wasserWasser.wasserWasserRobustness;
        args.onProgress({
          stage: "wwprofiles",
          completed: after.wasserWasser.completed,
          total:
            after.wasserWasser.total || args.continuation.wasserWasserCount,
        });
      }
    }
    if (!wasserWasserRobustness) {
      throw new Error(FAILURE_MESSAGE);
    }
  }

  return { robustness, wasserWasserRobustness };
}
