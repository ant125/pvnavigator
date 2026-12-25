import { buildAddressString } from "@geocoding/core";

/**
 * Structured German address for the PVSHADOW address lookup.
 * Used identically in the browser (before sending) and on the server
 * (before any external request), so both reject the same input.
 */
export type StructuredAddress = {
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
};

export type AddressField = keyof StructuredAddress;

export type AddressValidation =
  | { ok: true; address: StructuredAddress }
  | { ok: false; field: AddressField };

export const ADDRESS_FIELD_MESSAGES: Record<AddressField, string> = {
  postalCode: "Bitte geben Sie eine gültige fünfstellige Postleitzahl ein.",
  city: "Bitte geben Sie einen gültigen Ort ein.",
  street: "Bitte geben Sie eine gültige Straße ein.",
  houseNumber: "Bitte geben Sie eine gültige Hausnummer ein (z. B. 12 oder 12a).",
};

const STREET_MIN = 2;
const STREET_MAX = 100;
const CITY_MIN = 2;
const CITY_MAX = 60;
const HOUSE_NUMBER_MAX = 12;

// Letters of any script with combining marks, digits (e.g. "Straße des 17. Juni")
// and the punctuation that occurs in German street names.
const STREET_PATTERN = /^[\p{L}\p{M}0-9][\p{L}\p{M}0-9 .,'’\-/()]*$/u;
// Place names: letters, marks and punctuation such as "Frankfurt (Oder)".
const CITY_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} .'’\-/()]*$/u;
// 12, 12a, 12 a, 12-14, 12/1, 12a-12c
const HOUSE_NUMBER_PATTERN = /^[1-9][0-9]{0,3}(?: ?[a-zA-Z])?(?: ?[-/] ?[1-9][0-9]{0,3}(?: ?[a-zA-Z])?)?$/;
// German postal codes are five digits and never start with 00.
const POSTAL_CODE_PATTERN = /^(?!00)[0-9]{5}$/;

/** NFC, collapse internal whitespace, trim. */
export function normalizeAddressField(value: string): string {
  return value.normalize("NFC").replace(/\s+/gu, " ").trim();
}

/** True when every field has content, i.e. a lookup can be attempted. */
export function isAddressComplete(address: StructuredAddress): boolean {
  return (
    normalizeAddressField(address.street) !== "" &&
    normalizeAddressField(address.houseNumber) !== "" &&
    normalizeAddressField(address.postalCode) !== "" &&
    normalizeAddressField(address.city) !== ""
  );
}

export function validateStructuredAddress(address: StructuredAddress): AddressValidation {
  const normalized: StructuredAddress = {
    street: normalizeAddressField(address.street),
    houseNumber: normalizeAddressField(address.houseNumber),
    postalCode: normalizeAddressField(address.postalCode),
    city: normalizeAddressField(address.city),
  };

  if (!POSTAL_CODE_PATTERN.test(normalized.postalCode)) {
    return { ok: false, field: "postalCode" };
  }
  if (
    normalized.city.length < CITY_MIN ||
    normalized.city.length > CITY_MAX ||
    !CITY_PATTERN.test(normalized.city)
  ) {
    return { ok: false, field: "city" };
  }
  if (
    normalized.street.length < STREET_MIN ||
    normalized.street.length > STREET_MAX ||
    !STREET_PATTERN.test(normalized.street)
  ) {
    return { ok: false, field: "street" };
  }
  if (
    normalized.houseNumber.length > HOUSE_NUMBER_MAX ||
    !HOUSE_NUMBER_PATTERN.test(normalized.houseNumber)
  ) {
    return { ok: false, field: "houseNumber" };
  }
  return { ok: true, address: normalized };
}

/** The exact string format SPEICHERGRENZE and PVSHADOW send to Google. */
export function toGeocodeQuery(address: StructuredAddress): string {
  return buildAddressString(address);
}

const LEGACY_PATTERN = /^(.+) (\S+), ([0-9]{5}) (.+), Deutschland$/u;

/**
 * Parses the single-string body that the previous client version sent
 * (`buildAddressString` output). Only that exact format is accepted, so the
 * transition does not reopen free-text geocoding.
 */
export function parseLegacyAddressQuery(query: string): StructuredAddress | null {
  const match = LEGACY_PATTERN.exec(normalizeAddressField(query));
  if (!match) return null;
  return { street: match[1], houseNumber: match[2], postalCode: match[3], city: match[4] };
}

const KEY_SEPARATOR = "\u001f";

/** Stable key of the normalized address, used to discard stale results. */
export function addressKey(address: StructuredAddress): string {
  return [
    normalizeAddressField(address.street),
    normalizeAddressField(address.houseNumber),
    normalizeAddressField(address.postalCode),
    normalizeAddressField(address.city),
  ].join(KEY_SEPARATOR);
}

/** Inverse of `addressKey` (fields are already normalized). */
export function addressFromKey(key: string): StructuredAddress {
  const [street = "", houseNumber = "", postalCode = "", city = ""] = key.split(KEY_SEPARATOR);
  return { street, houseNumber, postalCode, city };
}
