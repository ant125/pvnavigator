import { vi } from "vitest";
import { calculateEigenverbrauch } from "../../../../../packages/pv-core";
import {
  type KernelCall,
  compareWithGolden,
  createPvgisFetchStub,
  evFirstBaselineAudit,
  kernelRecord,
  yieldToEventLoop,
} from "@/test/speicherGoldenMaster";
import {
  type CalculateSpeicherResultInput,
  type CalculateSpeicherResultOutput,
  calculateSpeicherResult,
} from "../calculateSpeicherResult";
import type { GoldenCase } from "./goldenCases";

export type GoldenRun = {
  diff: string[];
  output: CalculateSpeicherResultOutput;
  kernelCalls: number;
  evFirstBaseline: ReturnType<typeof evFirstBaselineAudit> | null;
};

/**
 * Runs one golden case through the production `calculateSpeicherResult`
 * (PVGIS replaced by the deterministic stub) and compares the snapshot.
 * `calls` is the recorder filled by the test file's pv-core mock wrapper.
 */
export async function runGoldenCase(
  goldenCase: GoldenCase,
  calls: KernelCall[],
): Promise<GoldenRun> {
  calls.length = 0;
  const requested: string[] = [];
  vi.stubGlobal("fetch", createPvgisFetchStub(requested));
  let output: CalculateSpeicherResultOutput;
  try {
    const input: CalculateSpeicherResultInput = {
      ...goldenCase.input,
      onProgress: yieldToEventLoop,
    };
    const { householdRobustness } = input;
    output =
      householdRobustness === "separate"
        ? await calculateSpeicherResult({ ...input, householdRobustness })
        : await calculateSpeicherResult({ ...input, householdRobustness });
  } finally {
    vi.unstubAllGlobals();
  }

  const main = calls[0];
  if (!main) throw new Error("golden: no kernel call recorded");
  if (
    main.result.averageSelfConsumptionWithoutStorageKwh !==
    output.speicherGrenz.averageSelfConsumptionWithoutStorageKwh
  ) {
    throw new Error("golden: first kernel call is not the main SpeicherGrenze run");
  }

  const evFirstBaseline = main.params.getEvGridOnlyForYear
    ? evFirstBaselineAudit(main, calculateEigenverbrauch)
    : null;

  const snapshot = {
    input: goldenCase.input,
    pvgisRequests: requested,
    kernelCalls: calls.length,
    output,
    mainKernel: kernelRecord(main.result),
    evFirstBaseline,
  };
  return {
    diff: compareWithGolden(goldenCase.name, snapshot),
    output,
    kernelCalls: calls.length,
    evFirstBaseline,
  };
}
