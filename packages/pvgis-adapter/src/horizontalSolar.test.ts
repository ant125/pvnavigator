import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  alignPvgisRowsToBerlinLocal8760,
  nonLeapCivilHourIndex,
} from "./index";
import {
  alignHorizontalSolarRows,
  buildHorizontalSolarUrl,
} from "./horizontalSolar";

function row(
  time: string,
  values: {
    beam?: number;
    diffuse?: number;
    reflected?: number;
    elevation?: number;
    temperature?: number;
    wind?: number;
    reconstructed?: number;
    omitTemperature?: boolean;
  },
) {
  return {
    time,
    ...(values.beam === undefined ? {} : { "Gb(i)": values.beam }),
    ...(values.diffuse === undefined ? {} : { "Gd(i)": values.diffuse }),
    ...(values.reflected === undefined ? {} : { "Gr(i)": values.reflected }),
    ...(values.elevation === undefined ? {} : { H_sun: values.elevation }),
    ...(values.omitTemperature ? {} : { T2m: values.temperature ?? 0 }),
    ...(values.wind === undefined ? {} : { WS10m: values.wind }),
    ...(values.reconstructed === undefined ? {} : { Int: values.reconstructed }),
  };
}

describe("buildHorizontalSolarUrl", () => {
  it("asks PVGIS 5.2 for one horizontal SARAH2 year without a PV calculation", () => {
    const url = new URL(
      buildHorizontalSolarUrl({ latitude: 48.38, longitude: 10.87, year: 2006 }),
    );
    expect(url.pathname).toBe("/api/v5_2/seriescalc");
    expect(url.searchParams.get("raddatabase")).toBe("PVGIS-SARAH2");
    expect(url.searchParams.get("pvcalculation")).toBe("0");
    expect(url.searchParams.get("angle")).toBe("0");
    expect(url.searchParams.get("aspect")).toBe("0");
    expect(url.searchParams.get("components")).toBe("1");
    expect(url.searchParams.get("startyear")).toBe("2006");
    expect(url.searchParams.get("endyear")).toBe("2006");
    expect(url.searchParams.get("outputformat")).toBe("json");
    expect(url.searchParams.get("peakpower")).toBeNull();
    expect(url.searchParams.get("pvtechchoice")).toBeNull();
    expect(url.searchParams.get("loss")).toBeNull();
  });

  it("leaves the roof seriescalc URL on pvcalculation=1 without components", () => {
    const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    expect(source).toContain('url.searchParams.set("pvcalculation", "1")');
    expect(source).not.toContain("components");
    expect(source).not.toContain("horizontalSolar");
  });
});

describe("alignHorizontalSolarRows", () => {
  it("sums irradiance on the repeated autumn hour and averages temperature", () => {
    const raw = [
      row("20181028:0000", { beam: 1000, diffuse: 100, reflected: 0, elevation: 0, temperature: 1 }),
      row("20181028:0100", { beam: 2500, diffuse: 200, reflected: 0, elevation: 0, temperature: 3 }),
      row("20181028:0200", { beam: 4000, diffuse: 0, reflected: 0, elevation: 0, temperature: 8 }),
    ];
    const aligned = alignHorizontalSolarRows(raw, {
      windPresent: false,
      reconstructedPresent: false,
    });
    const repeated = nonLeapCivilHourIndex(10, 28, 2);
    const next = nonLeapCivilHourIndex(10, 28, 3);
    expect(aligned[repeated].beamKwhM2).toBeCloseTo(3.5, 9);
    expect(aligned[repeated].diffuseKwhM2).toBeCloseTo(0.3, 9);
    expect(aligned[repeated].globalKwhM2).toBeCloseTo(3.8, 9);
    expect(aligned[repeated].temperatureC).toBeCloseTo(2, 9);
    expect(aligned[repeated].irradianceSamples).toBe(2);
    expect(aligned[next].beamKwhM2).toBeCloseTo(4, 9);
    expect(aligned[next].temperatureC).toBeCloseTo(8, 9);

    const pv = alignPvgisRowsToBerlinLocal8760(
      raw.map((sample, index) => ({
        time: sample.time,
        P: [1000, 2500, 4000][index],
      })),
    );
    expect(pv[repeated].pvKWh).toBeCloseTo(3.5, 9);
    expect(aligned[repeated].beamKwhM2).toBeCloseTo(pv[repeated].pvKWh, 9);
  });

  it("keeps the missing spring hour null instead of a zero measurement", () => {
    const raw = [
      row("20180325:0000", { beam: 1000, diffuse: 0, reflected: 0, elevation: 1, temperature: 4 }),
      row("20180325:0100", { beam: 2000, diffuse: 0, reflected: 0, elevation: 5, temperature: 6 }),
    ];
    const aligned = alignHorizontalSolarRows(raw, {
      windPresent: false,
      reconstructedPresent: false,
    });
    const missing = nonLeapCivilHourIndex(3, 25, 2);
    const before = nonLeapCivilHourIndex(3, 25, 1);
    const after = nonLeapCivilHourIndex(3, 25, 3);
    expect(aligned[missing].globalKwhM2).toBeNull();
    expect(aligned[missing].temperatureC).toBeNull();
    expect(aligned[missing].sunElevationDeg).toBeNull();
    expect(aligned[missing].irradianceSamples).toBe(0);
    expect(aligned[before].globalKwhM2).toBeCloseTo(1, 9);
    expect(aligned[after].temperatureC).toBeCloseTo(6, 9);
    const pv = alignPvgisRowsToBerlinLocal8760([
      { time: "20180325:0000", P: 1000 },
      { time: "20180325:0100", P: 2000 },
    ]);
    expect(pv[missing].pvKWh).toBe(0);
    expect(aligned[before].beamKwhM2).toBeCloseTo(pv[before].pvKWh, 9);
    expect(aligned[after].beamKwhM2).toBeCloseTo(pv[after].pvKWh, 9);
  });

  it("drops a future 29 February instead of folding it into March", () => {
    const aligned = alignHorizontalSolarRows(
      [
        row("20160229:1200", {
          beam: 5000,
          diffuse: 0,
          reflected: 0,
          elevation: 30,
          temperature: 9,
        }),
        row("20160301:0000", {
          beam: 100,
          diffuse: 0,
          reflected: 0,
          elevation: 0,
          temperature: 1,
        }),
      ],
      { windPresent: false, reconstructedPresent: false },
    );
    const marchNoon = nonLeapCivilHourIndex(3, 1, 13);
    const marchOne = nonLeapCivilHourIndex(3, 1, 1);
    expect(aligned[marchNoon].globalKwhM2).toBeNull();
    expect(aligned[marchOne].beamKwhM2).toBeCloseTo(0.1, 9);
    const retained = aligned.reduce((sum, hour) => sum + (hour.beamKwhM2 ?? 0), 0);
    expect(retained).toBeCloseTo(0.1, 9);
  });

  it("does not turn a missing temperature into zero", () => {
    const aligned = alignHorizontalSolarRows(
      [
        row("20060101:0010", {
          beam: 0,
          diffuse: 0,
          reflected: 0,
          elevation: 0,
          omitTemperature: true,
        }),
      ],
      { windPresent: false, reconstructedPresent: false },
    );
    const hour = nonLeapCivilHourIndex(1, 1, 1);
    expect(aligned[hour].globalKwhM2).toBe(0);
    expect(aligned[hour].temperatureC).toBeNull();
    expect(aligned[hour].windSpeedMs).toBeNull();
    expect(aligned[hour].reconstructed).toBeNull();
  });
});
