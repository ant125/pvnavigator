/**
 * @vitest-environment jsdom
 *
 * Behaviour contract of <StoredYearDay>: per-calculation state, request
 * lifecycle and stale-response protection. Every mount runs in React Strict
 * Mode. SolarConditions and EnergyDemo are replaced by recorders so that every
 * render (not only the settled DOM) can be checked for data that belongs to a
 * different calculation.
 */
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StoredYearDay } from "./StoredYearDay";

const recorded = vi.hoisted(() => ({
  solar: [] as { calculationId: string; weatherYear: number; month: number; day: number }[],
  demo: [] as { weatherYear: number; capacityKwh: number; month: number; day: number }[],
}));

vi.mock("./SolarConditions", () => ({
  SolarConditions: (props: {
    calculationId: string;
    weatherYear: number;
    month: number;
    day: number;
  }) => {
    recorded.solar.push({ ...props });
    return <div data-solar="" />;
  },
}));

vi.mock("@/app/home-demo/EnergyDemo", () => ({
  default: (props: {
    storedDay: {
      weatherYear: number;
      technicalCapacityKwh: number;
      day: { month?: number; day?: number };
    };
  }) => {
    recorded.demo.push({
      weatherYear: props.storedDay.weatherYear,
      capacityKwh: props.storedDay.technicalCapacityKwh,
      month: props.storedDay.day.month ?? -1,
      day: props.storedDay.day.day ?? -1,
    });
    return <div data-energy-demo="" />;
  },
}));

const A = "68d070b0-9b45-488f-9d92-1522e91b6d01";
const B = "79e181c1-0c56-4990-8ea3-2633f02c7e12";

/** Distinct, recognisable data per calculation. */
const CALCULATIONS: Record<string, { weatherYear: number; capacityKwh: number }> = {
  [A]: { weatherYear: 2008, capacityKwh: 8 },
  [B]: { weatherYear: 2010, capacityKwh: 12 },
};

type Pending = {
  url: string;
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
};

const pending: Pending[] = [];
const allUrls: string[] = [];
const leaks: string[] = [];
const consoleErrors: string[] = [];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function onRejection(reason: unknown) {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  leaks.push(`${error.name}: ${error.message}`);
}

function idOf(url: string): string {
  return /calculations\/([^/]+)\//.exec(url)?.[1] ?? "";
}

function summaryBody(id: string, overrides: Record<string, unknown> = {}) {
  const { weatherYear, capacityKwh } = CALCULATIONS[id] ?? CALCULATIONS[A];
  return {
    status: "ready",
    view: "summary",
    energyUnit: "kWh",
    weatherYear,
    weatherDatabase: "PVGIS-SARAH2",
    technicalCapacityKwh: capacityKwh,
    heatPumpEnabled: false,
    evEnabled: false,
    months: [],
    ...overrides,
  };
}

