/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { C250_CURVES, C250_INTERANNUAL } from "@/lib/methodik/c250Study";

import { MethodikCycleCurvesFigure } from "./MethodikCycleCurvesFigure";
import { MethodikInterannualFigure } from "./MethodikInterannualFigure";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function change(selector: string, value: string) {
  const element = host.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
  const proto = element instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

const details = () =>
  Object.fromEntries(
    [...host.querySelectorAll("dl > div")].map((row) => [
      row.querySelector("dt")?.textContent?.replace(/\u00a0/g, " "),
      row.querySelector("dd")?.textContent?.replace(/\u00a0/g, " "),
    ])
  );

describe("MethodikCycleCurvesFigure", () => {
  beforeEach(() => {
    act(() => root.render(<MethodikCycleCurvesFigure study={C250_CURVES} label="L" caption="C" />));
  });

  it("starts with G96 at its technical limit", () => {
    expect(details()).toEqual({
      Konfiguration: "G96",
      "Installierte PV-Leistung": "15 kWp",
      "Jährlicher Haushaltsverbrauch": "6.000 kWh",
      Wärmepumpe: "Luft/Wasser, 3.000 kWh pro Jahr",
      Elektroauto: "Heimladung mit bis zu 11 kW",
      "Technische Speichergrenze C250": "15 kWh",
      "DC-Vollzyklen pro Jahr bei 15 kWh": "250,82",
    });
  });

  it("shows the stored value of every capacity for the selected configuration", () => {
    change("select", "G51");
    const g51 = C250_CURVES.configurations.find((c) => c.id === "G51");
    C250_CURVES.capacitiesKwh.forEach((kwh, i) => {
      change("input[type=range]", String(kwh));
      expect(details()[`DC-Vollzyklen pro Jahr bei ${kwh} kWh`]).toBe(
        g51?.meanCycles[i].toFixed(2).replace(".", ",")
      );
    });
  });

  it("labels all 96 options compactly from the dataset", () => {
    const labels = [...host.querySelectorAll("option")].map((o) => o.textContent?.replace(/\u00a0/g, " "));
    expect(new Set(labels).size).toBe(96);
    for (const label of [
      "G01 · 4 kWp · 2.000 kWh",
      "G14 · 4 kWp · 6.000 kWh · WP",
      "G51 · 10 kWp · 2.000 kWh · EV",
      "G96 · 15 kWp · 6.000 kWh · WP + EV",
    ]) {
      expect(labels).toContain(label);
    }
    expect(Math.max(...labels.map((l) => l?.length ?? 0))).toBeLessThanOrEqual(36);
  });

  it("explains a configuration without a qualifying capacity instead of showing 0 kWh", () => {
    change("select", "G14");
    expect(host.querySelector("[data-selected-configuration]")?.textContent).toBe(
      "G14 · 4\u00a0kWp · 6.000\u00a0kWh · WP"
    );
    const limit = details()["Technische Speichergrenze C250"];
    const sentence =
      "Keine der untersuchten Speicherkapazitäten von 3 bis 30 kWh erreicht im Jahresmittel 250 äquivalente DC-Vollzyklen.";
    expect(limit).toBe(sentence);
    const announced = host.querySelector("[aria-live]")?.textContent?.replace(/\u00a0/g, " ");
    expect(announced).toBe(`G14 bei 15 kWh: 118,98 äquivalente DC-Vollzyklen pro Jahr. ${sentence}`);
    expect(host.textContent).not.toMatch(/(^|\D)0\u00a0kWh/);
  });
});

describe("MethodikInterannualFigure", () => {
  it("shows value and class of each weather year", () => {
    act(() => root.render(<MethodikInterannualFigure study={C250_INTERANNUAL} label="L" caption="C" />));
    change("input[type=range]", "2010");
    expect(host.querySelector("figure p.mt-3")?.textContent).toContain(
      "Wetterjahr 2010: 235,10 äquivalente DC-Vollzyklen pro Jahr, unterhalb des Schwellenwerts"
    );
    change("input[type=range]", "2020");
    expect(host.querySelector("figure p.mt-3")?.textContent).toContain("263,60");
    expect(host.querySelectorAll("tbody tr")).toHaveLength(15);
  });
});
