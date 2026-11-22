/**
 * @vitest-environment jsdom
 */
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SolarConditions } from "./SolarConditions";
import { StoredYearDay } from "./StoredYearDay";
import { YearEnergyAnalysis } from "./YearEnergyAnalysis";

vi.mock("@/app/home-demo/EnergyDemo", () => ({
  default: () => <div data-energy-demo="" />,
}));

const ID = "68d070b0-9b45-488f-9d92-1522e91b6d01";
const OTHER = "79e181c1-0c56-4990-8ea3-2633f02c7e12";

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

function summaryBody() {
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
    weatherYear: 2008,
    weatherDatabase: "PVGIS-SARAH2",
    technicalCapacityKwh: 8,
    heatPumpEnabled: false,
    evEnabled: false,
    months: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, ...month })),
  };
}

function dayBody(month: number, day: number) {
  const date = `2008-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    status: "ready",
    view: "day",
    energyUnit: "kWh",
    socUnit: "fraction",
    weatherYear: 2008,
    weatherDatabase: "PVGIS-SARAH2",
    technicalCapacityKwh: 8,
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

function solarBody(month: number, day: number) {
  const date = `2008-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    status: "ready",
    view: "day",
    weatherYear: 2008,
    month,
    day,
    date,
    globalKwhM2: 1.35,
    beamKwhM2: 0.49,
    diffuseKwhM2: 0.86,
    reflectedKwhM2: 0,
    directFractionPercent: 36.6,
    daylightMeanTemperatureC: 11.9,
    maxSunElevationDeg: 20.9,
    sunElevationHours: 8,
    reconstructedHours: null,
    sunHourNote: "Anzahl lokaler Stunden mit Sonnenhöhe über 0°.",
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function bodyFor(url: string): unknown {
  const month = Number(new URL(url, "http://local").searchParams.get("month") ?? 6);
  const day = Number(new URL(url, "http://local").searchParams.get("day") ?? 20);
  if (url.includes("solar-days")) return solarBody(month, day);
  if (url.includes("view=day")) return dayBody(month, day);
  return summaryBody();
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function mount(node: React.ReactNode): { root: Root; host: HTMLDivElement } {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(<StrictMode>{node}</StrictMode>);
  });
  return { root, host };
}

async function unmount(root: Root, host: HTMLDivElement) {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  await settle();
}

beforeEach(() => {
  leaks.length = 0;
  pending.length = 0;
  process.on("unhandledRejection", onRejection);
  window.addEventListener("unhandledrejection", (event) => onRejection(event.reason));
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

describe("stored result loads without an abort overlay", () => {
  it("ignores a year-analysis response that arrives after unmount", async () => {
    const view = mount(
      <YearEnergyAnalysis calculationId={ID} headingClassName="text-sm" />,
    );
    await settle();
    expect(pending.length).toBeGreaterThan(0);
    await unmount(view.root, view.host);
    pending.splice(0).forEach((item) => item.resolve(jsonResponse(summaryBody())));
    await settle();
    expect(leaks).toEqual([]);
  });

  it("shows a real network failure and a missing year artifact", async () => {
    const failed = mount(
      <YearEnergyAnalysis calculationId={ID} headingClassName="text-sm" />,
    );
    await settle();
    pending.splice(0).forEach((item) => item.reject(new TypeError("Failed to fetch")));
    await settle();
    expect(failed.host.textContent).toContain("Die Jahresanalyse konnte nicht geladen werden.");
    await unmount(failed.root, failed.host);

    const missing = mount(
      <YearEnergyAnalysis calculationId={OTHER} headingClassName="text-sm" />,
    );
    await settle();
    pending.splice(0).forEach((item) => item.resolve(jsonResponse({ message: "no" }, 404)));
    await settle();
    expect(missing.host.textContent).toContain("keine vollständige Jahresanalyse");
    await unmount(missing.root, missing.host);

    const broken = mount(
      <YearEnergyAnalysis calculationId={ID} headingClassName="text-sm" />,
    );
    await settle();
    pending.splice(0).forEach((item) => item.resolve(new Response("{", { status: 200 })));
    await settle();
    expect(broken.host.textContent).toContain("Die Jahresanalyse konnte nicht geladen werden.");
    await unmount(broken.root, broken.host);
    expect(leaks).toEqual([]);
  });

  it("keeps only the latest day when June and December are requested before either returns", async () => {
    const view = mount(
      <StoredYearDay calculationId={ID} headingClassName="text-sm" fallback={<p>Fallback</p>} />,
    );
    await settle();
    const summary = pending.filter((item) => item.url.includes("view=summary"));
    expect(summary.length).toBe(1);
    summary.forEach((item) => item.resolve(jsonResponse(summaryBody())));
    await settle();
    expect(view.host.textContent).toContain("Datum auswählen");
    expect(view.host.textContent).toContain("20. Juni 2008");

    const quickPicks = [
      ...view.host.querySelectorAll('[aria-label="Schnellwahl"] button'),
    ];
    const winter = quickPicks.find((button) => button.textContent?.includes("20. Dezember"));
    const summer = quickPicks.find((button) => button.textContent?.includes("20. Juni"));
    await act(async () => {
      winter?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      summer?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    const startedDays = pending.filter((item) => item.url.includes("view=day")).map((item) => item.url);
    expect(startedDays).toContain(`/api/calculations/${ID}/year-series?view=day&month=6&day=20`);
    expect(startedDays.some((url) => url.includes("month=12"))).toBe(false);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const open = pending.splice(0);
      open.forEach((item) => item.resolve(jsonResponse(bodyFor(item.url))));
      await settle();
      if (view.host.textContent?.includes("Direktstrahlung")) break;
    }
    expect(view.host.textContent).toContain("20. Juni 2008");
    expect(view.host.textContent).toContain("Direktstrahlung");
    expect(view.host.textContent).toContain("36,6 %");
    await unmount(view.root, view.host);
    expect(leaks).toEqual([]);
  });

  it("shows a solar network error, a missing artifact, and ignores a late day response", async () => {
    const solar = mount(
      <SolarConditions calculationId={ID} weatherYear={2008} month={6} day={20} />,
    );
    for (let attempt = 0; attempt < 8 && pending.length === 0; attempt += 1) {
      await settle();
    }
    expect(pending.length).toBeGreaterThan(0);
    pending.splice(0).forEach((item) => item.reject(new TypeError("Failed to fetch")));
    await settle();
    expect(solar.host.textContent).toContain("konnten nicht geladen werden");
    await unmount(solar.root, solar.host);

    const absent = mount(
      <SolarConditions calculationId={ID} weatherYear={2008} month={12} day={20} />,
    );
    await settle();
    pending.splice(0).forEach((item) => item.resolve(jsonResponse({}, 404)));
    await settle();
    expect(absent.host.textContent).toContain("keine Solarbedingungen gespeichert");
    await unmount(absent.root, absent.host);

    const late = mount(
      <StoredYearDay calculationId={ID} headingClassName="text-sm" fallback={<p>Fallback</p>} />,
    );
    await settle();
    const held = pending.splice(0);
    await unmount(late.root, late.host);
    held.forEach((item) => item.resolve(jsonResponse(summaryBody())));
    await settle();
    expect(leaks).toEqual([]);
  });
});
