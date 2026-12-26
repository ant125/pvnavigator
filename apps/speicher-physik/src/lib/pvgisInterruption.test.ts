import { describe, expect, it } from "vitest";
import { getMethodologySourceById } from "@pv-methodology/registry";

import { PVGIS_INTERRUPTION, isPvgisInterruptionActive } from "./pvgisInterruption";

const berlin = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);

describe("PVGIS interruption window", () => {
  it("starts at 23 December 2026 00:00 and ends at 4 January 2027 00:00, Europe/Berlin", () => {
    expect(berlin(new Date(PVGIS_INTERRUPTION.startsAt))).toBe("2026-12-23 00:00");
    expect(berlin(new Date(PVGIS_INTERRUPTION.endsAt))).toBe("2027-01-04 00:00");
    // 4 January 2027 00:00 CET is 3 January 2027 23:00 UTC.
    expect(PVGIS_INTERRUPTION.endsAt).toBe("2027-01-03T23:00:00.000Z");
  });

  it("is inactive before the start and active from the first instant", () => {
    expect(isPvgisInterruptionActive(new Date("2026-12-22T22:59:59.999Z"))).toBe(false);
    expect(isPvgisInterruptionActive(new Date("2026-12-22T23:00:00.000Z"))).toBe(true);
  });

  it("is active throughout, including all of 3 January Berlin time", () => {
    for (const iso of ["2026-12-26T12:00:00Z", "2026-12-31T23:30:00Z", "2027-01-03T12:00:00Z", "2027-01-03T22:59:59.999Z"]) {
      expect(isPvgisInterruptionActive(new Date(iso))).toBe(true);
    }
  });

  it("ends exactly at 4 January 2027 00:00 Berlin time (end exclusive)", () => {
    expect(isPvgisInterruptionActive(new Date("2027-01-03T22:59:59.999Z"))).toBe(true);
    expect(isPvgisInterruptionActive(new Date("2027-01-03T23:00:00.000Z"))).toBe(false);
    expect(isPvgisInterruptionActive(new Date("2027-01-04T00:00:00+01:00"))).toBe(false);
    expect(isPvgisInterruptionActive(new Date("2027-01-04T12:00:00Z"))).toBe(false);
    expect(isPvgisInterruptionActive(new Date("2027-06-01T12:00:00Z"))).toBe(false);
  });

  it("does not depend on the process time zone: Berlin offsets are fixed in the window", () => {
    // 23:59:59 on 3 January in Berlin is still inside; 00:00:00 on 4 January is outside.
    expect(isPvgisInterruptionActive(new Date("2027-01-03T23:59:59+01:00"))).toBe(true);
    expect(isPvgisInterruptionActive(new Date("2027-01-04T00:00:00+01:00"))).toBe(false);
    // First second of 23 December in Berlin is inside; the second before is not.
    expect(isPvgisInterruptionActive(new Date("2026-12-23T00:00:00+01:00"))).toBe(true);
    expect(isPvgisInterruptionActive(new Date("2026-12-22T23:59:59+01:00"))).toBe(false);
  });

  it("treats an invalid date as outside the window", () => {
    expect(isPvgisInterruptionActive(new Date("not a date"))).toBe(false);
  });

  it("reads the clock when called without an argument", () => {
    expect(typeof isPvgisInterruptionActive()).toBe("boolean");
  });

  it("shows the German date that matches the end of the window", () => {
    const label = new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(PVGIS_INTERRUPTION.endsAt));
    expect(PVGIS_INTERRUPTION.resumesOnLabel).toBe(label);
  });

  it("takes the official link from the methodology registry", () => {
    const source = getMethodologySourceById(PVGIS_INTERRUPTION.sourceId);
    expect(source?.url).toBe(
      "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis_en",
    );
  });
});
