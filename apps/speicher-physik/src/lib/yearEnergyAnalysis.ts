import type { YearSeriesEnergyTotals } from "./yearSeriesArtifact";

export const YEAR_ANALYSIS_MONTHS = [
  "Jan",
  "Feb",
  "Mär",
  "Apr",
  "Mai",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Okt",
  "Nov",
  "Dez",
] as const;

export const YEAR_ANALYSIS_MONTH_NAMES = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
] as const;

const ENERGY_KEYS = [
  "householdKwh",
  "heatPumpKwh",
  "evKwh",
  "loadKwh",
  "pvKwh",
  "batteryChargeKwh",
  "batteryDischargeKwh",
  "gridImportKwh",
  "gridExportKwh",
] as const satisfies readonly (keyof YearSeriesEnergyTotals)[];

export type YearAnalysisMonth = YearSeriesEnergyTotals & { month: number };

export type YearAnalysisSummary = {
  weatherYear: number;
  weatherDatabase: string;
  energyUnit: "kWh";
  heatPumpEnabled: boolean;
  evEnabled: boolean;
  months: YearAnalysisMonth[];
};

export type YearAnalysisViewId =
  | "household"
  | "heatPump"
  | "ev"
  | "load"
  | "pv"
  | "flows";

export type YearAnalysisSeries = {
  key: keyof YearSeriesEnergyTotals;
  label: string;
  tone: "ink" | "accent" | "warning" | "line";
};

export type YearAnalysisView = {
  id: YearAnalysisViewId;
  label: string;
  kind: "single" | "stack" | "flows";
  series: YearAnalysisSeries[];
};

const HOUSEHOLD: YearAnalysisSeries = {
  key: "householdKwh",
  label: "Haushalt",
  tone: "ink",
};
const HEAT_PUMP: YearAnalysisSeries = {
  key: "heatPumpKwh",
  label: "Wärmepumpe",
  tone: "accent",
};
const EV: YearAnalysisSeries = {
  key: "evKwh",
  label: "Elektroauto",
  tone: "warning",
};

export function yearSeriesSummaryUrl(calculationId: string): string {
  return `/api/calculations/${calculationId}/year-series?view=summary`;
}

export function isCalculationId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

/**
 * Attaches a rejection handler before the caller continues. `await` still
 * receives a real network failure.
 */
export function observeFetch<T>(promise: Promise<T>): Promise<T> {
  promise.catch((error: unknown) => {
    if (isAbortError(error)) return;
  });
  return promise;
}

const latestToken = new Map<string, number>();
const latestTail = new Map<string, Promise<void>>();

/**
 * Runs at most one request per group. A newer token replaces the queued
 * work without calling `AbortController.abort()`, which Next.js displays
 * as `Runtime AbortError: signal is aborted without reason`.
 */
export function runLatest<T>(
  group: string,
  token: number,
  run: () => Promise<T>,
): Promise<T | { status: "stale" }> {
  latestToken.set(group, token);
  const previous = latestTail.get(group) ?? Promise.resolve();
  const result = previous.then(async () => {
    if (latestToken.get(group) !== token) return { status: "stale" as const };
    return run();
  });
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  latestTail.set(group, tail);
  return result;
}

export function beginRequest(generation: { current: number }): {
  token: number;
  isCurrent: () => boolean;
  release: () => void;
} {
  const token = ++generation.current;
  return {
    token,
    isCurrent: () => generation.current === token,
    release: () => {
      if (generation.current === token) generation.current += 1;
    },
  };
}

/**
 * Browser aborts reject with a DOMException named AbortError. A superseded
 * request must not be reported as a failed load. The historical string
 * reason is recognized so an in-flight cancellation still settles quietly.
 */
export function isAbortError(error: unknown): boolean {
  if (error === "superseded") return true;
  if (!error || typeof error !== "object") return false;
  return "name" in error && error.name === "AbortError";
}

/**
 * Both handlers are attached before the caller can abort. A cancellation
 * therefore cannot surface as an unhandled rejection, while a real failure
 * still reaches `onFailure`.
 */
export function watchRequest<T>(
  request: Promise<T>,
  onResult: (result: T) => void,
  onFailure: (error: unknown) => void,
): void {
  void request.then(onResult, (error: unknown) => {
    if (isAbortError(error)) return;
    onFailure(error);
  }).catch((error: unknown) => {
    if (isAbortError(error)) return;
    onFailure(error);
  });
}

export type YearAnalysisLoadResult =
  | { status: "missing" }
  | { status: "error" }
  | { status: "aborted" }
  | { status: "ready"; summary: YearAnalysisSummary };

