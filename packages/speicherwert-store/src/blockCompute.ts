/**
 * CPU part of one Speicherwert block: scenario preparation from the frozen job
 * input and pinned PV, operating-year simulation and ledger validation.
 *
 * No database access, no lease, no clock: the request carries everything, so
 * the same function runs inline (tests, scripts) or inside a worker thread
 * (apps/speicherwert, B11), while database access and lease ownership stay in
 * the calling process (runNextJobBlock). Exported separately as
 * `@speicherwert/store/compute` so a worker bundle does not pull in the RPC
 * layer.
 */
import {
  prepareScenario,
  simulateOperatingYears,
  type OperatingYearSimulationResult,
  type SimulateOperatingYearsOptions,
} from "@energy-simulation/core";
import { ledgerExpectationFromJob, scenarioInputFromJob, type SpeicherwertJobInput } from "./jobInput";
import { capacityCurveById, validateLedger, type LedgerValidationReport } from "./ledger";
import { SpeicherwertStoreError } from "./rpc";

export type BlockComputeRequest = {
  jobInput: SpeicherwertJobInput;
  sourceEvFirst: boolean;
  /** The leased window, e.g. [6, 7, 8, 9, 10]. */
  operatingYears: number[];
  /** Pinned PV of the job (kWh per 15-min step, per weather year). */
  pvSeriesByYear: Record<number, number[]>;
};

export type BlockComputeResult = {
  result: OperatingYearSimulationResult;
  validation: LedgerValidationReport;
};

export type BlockProgress = Parameters<NonNullable<SimulateOperatingYearsOptions["onProgress"]>>[0];

/**
 * Runs the CPU part of one block. `onProgress` is called after every kernel
 * run (the inline path renews the lease there); `signal` aborts at the next
 * progress point (an off-thread computer terminates instead).
 */
export type BlockComputer = (
  request: BlockComputeRequest,
  hooks: { onProgress: (progress: BlockProgress) => Promise<void>; signal: AbortSignal },
) => Promise<BlockComputeResult>;

export async function computeLedgerBlock(
  request: BlockComputeRequest,
  onProgress?: (progress: BlockProgress) => void | Promise<void>,
): Promise<BlockComputeResult> {
  const { jobInput, operatingYears } = request;
  const scenario = await prepareScenario(
    scenarioInputFromJob(jobInput, (year) => {
      const series = request.pvSeriesByYear[year];
      if (!series) throw new SpeicherwertStoreError("PV_MISSING", `Pinned PV has no year ${year}`);
      return series;
    }),
  );
  const result = await simulateOperatingYears(scenario, {
    nominalCapacitiesKwh: jobInput.simulation.nominalCapacitiesKwh,
    operatingYears,
    capacityCurve: capacityCurveById(jobInput.simulation.capacityCurveId),
    backupReserveKwh: jobInput.simulation.backupReserveKwh,
    onProgress,
  });
  const validation = validateLedger(
    result,
    ledgerExpectationFromJob(jobInput, request.sourceEvFirst, operatingYears),
  );
  return { result, validation };
}

/** Default computer: runs on the calling thread (blocks its event loop between kernel runs). */
export const inlineBlockComputer: BlockComputer = (request, { onProgress, signal }) =>
  computeLedgerBlock(request, async (progress) => {
    signal.throwIfAborted();
    await onProgress(progress);
    signal.throwIfAborted();
  });
