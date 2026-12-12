/**
 * @vitest-environment jsdom
 *
 * Request lifecycle of <SolarConditions>: the displayed solar day must always
 * belong to the current calculation, weather year and selected day, and a late
 * response for any earlier identity must never be shown. Every mount runs in
 * React Strict Mode. A Profiler records the DOM after every commit, so a frame
 * that briefly shows data of a previous identity is detected, not only the
 * settled result.
 */
import { Profiler, StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SolarConditions } from "./SolarConditions";

const A = "68d070b0-9b45-488f-9d92-1522e91b6d01";
const B = "79e181c1-0c56-4990-8ea3-2633f02c7e12";

/** Distinct, recognisable global radiation per calculation. */
const GLOBAL: Record<string, number> = { [A]: 1.11, [B]: 2.22 };
const LATE_GLOBAL = 9.99;
const YEAR: Record<string, number> = { [A]: 2008, [B]: 2008 };

type Props = { calculationId: string; weatherYear: number; month: number; day: number };

type Pending = {
  url: string;
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
};

const pending: Pending[] = [];
const allUrls: string[] = [];
const leaks: string[] = [];
const consoleErrors: string[] = [];
const snapshots: string[] = [];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function onRejection(reason: unknown) {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  leaks.push(`${error.name}: ${error.message}`);
}

function idOf(url: string): string {
  return /calculations\/([^/]+)\//.exec(url)?.[1] ?? "";
}

