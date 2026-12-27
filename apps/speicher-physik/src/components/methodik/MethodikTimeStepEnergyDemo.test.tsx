/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { MethodikTimeStepEnergyDemo } from "./MethodikTimeStepEnergyDemo";
import {
  energyOfTimeStepKwh,
  formatDeNumber,
  timeStepEnergyPowerOptionsKw,
} from "@/lib/methodik/timeStepEnergy";

const equations = timeStepEnergyPowerOptionsKw().map((kw) => (
  <span key={kw} data-eq={kw}>
    {`E=${kw} kW`}
  </span>
));

describe("MethodikTimeStepEnergyDemo", () => {
  let host: HTMLDivElement;
  let root: Root;

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function mount() {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root.render(
        <MethodikTimeStepEnergyDemo
          equations={equations}
          label="Abbildung 2 – Energie innerhalb eines Zeitschritts"
          caption="Beispiel"
        />
      );
    });
    return host.querySelector("input[type=range]") as HTMLInputElement;
  }

  function setPower(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )!.set!;
    act(() => {
      setter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("starts at 4 kW with 1 kWh and a labelled 0–10 kW slider in 0.5 steps", () => {
    const input = mount();
    expect(input.min).toBe("0");
    expect(input.max).toBe("10");
    expect(input.step).toBe("0.5");
    expect(input.value).toBe("4");
    expect(host.querySelector(`label[for="${input.id}"]`)).toBeTruthy();
    expect(host.querySelector("[data-eq='4']")).toBeTruthy();
    expect(host.querySelector("svg")?.getAttribute("aria-label")).toMatch(/1 kWh/);
  });

  it("updates energy, equation and chart for every power step", () => {
    const input = mount();
    for (const kw of timeStepEnergyPowerOptionsKw()) {
      setPower(input, String(kw));
      const energy = formatDeNumber(energyOfTimeStepKwh(kw), 0, 3);
      expect(host.querySelector(`[data-eq='${kw}']`), String(kw)).toBeTruthy();
      expect(host.textContent).toContain(`E = ${energy} kWh`);
      expect(host.querySelector("[aria-live='polite']")?.textContent).toContain(`E=${kw} kW`);
    }
  });

  it("shows 0 kW as 0 kWh without a shaded rectangle", () => {
    const input = mount();
    setPower(input, "0");
    expect(host.textContent).toContain("E = 0 kWh");
    expect(host.querySelector("svg rect")).toBeNull();
  });
});