function dayBody(id: string, month: number, day: number) {
  const { weatherYear, capacityKwh } = CALCULATIONS[id] ?? CALCULATIONS[A];
  const date = `${weatherYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    status: "ready",
    view: "day",
    energyUnit: "kWh",
    socUnit: "fraction",
    weatherYear,
    weatherDatabase: "PVGIS-SARAH2",
    technicalCapacityKwh: capacityKwh,
    month,
    day,
    date,
    yearIndexStart: 0,
    socStartFraction: 0.2,
    socEndFraction: 0.3,
    intervals: Array.from({ length: 96 }, (_, index) => ({
      index,
      yearIndex: index,
      start: "00:00",
      pvKwh: 0,
      loadKwh: 0.1,
      householdLoadKwh: 0.1,
      heatPumpLoadKwh: 0,
      evLoadKwh: 0,
      batteryChargeKwh: 0,
      batteryDischargeKwh: 0,
      soc: 0.2,
      gridImportKwh: 0,
      gridExportKwh: 0,
    })),
  };
}

function bodyFor(url: string): unknown {
  const params = new URL(url, "http://local").searchParams;
  const id = idOf(url);
  if (params.get("view") === "day") {
    return dayBody(id, Number(params.get("month")), Number(params.get("day")));
  }
  return summaryBody(id);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function settle(rounds = 3) {
  for (let round = 0; round < rounds; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

const isSummary = (item: { url: string }) => item.url.includes("view=summary");
const isDay = (item: { url: string }) => item.url.includes("view=day");
const forId = (id: string) => (item: { url: string }) => idOf(item.url) === id;
const urlsOf = (predicate: (item: { url: string }) => boolean) =>
  allUrls.map((url) => ({ url })).filter(predicate);

/** Removes and answers every open request matching the predicate. */
async function answer(
  predicate: (item: Pending) => boolean,
  respond: (item: Pending) => Response = (item) => jsonResponse(bodyFor(item.url)),
) {
  const taken = pending.filter(predicate);
  for (const item of taken) pending.splice(pending.indexOf(item), 1);
  taken.forEach((item) => item.resolve(respond(item)));
  await settle();
  return taken.length;
}

type View = {
  root: Root;
  host: HTMLDivElement;
  render: (id: string) => Promise<void>;
  unmount: () => Promise<void>;
};

const mounted: View[] = [];

function mount(id: string): View {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const draw = (calculationId: string) =>
    root.render(
      <StrictMode>
        <StoredYearDay
          calculationId={calculationId}
          headingClassName="text-sm"
          fallback={<p>Fallback</p>}
        />
      </StrictMode>,
    );
  act(() => draw(id));
  let unmounted = false;
  const view: View = {
    root,
    host,
    render: async (next) => {
      await act(async () => draw(next));
      await settle();
    },
    unmount: async () => {
      if (unmounted) return;
      unmounted = true;
      await act(async () => root.unmount());
      host.remove();
      await settle();
    },
  };
  mounted.push(view);
  return view;
}

async function click(host: HTMLElement, selector: string, text?: string) {
  const target = [...host.querySelectorAll(selector)].find(
    (element) => text === undefined || element.textContent?.includes(text),
  );
  expect(target, `${selector} ${text ?? ""}`).toBeTruthy();
  await act(async () => {
    target?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await settle();
}

const quickPick = (host: HTMLElement, label: string) =>
  click(host, '[aria-label="Schnellwahl"] button', label);

/** Mounts calculation `id` and answers its summary and initial (20 June) day. */
async function loadFully(id: string): Promise<View> {
  const view = mount(id);
  await settle();
  await answer((item) => isSummary(item) && forId(id)(item));
  await answer((item) => isDay(item) && forId(id)(item));
  return view;
}

/** Every recorded child render must carry data of exactly one calculation. */
function expectNoCrossCalculationRenders() {
  for (const render of recorded.solar) {
    const expected = CALCULATIONS[render.calculationId]?.weatherYear;
    expect(
      render.weatherYear,
      `SolarConditions rendered for ${render.calculationId} with weatherYear ${render.weatherYear}`,
    ).toBe(expected);
  }
}

beforeEach(() => {
  leaks.length = 0;
  consoleErrors.length = 0;
  pending.length = 0;
  allUrls.length = 0;
  recorded.solar.length = 0;
  recorded.demo.length = 0;
  process.on("unhandledRejection", onRejection);
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    consoleErrors.push(args.map(String).join(" "));
  });
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo) => {
      const url = String(input);
      allUrls.push(url);
      return new Promise<Response>((resolve, reject) => {
        pending.push({ url, resolve, reject });
      });
    }),
  );
});

afterEach(async () => {
  // runLatest keeps a module-level request tail per group. Leaving a request
  // unsettled would block later tests that use the same calculation id.
  for (const view of mounted.splice(0)) await view.unmount();
  for (let round = 0; round < 10 && pending.length > 0; round += 1) {
    pending
      .splice(0)
      .forEach((item) => item.reject(new DOMException("test cleanup", "AbortError")));
    await settle();
  }
  process.off("unhandledRejection", onRejection);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  expect(leaks).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

describe("StoredYearDay: loading, selection, cache, errors", () => {
  it("shows the fallback while loading, then context and the initial 20 June day (Strict Mode, one request each)", async () => {
    const view = mount(A);
    await settle();
    expect(view.host.textContent).toContain("Fallback");
    expect(urlsOf(isSummary)).toHaveLength(1);
    expect(urlsOf(isDay)).toHaveLength(0);

    await answer(isSummary);
    expect(view.host.textContent).not.toContain("Fallback");
    expect(view.host.textContent).toContain("So arbeitet Ihre PV-Anlage im Tagesverlauf");
    expect(view.host.textContent).toContain("Wetterjahr 2008");
    expect(view.host.textContent).toContain("Tag wird geladen.");
    expect(urlsOf(isDay).map((item) => item.url)).toEqual([
      `/api/calculations/${A}/year-series?view=day&month=6&day=20`,
    ]);

    await answer(isDay);
    expect(view.host.textContent).not.toContain("Tag wird geladen.");
    expect(view.host.textContent).toContain("Tagesenergiebilanz");
    expect(view.host.textContent).toContain("20. Juni 2008");
    expect(recorded.demo.at(-1)).toMatchObject({ weatherYear: 2008, capacityKwh: 8 });
    expect(urlsOf(isSummary)).toHaveLength(1);
    expect(urlsOf(isDay)).toHaveLength(1);
    await view.unmount();
  });

  it("selects another month and day, and navigating months alone does not request a day", async () => {
    const view = await loadFully(A);
    await quickPick(view.host, "20. Dezember");
    expect(urlsOf(isDay).at(-1)?.url).toContain("month=12&day=20");
    await answer(isDay);
    expect(view.host.textContent).toContain("20. Dezember 2008");
    expect(recorded.demo.at(-1)).toMatchObject({ month: 12, day: 20 });

    const dayRequests = urlsOf(isDay).length;
    const previous = view.host.querySelector('[aria-label="Vorheriger Monat"]');
    if (previous) {
      await click(view.host, '[aria-label="Vorheriger Monat"]');
      expect(urlsOf(isDay)).toHaveLength(dayRequests);
      expect(view.host.textContent).toContain("20. Dezember 2008");
    }
    await view.unmount();
  });

  it("serves a repeated selection of an already loaded day from the cache", async () => {
    const view = await loadFully(A);
    await quickPick(view.host, "20. Dezember");
    await answer(isDay);
    const dayRequests = urlsOf(isDay).length;
    expect(dayRequests).toBe(2);

    await quickPick(view.host, "20. Juni");
    expect(view.host.textContent).toContain("20. Juni 2008");
    expect(view.host.textContent).not.toContain("Tag wird geladen.");
    await quickPick(view.host, "20. Dezember");
    expect(view.host.textContent).toContain("20. Dezember 2008");
    expect(urlsOf(isDay)).toHaveLength(dayRequests);
    expect(pending).toHaveLength(0);
    await view.unmount();
  });

  it("ignores a late response of a superseded day and still shows the latest selection", async () => {
    const view = mount(A);
    await settle();
    await answer(isSummary);
    // 20 June is in flight; the user switches to 20 December before it returns.
    expect(pending.filter(isDay)).toHaveLength(1);
    const june = pending.filter(isDay)[0];
    await quickPick(view.host, "20. Dezember");
    pending.splice(pending.indexOf(june), 1);
    june.resolve(jsonResponse(bodyFor(june.url)));
    await settle();
    expect(view.host.textContent).not.toContain("Tagesenergiebilanz");
    await answer(isDay);
    expect(view.host.textContent).toContain("20. Dezember 2008");
    expect(view.host.textContent).not.toContain("20. Juni 2008");
    await view.unmount();
  });

  it("reports a failed day request and recovers on the next selection", async () => {
    const view = mount(A);
    await settle();
    await answer(isSummary);
    pending.splice(0).forEach((item) => item.reject(new TypeError("Failed to fetch")));
    await settle();
    expect(view.host.textContent).toContain("Dieser Tag konnte nicht geladen werden.");
    expect(view.host.textContent).not.toContain("Tagesenergiebilanz");

    await quickPick(view.host, "20. Dezember");
    await answer(isDay);
    expect(view.host.textContent).not.toContain("Dieser Tag konnte nicht geladen werden.");
    expect(view.host.textContent).toContain("20. Dezember 2008");
    await view.unmount();
  });

  it("treats a non-200 day response and an invalid day body as an error", async () => {
    const view = mount(A);
    await settle();
    await answer(isSummary);
    await answer(isDay, () => jsonResponse({ message: "boom" }, 500));
    expect(view.host.textContent).toContain("Dieser Tag konnte nicht geladen werden.");

    await quickPick(view.host, "20. Dezember");
    await answer(isDay, () => jsonResponse({ status: "ready", view: "day" }));
    expect(view.host.textContent).toContain("Dieser Tag konnte nicht geladen werden.");
    await view.unmount();
  });

  it("keeps the fallback only for a missing (legacy) year artifact", async () => {
    const view = mount(A);
    await settle();
    await answer(isSummary, () => jsonResponse({}, 404));
    expect(view.host.textContent).toBe("Fallback");
    expect(urlsOf(isDay)).toHaveLength(0);
    await view.unmount();
  });

  it.each([
    ["network failure", (item: Pending) => item.reject(new TypeError("Failed to fetch"))],
    ["HTTP 500", (item: Pending) => item.resolve(jsonResponse({}, 500))],
    ["invalid body", (item: Pending) => item.resolve(jsonResponse({ status: "ready" }))],
  ])("shows the fallback plus a notice when the context request fails (%s)", async (_name, fail) => {
    const view = mount(A);
    await settle();
    pending.splice(0).forEach(fail);
    await settle();
    expect(view.host.textContent).toContain("Fallback");
    expect(view.host.textContent).toContain("Die Tagesauswahl konnte nicht geladen werden.");
    expect(urlsOf(isDay)).toHaveLength(0);
    await view.unmount();
  });

  it("keeps the public interface: capacityLabel and citationNumbers are optional", async () => {
    const view = mount(A);
    await settle();
    await answer(isSummary);
    expect(view.host.textContent).toContain("technische Speichergrenze");
    expect(view.host.textContent).toContain("Wetterdaten: PVGIS-SARAH2.");
    await view.unmount();
  });
});

describe("StoredYearDay: switching calculationId", () => {
  it("resets selection, visible month and day data and never shows the previous calculation", async () => {
    const view = await loadFully(A);
    await quickPick(view.host, "20. Dezember");
    await answer(isDay);
    expect(view.host.textContent).toContain("20. Dezember 2008");

    await view.render(B);
    // Context of B is pending: fallback only, nothing of A.
    expect(view.host.textContent).toBe("Fallback");
    expect(urlsOf(isSummary).map((item) => item.url)).toContain(
      `/api/calculations/${B}/year-series?view=summary`,
    );
    // No day of B may be requested before B's own context is known.
    expect(urlsOf((item) => isDay(item) && forId(B)(item))).toHaveLength(0);

    await answer((item) => isSummary(item) && forId(B)(item));
    expect(view.host.textContent).toContain("Wetterjahr 2010");
    expect(view.host.textContent).not.toContain("Wetterjahr 2008");
    // Selection is back at the initial 20 June.
    expect(urlsOf((item) => isDay(item) && forId(B)(item)).map((item) => item.url)).toEqual([
      `/api/calculations/${B}/year-series?view=day&month=6&day=20`,
    ]);
    await answer((item) => isDay(item) && forId(B)(item));
    expect(view.host.textContent).toContain("20. Juni 2010");
    expect(recorded.demo.at(-1)).toMatchObject({ weatherYear: 2010, capacityKwh: 12 });
    expectNoCrossCalculationRenders();
    await view.unmount();
  });

  it("resets the visible month shown by the calendar", async () => {
    const view = await loadFully(A);
    const next = view.host.querySelector('[aria-label="Nächster Monat"]');
    if (next) {
      await click(view.host, '[aria-label="Nächster Monat"]');
      expect(view.host.querySelector('[role="grid"]')?.getAttribute("aria-label")).toBe("Juli");
    }
    await view.render(B);
    await answer((item) => isSummary(item) && forId(B)(item));
    const grid = view.host.querySelector('[role="grid"]');
    if (grid) expect(grid.getAttribute("aria-label")).toBe("Juni");
    await view.unmount();
  });

  it("A -> B -> A reloads A (cache is per calculation lifetime) and returns to the initial selection", async () => {
    const view = await loadFully(A);
    await quickPick(view.host, "20. Dezember");
    await answer(isDay);
    expect(urlsOf((item) => isDay(item) && forId(A)(item))).toHaveLength(2);

    await view.render(B);
    await answer((item) => isSummary(item) && forId(B)(item));
    await answer((item) => isDay(item) && forId(B)(item));
    expect(view.host.textContent).toContain("Wetterjahr 2010");

    await view.render(A);
    expect(view.host.textContent).toBe("Fallback");
    await answer((item) => isSummary(item) && forId(A)(item));
    expect(view.host.textContent).toContain("Wetterjahr 2008");
    await answer((item) => isDay(item) && forId(A)(item));
    expect(view.host.textContent).toContain("20. Juni 2008");
    expect(recorded.demo.at(-1)).toMatchObject({ weatherYear: 2008, capacityKwh: 8 });

    // Summary: A twice, B once. Days of A: 2 before the switch + June again; B once.
    expect(urlsOf((item) => isSummary(item) && forId(A)(item))).toHaveLength(2);
    expect(urlsOf((item) => isSummary(item) && forId(B)(item))).toHaveLength(1);
    expect(urlsOf((item) => isDay(item) && forId(A)(item))).toHaveLength(3);
    expect(urlsOf((item) => isDay(item) && forId(B)(item))).toHaveLength(1);
    // Previously cached December of A must not be shown as selected after return.
    expect(view.host.textContent).not.toContain("20. Dezember 2008");
    expectNoCrossCalculationRenders();
    await view.unmount();
  });

  it("re-rendering with the same calculationId neither resets state nor refetches", async () => {
    const view = await loadFully(A);
    await quickPick(view.host, "20. Dezember");
    await answer(isDay);
    const requests = allUrls.length;
    await view.render(A);
    expect(allUrls).toHaveLength(requests);
    expect(view.host.textContent).toContain("20. Dezember 2008");
    await view.unmount();
  });

  it("ignores a pending context response of the previous calculation", async () => {
    const view = mount(A);
    await settle();
    const lateA = pending.filter((item) => isSummary(item) && forId(A)(item));
    expect(lateA).toHaveLength(1);
    await view.render(B);
    pending.splice(pending.indexOf(lateA[0]), 1);
    lateA[0].resolve(jsonResponse(summaryBody(A)));
    await settle();
    expect(view.host.textContent).toBe("Fallback");
    expect(urlsOf((item) => isDay(item) && forId(A)(item))).toHaveLength(0);

    await answer((item) => isSummary(item) && forId(B)(item));
    expect(view.host.textContent).toContain("Wetterjahr 2010");
    await answer(isDay);
    expect(view.host.textContent).toContain("20. Juni 2010");
    expectNoCrossCalculationRenders();
    await view.unmount();
  });

  it("ignores a pending day response of the previous calculation", async () => {
    const view = mount(A);
    await settle();
    await answer((item) => isSummary(item) && forId(A)(item));
    const lateDay = pending.filter((item) => isDay(item) && forId(A)(item));
    expect(lateDay).toHaveLength(1);

    await view.render(B);
    pending.splice(pending.indexOf(lateDay[0]), 1);
    lateDay[0].resolve(jsonResponse(bodyFor(lateDay[0].url)));
    await settle();
    expect(view.host.textContent).toBe("Fallback");
    expect(recorded.demo).toHaveLength(0);

    await answer((item) => isSummary(item) && forId(B)(item));
    await answer((item) => isDay(item) && forId(B)(item));
    expect(view.host.textContent).toContain("20. Juni 2010");
    expect(recorded.demo.every((entry) => entry.weatherYear === 2010)).toBe(true);
    expectNoCrossCalculationRenders();
    await view.unmount();
  });

  it("out of order: the response of B arrives before the older response of A", async () => {
    const view = mount(A);
    await settle();
    const olderA = pending.filter((item) => isSummary(item) && forId(A)(item))[0];
    await view.render(B);
    await answer((item) => isSummary(item) && forId(B)(item));
    expect(view.host.textContent).toContain("Wetterjahr 2010");

    pending.splice(pending.indexOf(olderA), 1);
    olderA.resolve(jsonResponse(summaryBody(A)));
    await settle();
    expect(view.host.textContent).toContain("Wetterjahr 2010");
    expect(view.host.textContent).not.toContain("Wetterjahr 2008");
    await answer((item) => isDay(item) && forId(B)(item));
    expect(view.host.textContent).toContain("20. Juni 2010");
    expectNoCrossCalculationRenders();
    await view.unmount();
  });

  it("out of order A -> B -> A: the response of the first A request never wins over the second", async () => {
    const view = mount(A);
    await settle();
    const first = pending.filter((item) => isSummary(item) && forId(A)(item))[0];
    await view.render(B);
    await view.render(A);

    // The first request answers with data that differs from the current one.
    pending.splice(pending.indexOf(first), 1);
    first.resolve(jsonResponse(summaryBody(A, { technicalCapacityKwh: 99 })));
    await settle();
    expect(view.host.textContent).not.toContain("99");

    // The second A request is only started after the first one settled.
    await answer((item) => isSummary(item) && forId(A)(item));
    expect(view.host.textContent).toContain("Speicherkapazität 8 kWh");
    expect(view.host.textContent).not.toContain("99");
    await answer((item) => isSummary(item) && forId(B)(item));
    await answer(isDay);
    expect(view.host.textContent).toContain("Speicherkapazität 8 kWh");
    expect(view.host.textContent).toContain("20. Juni 2008");
    expectNoCrossCalculationRenders();
    await view.unmount();
  });

  it("rapid A -> B -> A -> B -> A: superseded queued context requests are never fetched", async () => {
    const view = mount(A);
    await settle();
    await view.render(B);
    await view.render(A);
    await view.render(B);
    await view.render(A);
    for (let round = 0; round < 8; round += 1) {
      await answer(() => true);
    }
    expect(view.host.textContent).toContain("Wetterjahr 2008");
    expect(view.host.textContent).toContain("20. Juni 2008");
    expectNoCrossCalculationRenders();
    // A: the first request was already in flight; of the two later ones only
    // the latest runs. B: the first was in flight, the second is the latest.
    expect(urlsOf((item) => isSummary(item) && forId(A)(item))).toHaveLength(2);
    expect(urlsOf((item) => isSummary(item) && forId(B)(item))).toHaveLength(2);
    await view.unmount();
  });
});

describe("StoredYearDay: unmount", () => {
  it("settles quietly when unmounted while the context request is pending", async () => {
    const view = mount(A);
    await settle();
    const open = pending.splice(0);
    expect(open.length).toBeGreaterThan(0);
    await view.unmount();
    open.forEach((item) => item.resolve(jsonResponse(bodyFor(item.url))));
    await settle();
    expect(urlsOf(isDay)).toHaveLength(0);
  });

  it("settles quietly when unmounted while a day request is pending, for success and failure", async () => {
    const ok = mount(A);
    await settle();
    await answer(isSummary);
    const heldOk = pending.splice(0);
    expect(heldOk.length).toBeGreaterThan(0);
    await ok.unmount();
    heldOk.forEach((item) => item.resolve(jsonResponse(bodyFor(item.url))));
    await settle();

    const failing = mount(B);
    await settle();
    await answer((item) => isSummary(item) && forId(B)(item));
    const heldFail = pending.splice(0);
    await failing.unmount();
    heldFail.forEach((item) => item.reject(new TypeError("Failed to fetch")));
    await settle();
    expect(recorded.demo).toHaveLength(0);
  });
});