function solarBody(
  weatherYear: number,
  month: number,
  day: number,
  globalKwhM2: number,
) {
  const date = `${weatherYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    status: "ready",
    view: "day",
    weatherYear,
    month,
    day,
    date,
    globalKwhM2,
    beamKwhM2: globalKwhM2 * 0.4,
    diffuseKwhM2: globalKwhM2 * 0.6,
    reflectedKwhM2: 0,
    directFractionPercent: 40,
    daylightMeanTemperatureC: 11.9,
    maxSunElevationDeg: 20.9,
    sunElevationHours: 8,
    reconstructedHours: null,
    sunHourNote: "Anzahl lokaler Stunden mit Sonnenhöhe über 0°.",
  };
}

function bodyFor(url: string, globalKwhM2?: number, weatherYear?: number): unknown {
  const params = new URL(url, "http://local").searchParams;
  const id = idOf(url);
  return solarBody(
    weatherYear ?? YEAR[id],
    Number(params.get("month")),
    Number(params.get("day")),
    globalKwhM2 ?? GLOBAL[id],
  );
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

const forId = (id: string) => (item: { url: string }) => idOf(item.url) === id;
const forDay = (month: number, day: number) => (item: { url: string }) =>
  item.url.includes(`month=${month}&day=${day}`);
const urlsOf = (predicate: (item: { url: string }) => boolean = () => true) =>
  allUrls.filter((url) => predicate({ url }));

/** Answers every open request matching the predicate. */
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
  host: HTMLDivElement;
  render: (props: Props) => Promise<void>;
  unmount: () => Promise<void>;
};

const mounted: View[] = [];

function mount(props: Props): View {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  const draw = (next: Props) =>
    root.render(
      <StrictMode>
        <Profiler id="solar" onRender={() => snapshots.push(host.innerHTML)}>
          <SolarConditions {...next} />
        </Profiler>
      </StrictMode>,
    );
  act(() => draw(props));
  let unmounted = false;
  const view: View = {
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

const propsA: Props = { calculationId: A, weatherYear: 2008, month: 6, day: 20 };
const text = (view: View) => view.host.textContent ?? "";
const status = (view: View) =>
  view.host.querySelector("[data-solar-status]")?.getAttribute("data-solar-status");
const dateOf = (view: View) =>
  view.host.querySelector("[data-solar-date]")?.getAttribute("data-solar-date");

/** From now on, every commit is judged on its own. */
function startRecording() {
  snapshots.length = 0;
}

beforeEach(() => {
  leaks.length = 0;
  consoleErrors.length = 0;
  pending.length = 0;
  allUrls.length = 0;
  snapshots.length = 0;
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
  // runLatest keeps a module-level request tail per group; leaving a request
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

describe("SolarConditions: loading, cache, absent, error", () => {
  it("shows the loading note, then the day; Strict Mode issues one request", async () => {
    const view = mount(propsA);
    await settle();
    expect(status(view)).toBe("loading");
    expect(text(view)).toContain("Solarbedingungen werden geladen.");
    expect(urlsOf()).toEqual([`/api/calculations/${A}/solar-days?month=6&day=20`]);

    await answer(() => true);
    expect(status(view)).toBe("ready");
    expect(dateOf(view)).toBe("2008-06-20");
    expect(text(view)).toContain("1,11");
    expect(text(view)).toContain("Direktstrahlung");
    expect(urlsOf()).toHaveLength(1);
  });

  it("serves a repeated day from the cache without a request or a loading frame", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    await view.render({ ...propsA, month: 12 });
    await answer(() => true);
    expect(dateOf(view)).toBe("2008-12-20");
    const requests = allUrls.length;
    expect(requests).toBe(2);

    startRecording();
    await view.render(propsA);
    expect(dateOf(view)).toBe("2008-06-20");
    await view.render({ ...propsA, month: 12 });
    expect(dateOf(view)).toBe("2008-12-20");
    expect(allUrls).toHaveLength(requests);
    expect(pending).toHaveLength(0);
    expect(snapshots.some((html) => html.includes('data-solar-status="loading"'))).toBe(false);
  });

  it.each([404, 422])("shows the absent note for HTTP %i and requests no further day", async (code) => {
    const view = mount(propsA);
    await settle();
    await answer(() => true, () => jsonResponse({}, code));
    expect(status(view)).toBe("absent");
    expect(text(view)).toContain("keine Solarbedingungen gespeichert");

    await view.render({ ...propsA, month: 12 });
    expect(status(view)).toBe("absent");
    expect(allUrls).toHaveLength(1);
  });

  it.each([
    ["network failure", (item: Pending) => item.reject(new TypeError("Failed to fetch"))],
    ["HTTP 500", (item: Pending) => item.resolve(jsonResponse({}, 500))],
    ["invalid body", (item: Pending) => item.resolve(jsonResponse({ status: "ready" }))],
    [
      "body of another day",
      (item: Pending) => item.resolve(jsonResponse(solarBody(2008, 1, 1, 5))),
    ],
  ])("shows the error note (%s) and recovers on the next day", async (_name, fail) => {
    const view = mount(propsA);
    await settle();
    pending.splice(0).forEach(fail);
    await settle();
    expect(status(view)).toBe("error");
    expect(text(view)).toContain("konnten nicht geladen werden");

    await view.render({ ...propsA, month: 12 });
    expect(status(view)).toBe("loading");
    await answer(() => true);
    expect(status(view)).toBe("ready");
    expect(dateOf(view)).toBe("2008-12-20");
  });

  it("does not cache a failure: returning to the failed day requests it again", async () => {
    const view = mount(propsA);
    await settle();
    pending.splice(0).forEach((item) => item.reject(new TypeError("Failed to fetch")));
    await settle();
    expect(status(view)).toBe("error");

    await view.render({ ...propsA, month: 12 });
    await answer(() => true);
    expect(status(view)).toBe("ready");

    startRecording();
    await view.render(propsA);
    expect(snapshots.some((html) => html.includes('data-solar-status="error"'))).toBe(false);
    expect(urlsOf(forDay(6, 20))).toHaveLength(2);
    await answer(() => true);
    expect(dateOf(view)).toBe("2008-06-20");
  });

  it("re-rendering with identical props neither refetches nor changes the output", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    const html = view.host.innerHTML;
    await view.render({ ...propsA });
    expect(view.host.innerHTML).toBe(html);
    expect(allUrls).toHaveLength(1);
  });
});

describe("SolarConditions: identity changes", () => {
  it("calculation change: never shows the previous calculation, reloads for the new one", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    expect(text(view)).toContain("1,11");

    startRecording();
    await view.render({ ...propsA, calculationId: B });
    expect(snapshots.length).toBeGreaterThan(0);
    expect(snapshots.some((html) => html.includes("1,11"))).toBe(false);
    expect(status(view)).toBe("loading");
    expect(urlsOf(forId(B))).toEqual([`/api/calculations/${B}/solar-days?month=6&day=20`]);

    await answer(forId(B));
    expect(text(view)).toContain("2,22");
    expect(text(view)).not.toContain("1,11");
  });

  it("calculation change clears an absent or error state of the previous calculation", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true, () => jsonResponse({}, 404));
    expect(status(view)).toBe("absent");

    startRecording();
    await view.render({ ...propsA, calculationId: B });
    expect(snapshots.some((html) => html.includes('data-solar-status="absent"'))).toBe(false);
    expect(status(view)).toBe("loading");
    expect(urlsOf(forId(B))).toHaveLength(1);
    await answer(forId(B));
    expect(status(view)).toBe("ready");
  });

  it("calculation change does not reuse the cache of the previous calculation", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    await view.render({ ...propsA, calculationId: B });
    await answer(forId(B));
    expect(urlsOf(forId(B))).toHaveLength(1);
    expect(dateOf(view)).toBe("2008-06-20");
    expect(text(view)).toContain("2,22");
  });

  it("selected day change: shows loading, requests the new day, ignores nothing valid", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);

    startRecording();
    await view.render({ ...propsA, month: 12, day: 5 });
    expect(snapshots.some((html) => html.includes('data-solar-date="2008-06-20"'))).toBe(false);
    expect(status(view)).toBe("loading");
    expect(urlsOf(forDay(12, 5))).toHaveLength(1);
    await answer(() => true);
    expect(dateOf(view)).toBe("2008-12-05");
  });

  it("weather year change: loads the new year instead of waiting on data of the old one", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    expect(dateOf(view)).toBe("2008-06-20");

    startRecording();
    await view.render({ ...propsA, weatherYear: 2009 });
    expect(snapshots.some((html) => html.includes('data-solar-date="2008-06-20"'))).toBe(false);
    expect(status(view)).toBe("loading");
    // The year is not part of the URL; the day is requested again for the new year.
    expect(urlsOf(forDay(6, 20))).toHaveLength(2);
    await answer(
      () => true,
      (item) => jsonResponse(bodyFor(item.url, 3.33, 2009)),
    );
    expect(status(view)).toBe("ready");
    expect(dateOf(view)).toBe("2009-06-20");
    expect(text(view)).toContain("3,33");
  });

  it("weather year change keeps the absent state of the calculation without a request", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true, () => jsonResponse({}, 404));
    await view.render({ ...propsA, weatherYear: 2009 });
    expect(status(view)).toBe("absent");
    expect(allUrls).toHaveLength(1);
  });
});

describe("SolarConditions: stale and out-of-order responses", () => {
  it("ignores a late response and a late failure of a previous day", async () => {
    const view = mount(propsA);
    await settle();
    const first = pending.filter(forDay(6, 20))[0];
    await view.render({ ...propsA, month: 12 });
    pending.splice(pending.indexOf(first), 1);
    first.resolve(jsonResponse(bodyFor(first.url, LATE_GLOBAL)));
    await settle();
    expect(text(view)).not.toContain("9,99");
    expect(dateOf(view)).not.toBe("2008-06-20");
    expect(status(view)).toBe("loading");

    await answer(forDay(12, 20));
    expect(dateOf(view)).toBe("2008-12-20");

    // A failure of a superseded day must not turn the current day into an error.
    await view.render({ ...propsA, month: 3, day: 3 });
    const third = pending.filter(forDay(3, 3))[0];
    await view.render({ ...propsA, month: 4, day: 4 });
    pending.splice(pending.indexOf(third), 1);
    third.reject(new TypeError("Failed to fetch"));
    await settle();
    expect(status(view)).toBe("loading");
    await answer(forDay(4, 4));
    expect(dateOf(view)).toBe("2008-04-04");
  });

  it("does not cache a superseded response: returning to that day requests it again", async () => {
    const view = mount(propsA);
    await settle();
    const first = pending.filter(forDay(6, 20))[0];
    await view.render({ ...propsA, month: 12 });
    pending.splice(pending.indexOf(first), 1);
    first.resolve(jsonResponse(bodyFor(first.url)));
    await settle();
    await answer(forDay(12, 20));
    await view.render(propsA);
    expect(status(view)).toBe("loading");
    expect(urlsOf(forDay(6, 20))).toHaveLength(2);
    await answer(forDay(6, 20));
    expect(dateOf(view)).toBe("2008-06-20");
  });

  it("calculation change: late success and late failure of the previous calculation are ignored", async () => {
    const view = mount(propsA);
    await settle();
    const lateA = pending.filter(forId(A))[0];
    await view.render({ ...propsA, calculationId: B });
    pending.splice(pending.indexOf(lateA), 1);
    lateA.resolve(jsonResponse(bodyFor(lateA.url)));
    await settle();
    expect(text(view)).not.toContain("1,11");
    expect(status(view)).toBe("loading");
    await answer(forId(B));
    expect(text(view)).toContain("2,22");

    await view.render({ ...propsA, calculationId: A, month: 12 });
    const failingA = pending.filter(forId(A))[0];
    await view.render({ ...propsA, calculationId: B, month: 12 });
    pending.splice(pending.indexOf(failingA), 1);
    failingA.reject(new TypeError("Failed to fetch"));
    await settle();
    expect(status(view)).toBe("loading");
    await answer(forId(B));
    expect(text(view)).toContain("2,22");
  });

  it("response of B arrives before the older response of A", async () => {
    const view = mount(propsA);
    await settle();
    const olderA = pending.filter(forId(A))[0];
    await view.render({ ...propsA, calculationId: B });
    await answer(forId(B));
    expect(text(view)).toContain("2,22");
    pending.splice(pending.indexOf(olderA), 1);
    olderA.resolve(jsonResponse(bodyFor(olderA.url)));
    await settle();
    expect(text(view)).toContain("2,22");
    expect(text(view)).not.toContain("1,11");
  });

  it("A -> B -> A: the response of the first A request never wins over the second", async () => {
    const view = mount(propsA);
    await settle();
    const first = pending.filter(forId(A))[0];
    await view.render({ ...propsA, calculationId: B });
    await view.render(propsA);
    expect(status(view)).toBe("loading");

    pending.splice(pending.indexOf(first), 1);
    first.resolve(jsonResponse(bodyFor(first.url, LATE_GLOBAL)));
    await settle();
    expect(text(view)).not.toContain("9,99");
    expect(status(view)).toBe("loading");

    await answer(forId(A));
    expect(text(view)).toContain("1,11");
    expect(text(view)).not.toContain("9,99");
    await answer(forId(B));
    expect(text(view)).toContain("1,11");
    expect(text(view)).not.toContain("2,22");
  });

  it("A -> B -> A after loading: A is requested again and B data never appears", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    await view.render({ ...propsA, calculationId: B });
    await answer(forId(B));

    startRecording();
    await view.render(propsA);
    expect(snapshots.some((html) => html.includes("2,22"))).toBe(false);
    expect(status(view)).toBe("loading");
    await answer(forId(A));
    expect(text(view)).toContain("1,11");
    expect(urlsOf(forId(A))).toHaveLength(2);
    expect(urlsOf(forId(B))).toHaveLength(1);
  });

  it("day A -> B -> A within one calculation uses the cache for A", async () => {
    const view = mount(propsA);
    await settle();
    await answer(() => true);
    await view.render({ ...propsA, month: 12 });
    await answer(() => true);
    await view.render(propsA);
    expect(dateOf(view)).toBe("2008-06-20");
    expect(allUrls).toHaveLength(2);
  });
});

describe("SolarConditions: rapid switching and deduplication", () => {
  it("rapid day changes: only the request in flight and the latest day are fetched", async () => {
    const view = mount(propsA);
    await settle();
    for (const [month, day] of [
      [12, 20],
      [3, 5],
      [7, 7],
      [12, 20],
    ] as const) {
      await view.render({ ...propsA, month, day });
    }
    for (let round = 0; round < 6; round += 1) await answer(() => true);
    expect(urlsOf().map((url) => url.split("solar-days")[1])).toEqual([
      "?month=6&day=20",
      "?month=12&day=20",
    ]);
    expect(dateOf(view)).toBe("2008-12-20");
  });

  it("rapid A -> B -> A -> B -> A: superseded queued requests are never fetched", async () => {
    const view = mount(propsA);
    await settle();
    for (const id of [B, A, B, A]) {
      await view.render({ ...propsA, calculationId: id });
    }
    for (let round = 0; round < 6; round += 1) await answer(() => true);
    expect(text(view)).toContain("1,11");
    expect(dateOf(view)).toBe("2008-06-20");
    expect(urlsOf(forId(A))).toHaveLength(2);
    expect(urlsOf(forId(B))).toHaveLength(2);
  });

  it("overlapping calculation, day and weather year changes end on the latest identity", async () => {
    const view = mount(propsA);
    await settle();
    await view.render({ calculationId: B, weatherYear: 2008, month: 12, day: 20 });
    await view.render({ calculationId: B, weatherYear: 2009, month: 12, day: 20 });
    await view.render({ calculationId: A, weatherYear: 2009, month: 1, day: 2 });
    for (let round = 0; round < 6; round += 1) {
      await answer(
        () => true,
        (item) => jsonResponse(bodyFor(item.url, undefined, 2009)),
      );
    }
    expect(dateOf(view)).toBe("2009-01-02");
    expect(text(view)).toContain("1,11");
  });
});

describe("SolarConditions: unmount", () => {
  it("settles quietly when unmounted while a request is pending (success and failure)", async () => {
    const ok = mount(propsA);
    await settle();
    const heldOk = pending.splice(0);
    expect(heldOk.length).toBeGreaterThan(0);
    await ok.unmount();
    heldOk.forEach((item) => item.resolve(jsonResponse(bodyFor(item.url))));
    await settle();

    const failing = mount({ ...propsA, calculationId: B });
    await settle();
    const heldFail = pending.splice(0);
    expect(heldFail.length).toBeGreaterThan(0);
    await failing.unmount();
    heldFail.forEach((item) => item.reject(new TypeError("Failed to fetch")));
    await settle();
  });
});
