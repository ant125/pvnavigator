import { buildAddressString } from "@geocoding/core";
import { describe, expect, it } from "vitest";

import {
  addressFromKey,
  addressKey,
  isAddressComplete,
  parseLegacyAddressQuery,
  toGeocodeQuery,
  validateStructuredAddress,
  type StructuredAddress,
} from "./addressInput";

const valid: StructuredAddress = {
  street: "Musterstraße",
  houseNumber: "12a",
  postalCode: "80331",
  city: "München",
};

describe("validateStructuredAddress", () => {
  it("accepts a normal German address and normalises whitespace", () => {
    const result = validateStructuredAddress({
      street: "  Straße   des 17. Juni ",
      houseNumber: " 12 ",
      postalCode: "10623",
      city: " Frankfurt (Oder) ",
    });
    expect(result).toEqual({
      ok: true,
      address: { street: "Straße des 17. Juni", houseNumber: "12", postalCode: "10623", city: "Frankfurt (Oder)" },
    });
  });

  it.each(["12", "12a", "12 a", "12-14", "12/1", "12a-12c", "1"])("accepts house number %s", (houseNumber) => {
    expect(validateStructuredAddress({ ...valid, houseNumber }).ok).toBe(true);
  });

  it.each(["0", "012", "12345", "a", "12ab", "12;", "1-", "", "12 - 14 - 16"])("rejects house number %j", (houseNumber) => {
    expect(validateStructuredAddress({ ...valid, houseNumber })).toEqual({ ok: false, field: "houseNumber" });
  });

  it.each(["8033", "803311", "00123", "8033a", ""])("rejects postal code %j", (postalCode) => {
    expect(validateStructuredAddress({ ...valid, postalCode })).toEqual({ ok: false, field: "postalCode" });
  });

  it.each(["M", "München1", "<script>", "x".repeat(61), "Berlin;DROP"])("rejects city %j", (city) => {
    expect(validateStructuredAddress({ ...valid, city })).toEqual({ ok: false, field: "city" });
  });

  it.each(["A", "Weg<b>", "x".repeat(101), "Straße\u0000", "{\"a\":1}", "-Weg"])("rejects street %j", (street) => {
    expect(validateStructuredAddress({ ...valid, street })).toEqual({ ok: false, field: "street" });
  });

  it("composes NFD input to NFC", () => {
    const nfd = "München";
    const result = validateStructuredAddress({ ...valid, city: nfd });
    expect(result.ok && result.address.city).toBe("München");
  });
});

describe("query and keys", () => {
  it("builds exactly the string SPEICHERGRENZE sends to Google", () => {
    expect(toGeocodeQuery(valid)).toBe(buildAddressString(valid));
    expect(toGeocodeQuery(valid)).toBe("Musterstraße 12a, 80331 München, Deutschland");
  });

  it("parses only the exact legacy single-string format", () => {
    expect(parseLegacyAddressQuery("Musterstraße 12a, 80331 München, Deutschland")).toEqual(valid);
    expect(parseLegacyAddressQuery("Brandenburger Tor")).toBeNull();
    expect(parseLegacyAddressQuery("Musterstraße 12a, 80331 München")).toBeNull();
    expect(parseLegacyAddressQuery("Musterstraße 12a, 8033 München, Deutschland")).toBeNull();
  });

  it("round-trips the address key and ignores whitespace differences", () => {
    const key = addressKey({ ...valid, street: " Musterstraße  " });
    expect(key).toBe(addressKey(valid));
    expect(addressFromKey(key)).toEqual(valid);
    expect(addressKey({ ...valid, houseNumber: "12b" })).not.toBe(key);
  });

  it("reports completeness only when all four fields have content", () => {
    expect(isAddressComplete(valid)).toBe(true);
    expect(isAddressComplete({ ...valid, city: "   " })).toBe(false);
  });
});
