/**
 * @vitest-environment jsdom
 */
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { YearEnergyAnalysis } from "./YearEnergyAnalysis";

// Regression tests for the load-state handling of YearEnergyAnalysis when the
// calculationId changes. The weather year in each response identifies which
// calculation the displayed data belongs to.

// runLatest keeps module-level queues per id, so every test uses fresh ids to
// stay independent of requests left pending by an earlier test.
let sequence = 0;
let ID_A = "";
let ID_B = "";

function freshId(kind: "a" | "b"): string {
  sequence += 1;
  const n = String(sequence).padStart(8, "0");
  return `${n}-0000-4000-8000-${kind.repeat(12)}`;
}
const YEAR_A = 2001;
const YEAR_B = 2002;
const YEAR_A_REFETCH = 2003;

const LOADING = "Jahresanalyse wird geladen.";
const ERROR = "Die Jahresanalyse konnte nicht geladen werden.";
const MISSING = "keine vollständige Jahresanalyse";

type Pending = {
  url: string;
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
};

const pending: Pending[] = [];
const leaks: string[] = [];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function onRejection(reason: unknown) {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  leaks.push(`${error.name}: ${error.message}`);
}

function summaryBody(weatherYear: number) {
  const month = {
    householdKwh: 1,
    heatPumpKwh: 0,
    evKwh: 0,
    loadKwh: 1,
    pvKwh: 2,
    batteryChargeKwh: 0,
    batteryDischargeKwh: 0,
    gridImportKwh: 0,
    gridExportKwh: 1,
  };
  return {
    status: "ready",
    view: "summary",
    energyUnit: "kWh",
    weatherYear,
    weatherDatabase: "PVGIS-SARAH2",
    technicalCapacityKwh: 8,
    heatPumpEnabled: false,
    evEnabled: false,
    months: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, ...month })),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function element(id: string) {
  return <YearEnergyAnalysis calculationId={id} headingClassName="text-sm" />;
}

function mount(node: React.ReactNode, strict = false) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const wrap = (child: React.ReactNode) => (strict ? <StrictMode>{child}</StrictMode> : child);
  act(() => {
    root.render(wrap(node));
  });
  return {
    root,
    host,
    rerender(next: React.ReactNode) {
      act(() => {
        root.render(wrap(next));
      });
    },
  };
}

async function unmount(root: Root, host: HTMLDivElement) {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  await settle();
}

/** Takes the oldest pending fetch for a calculation id. */
function take(id: string): Pending {
  const index = pending.findIndex((item) => item.url.includes(id));
  if (index < 0) throw new Error(`no pending fetch for ${id}`);
  return pending.splice(index, 1)[0];
}

function pendingFor(id: string): number {
  return pending.filter((item) => item.url.includes(id)).length;
}

async function respond(id: string, weatherYear: number) {
  take(id).resolve(jsonResponse(summaryBody(weatherYear)));
  await settle();
}

beforeEach(() => {
  ID_A = freshId("a");
  ID_B = freshId("b");
  leaks.length = 0;
  pending.length = 0;
  process.on("unhandledRejection", onRejection);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo) => {
      const url = String(input);
      return new Promise<Response>((resolve, reject) => {
        pending.push({ url, resolve, reject });
      });
    }),
  );
});

