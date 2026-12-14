import { describe, expect, it } from "vitest";

import {
  feedInChange,
  feedInRevenue,
  formatKwhChange,
  gridImportChange,
  gridImportCost,
} from "./labels";

const NBSP = " ";
const MINUS = "−";

describe("sign-aware breakdown labels", () => {
  it("names a reduction of grid purchase and its saving", () => {
    expect(gridImportChange(1820.4)).toEqual({ label: "Weniger Netzbezug", value: `1${" "}820${NBSP}kWh` });
    expect(gridImportCost(697.2)).toEqual({ label: "Ersparnis beim Netzbezug", value: `+697${NBSP}€` });
  });

  it("names an increase of grid purchase and its extra cost without a double negative", () => {
    expect(gridImportChange(-12.6)).toEqual({ label: "Mehr Netzbezug", value: `13${NBSP}kWh` });
    expect(gridImportCost(-4.4)).toEqual({ label: "Mehrkosten beim Netzbezug", value: `${MINUS}4${NBSP}€` });
  });

  it("names lost feed-in and forgone revenue", () => {
    expect(feedInChange(2072.1)).toEqual({ label: "Weniger Einspeisung", value: `2${" "}072${NBSP}kWh` });
    expect(feedInRevenue(165.8)).toEqual({ label: "Entgangene Einspeisevergütung", value: `${MINUS}166${NBSP}€` });
  });

  it("names additional feed-in and additional revenue", () => {
    expect(feedInChange(-3.2)).toEqual({ label: "Mehr Einspeisung", value: `3${NBSP}kWh` });
    expect(feedInRevenue(-0.6)).toEqual({ label: "Zusätzliche Einspeisevergütung", value: `+1${NBSP}€` });
  });

  it("keeps the default wording when the displayed value rounds to zero", () => {
    expect(gridImportChange(-0.4).label).toBe("Weniger Netzbezug");
    expect(feedInRevenue(-0.4)).toEqual({ label: "Entgangene Einspeisevergütung", value: `0${NBSP}€` });
  });

  it("formats signed energy changes for the annual table", () => {
    expect(formatKwhChange(-1820.4)).toBe(`${MINUS}1${" "}820${NBSP}kWh`);
    expect(formatKwhChange(3.6)).toBe(`+4${NBSP}kWh`);
    expect(formatKwhChange(0.3)).toBe(`0${NBSP}kWh`);
  });
});