export async function requestYearAnalysisSummary(
  calculationId: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<YearAnalysisLoadResult> {
  if (!isCalculationId(calculationId)) return { status: "missing" };
  try {
    const response = await observeFetch(
      fetchImpl(yearSeriesSummaryUrl(calculationId), {
        signal,
        headers: { Accept: "application/json" },
      }),
    );
    if (signal?.aborted) return { status: "aborted" };
    const body: unknown = await observeFetch(response.json());
    if (signal?.aborted) return { status: "aborted" };
    return yearAnalysisFromHttp(response.status, body);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) return { status: "aborted" };
    return { status: "error" };
  }
}

export function yearAnalysisFromHttp(
  status: number,
  body: unknown,
):
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; summary: YearAnalysisSummary } {
  if (status === 404) return { status: "missing" };
  if (status !== 200) return { status: "error" };
  const summary = parseYearAnalysisSummary(body);
  return summary ? { status: "ready", summary } : { status: "error" };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function readMonth(value: unknown, index: number): YearAnalysisMonth | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (row.month !== index + 1) return null;
  const totals = {} as YearSeriesEnergyTotals;
  for (const key of ENERGY_KEYS) {
    if (!isFiniteNumber(row[key])) return null;
    totals[key] = row[key];
  }
  return { month: index + 1, ...totals };
}

/**
 * Accepts the existing `view=summary` response. Activation flags come from
 * the stored artifact, not from whether a month happens to be zero.
 */
export function parseYearAnalysisSummary(
  value: unknown,
): YearAnalysisSummary | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (body.status !== "ready" || body.view !== "summary") return null;
  if (body.energyUnit !== "kWh") return null;
  if (typeof body.heatPumpEnabled !== "boolean") return null;
  if (typeof body.evEnabled !== "boolean") return null;
  if (!Number.isInteger(body.weatherYear)) return null;
  if (typeof body.weatherDatabase !== "string" || body.weatherDatabase.length === 0) {
    return null;
  }
  if (!Array.isArray(body.months) || body.months.length !== 12) return null;
  const months: YearAnalysisMonth[] = [];
  for (let index = 0; index < 12; index++) {
    const month = readMonth(body.months[index], index);
    if (!month) return null;
    months.push(month);
  }
  return {
    weatherYear: body.weatherYear as number,
    weatherDatabase: body.weatherDatabase,
    energyUnit: "kWh",
    heatPumpEnabled: body.heatPumpEnabled,
    evEnabled: body.evEnabled,
    months,
  };
}

export function yearAnalysisViews(
  summary: YearAnalysisSummary,
): YearAnalysisView[] {
  const views: YearAnalysisView[] = [
    { id: "household", label: "Haushalt", kind: "single", series: [HOUSEHOLD] },
  ];
  if (summary.heatPumpEnabled) {
    views.push({
      id: "heatPump",
      label: "Wärmepumpe",
      kind: "single",
      series: [HEAT_PUMP],
    });
  }
  if (summary.evEnabled) {
    views.push({
      id: "ev",
      label: "Elektroauto",
      kind: "single",
      series: [EV],
    });
  }
  const stack = [HOUSEHOLD];
  if (summary.heatPumpEnabled) stack.push(HEAT_PUMP);
  if (summary.evEnabled) stack.push(EV);
  views.push(
    { id: "load", label: "Gesamtverbrauch", kind: "stack", series: stack },
    { id: "pv", label: "PV-Erzeugung", kind: "single", series: [{ key: "pvKwh", label: "PV-Erzeugung", tone: "warning" }] },
    {
      id: "flows",
      label: "Energieflüsse",
      kind: "flows",
      series: [
        { key: "gridImportKwh", label: "Netzbezug", tone: "ink" },
        { key: "gridExportKwh", label: "Einspeisung", tone: "warning" },
        { key: "batteryChargeKwh", label: "Speicherladung", tone: "accent" },
        { key: "batteryDischargeKwh", label: "Speicherentladung", tone: "line" },
      ],
    },
  );
  return views;
}

export function sumMonths(
  months: readonly YearAnalysisMonth[],
  key: keyof YearSeriesEnergyTotals,
): number {
  let total = 0;
  for (const month of months) total += month[key];
  return total;
}

export function stackTotal(
  month: YearAnalysisMonth,
  series: readonly YearAnalysisSeries[],
): number {
  let total = 0;
  for (const entry of series) total += month[entry.key];
  return total;
}

export function viewYearTotal(
  summary: YearAnalysisSummary,
  view: YearAnalysisView,
): number | null {
  if (view.kind === "flows") return null;
  let total = 0;
  for (const month of summary.months) total += stackTotal(month, view.series);
  return total;
}
