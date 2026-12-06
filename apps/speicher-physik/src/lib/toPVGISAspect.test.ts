import { describe, expect, it } from "vitest";

import { toPVGISAspect } from "./toPVGISAspect";

describe("toPVGISAspect", () => {
  it("maps the eight cardinal and ordinal geographic azimuths", () => {
    expect(toPVGISAspect(0)).toBe(-180);
    expect(toPVGISAspect(45)).toBe(-135);
    expect(toPVGISAspect(90)).toBe(-90);
    expect(toPVGISAspect(135)).toBe(-45);
    expect(toPVGISAspect(180)).toBe(0);
    expect(toPVGISAspect(225)).toBe(45);
    expect(toPVGISAspect(270)).toBe(90);
    expect(toPVGISAspect(315)).toBe(135);
  });

  it("normalizes angles outside 0…359 before conversion", () => {
    expect(toPVGISAspect(360)).toBe(-180);
    expect(toPVGISAspect(-90)).toBe(90);
  });

  it("maps the inclusive slider boundary 360° to the same PVGIS North as 0°", () => {
    expect(toPVGISAspect(360)).toBe(-180);
    expect(toPVGISAspect(360)).toBe(toPVGISAspect(0));
  });
});

