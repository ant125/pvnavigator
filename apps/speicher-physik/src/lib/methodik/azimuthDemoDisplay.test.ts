import { describe, expect, it } from "vitest";

import { toPVGISAspect } from "@/lib/toPVGISAspect";

import { azimuthDemoDisplay } from "./azimuthDemoDisplay";

describe("azimuthDemoDisplay", () => {
  it("keeps 360° visible while needle and PVGIS match North", () => {
    const values = azimuthDemoDisplay(360);
    expect(values.geographicDeg).toBe(360);
    expect(values.needleRotationDeg).toBe(0);
    expect(values.pvgisAspectDeg).toBe(-180);
    expect(values.pvgisAspectDeg).toBe(toPVGISAspect(360));
    expect(values.pvgisAspectDeg).toBe(toPVGISAspect(0));
  });

  it("passes through intermediate geographic values unchanged", () => {
    expect(azimuthDemoDisplay(0)).toEqual({
      geographicDeg: 0,
      needleRotationDeg: 0,
      pvgisAspectDeg: -180,
    });
    expect(azimuthDemoDisplay(180)).toEqual({
      geographicDeg: 180,
      needleRotationDeg: 180,
      pvgisAspectDeg: 0,
    });
  });
});
