import type { CalculationProgressEvent } from "@/lib/calculationProgress";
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
  let body: (BatchResponse & { message?: string }) | null = null;
  try {
    body = (await response.json()) as BatchResponse & { message?: string };
  } catch {
    body = null;
  }
  if (!response.ok || !body || typeof body.completed !== "number") {
    throw new Error(
      body && typeof body.message === "string" && body.message.trim()
        ? body.message
        : FAILURE_MESSAGE,
    );
  }
  return body;
}

/**
 * Finishes a deferred robustness analysis in windows of `continuation.batchSize`.
 * Each request stays inside the function time limit. The stored report is
 * updated by the server as the windows finish.
 */
export async function continueDeferredRobustness(args: {
  calculationId: string;
  continuation: RobustnessContinuation;
  onProgress: (event: CalculationProgressEvent) => void;
}): Promise<{
  robustness: WpuqRobustnessPayload;
  wasserWasserRobustness: WwRobustnessPayload | null;
}> {
  let robustness: WpuqRobustnessPayload | null = null;
  for (
    let offset = 0;
    offset < args.continuation.householdCount;
    offset += args.continuation.batchSize
  ) {
    const batch = await postBatch({
      calculationId: args.calculationId,
      kind: "household",
      offset,
    });
    args.onProgress({
      stage: "smartmeter",
      completed: batch.completed,
      total: batch.total,
    });
    if (batch.robustness) {
      robustness = batch.robustness;
      break;
    }
  }
  if (!robustness) {
    throw new Error(FAILURE_MESSAGE);
  }

  let wasserWasserRobustness: WwRobustnessPayload | null = null;
  if (args.continuation.wasserWasserCount > 0) {
    for (
      let offset = 0;
      offset < args.continuation.wasserWasserCount;
      offset += args.continuation.batchSize
    ) {
      const batch = await postBatch({
        calculationId: args.calculationId,
        kind: "wasserwasser",
        offset,
      });
      args.onProgress({
        stage: "wwprofiles",
        completed: batch.completed,
        total: batch.total,
      });
      if (batch.wasserWasserRobustness) {
        wasserWasserRobustness = batch.wasserWasserRobustness;
        break;
      }
    }
    if (!wasserWasserRobustness) {
      throw new Error(FAILURE_MESSAGE);
    }
  }

  return { robustness, wasserWasserRobustness };
}