afterEach(() => {
  process.off("unhandledRejection", onRejection);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe.each([
  { label: "plain render", strict: false },
  { label: "React Strict Mode", strict: true },
])("YearEnergyAnalysis load state ($label)", ({ strict }) => {
  it("shows the loading state first and requests only the summary of its calculation", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain("Historisches Wetterjahr");
    expect(pending).toHaveLength(1);
    expect(pending[0].url).toBe(`/api/calculations/${ID_A}/year-series?view=summary`);
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("shows the loaded data after a successful response", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    await respond(ID_A, YEAR_A);
    expect(view.host.textContent).not.toContain(LOADING);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_A}`);
    expect(view.host.textContent).toContain("Jahreswert");
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("shows the error state for a failed request", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    take(ID_A).reject(new TypeError("Failed to fetch"));
    await settle();
    expect(view.host.textContent).toContain(ERROR);
    expect(view.host.textContent).not.toContain(LOADING);
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("shows the missing state for a 404 response", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    take(ID_A).resolve(jsonResponse({ message: "no" }, 404));
    await settle();
    expect(view.host.textContent).toContain(MISSING);
    await unmount(view.root, view.host);
  });

  it("never shows the previous calculation's data after the id changes", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    await respond(ID_A, YEAR_A);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_A}`);

    view.rerender(element(ID_B));
    // Synchronously after the id change, before any effect or response.
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_A}`);
    await settle();
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain("Historisches Wetterjahr");

    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_A}`);
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("does not show a previous error for a new calculation", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    take(ID_A).reject(new TypeError("Failed to fetch"));
    await settle();
    expect(view.host.textContent).toContain(ERROR);

    view.rerender(element(ID_B));
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain(ERROR);
    await settle();
    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);
    await unmount(view.root, view.host);
  });

  it("ignores a stale response for A that arrives after B has loaded", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    // A is in flight; switch to B before it returns.
    view.rerender(element(ID_B));
    await settle();
    expect(pendingFor(ID_A)).toBe(1);
    expect(pendingFor(ID_B)).toBe(1);

    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);

    // Out of order: the older A response arrives last.
    await respond(ID_A, YEAR_A);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_A}`);
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("ignores a stale response for A that arrives while B is still loading", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    view.rerender(element(ID_B));
    await settle();

    await respond(ID_A, YEAR_A);
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain("Historisches Wetterjahr");

    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);
    await unmount(view.root, view.host);
  });

  it("ignores a stale failure for A after switching to B", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    view.rerender(element(ID_B));
    await settle();

    take(ID_A).reject(new TypeError("Failed to fetch"));
    await settle();
    expect(view.host.textContent).not.toContain(ERROR);
    expect(view.host.textContent).toContain(LOADING);

    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);
    await unmount(view.root, view.host);
  });

  it("handles A -> B -> A with the first A response arriving last", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    view.rerender(element(ID_B));
    await settle();
    view.rerender(element(ID_A));
    await settle();
    expect(view.host.textContent).toContain(LOADING);

    // Requests of the same id are queued behind the first one.
    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_B}`);

    await respond(ID_A, YEAR_A); // superseded first A request
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_B}`);
    await settle();
    await respond(ID_A, YEAR_A_REFETCH); // current A request
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_A_REFETCH}`);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_B}`);
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("shows loading, not the earlier A result, when returning A -> B -> A", async () => {
    const view = mount(element(ID_A), strict);
    await settle();
    await respond(ID_A, YEAR_A);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_A}`);

    view.rerender(element(ID_B));
    await settle();
    await respond(ID_B, YEAR_B);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_B}`);

    view.rerender(element(ID_A));
    expect(view.host.textContent).toContain(LOADING);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_B}`);
    expect(view.host.textContent).not.toContain(`Historisches Wetterjahr ${YEAR_A}`);
    await settle();
    await respond(ID_A, YEAR_A_REFETCH);
    expect(view.host.textContent).toContain(`Historisches Wetterjahr ${YEAR_A_REFETCH}`);
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("ignores a response and a failure that arrive after unmount", async () => {
    const first = mount(element(ID_A), strict);
    await settle();
    await unmount(first.root, first.host);
    await respond(ID_A, YEAR_A);
    expect(leaks).toEqual([]);

    const second = mount(element(ID_B), strict);
    await settle();
    await unmount(second.root, second.host);
    take(ID_B).reject(new TypeError("Failed to fetch"));
    await settle();
    expect(leaks).toEqual([]);
  });
});
