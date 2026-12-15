/**
 * Display-only German number formatting, same rules as SPEICHERGRENZE
 * (apps/speicher-physik/src/lib/formatQuantityDe.ts): U+202F groups from four
 * integer digits, comma decimals, U+00A0 before the unit. Copied, not
 * imported: apps do not import each other.
 */

const NARROW_NO_BREAK_SPACE = " ";
const NO_BREAK_SPACE = " ";
const MINUS = "−";

function groupIntegerDigits(intRaw: string): string {
  if (intRaw.length < 4) return intRaw;
  return intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NO_BREAK_SPACE);
}

/** German quantity with a fixed number of fraction digits; minus as U+2212. */
export function formatNumberDe(value: number, fractionDigits = 0): string {
  if (!Number.isFinite(value)) return "—";
  const fixed = Math.abs(value).toFixed(fractionDigits);
  const [intRaw, frac] = fixed.split(".");
  const body = frac ? `${groupIntegerDigits(intRaw)},${frac}` : groupIntegerDigits(intRaw);
  const isZero = Number(fixed) === 0;
  return value < 0 && !isZero ? `${MINUS}${body}` : body;
}

export function formatWithUnit(value: number, unit: string, fractionDigits = 0): string {
  return `${formatNumberDe(value, fractionDigits)}${NO_BREAK_SPACE}${unit}`;
}

/** Whole euros, e.g. "5 311 €". */
export function formatEur(value: number): string {
  return formatWithUnit(value, "€", 0);
}

/** Signed whole euros for breakdown rows, e.g. "+3 214 €" / "−412 €". */
export function formatEurSigned(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return formatEur(0);
  return `${rounded > 0 ? "+" : ""}${formatEur(rounded)}`;
}

export function formatCt(value: number): string {
  return formatWithUnit(value, "ct/kWh", 1);
}

export function formatKwh(value: number, fractionDigits = 0): string {
  return formatWithUnit(value, "kWh", fractionDigits);
}

export function formatPct(value: number, fractionDigits = 0): string {
  return formatWithUnit(value, "%", fractionDigits);
}

/** Ascending operating years as German ranges, e.g. [3, 5, 6, 7] → "3, 5–7". */
export function formatYearRanges(years: readonly number[]): string {
  const parts: string[] = [];
  let start = 0;
  for (let i = 1; i <= years.length; i += 1) {
    if (i === years.length || years[i] !== years[i - 1] + 1) {
      parts.push(i - 1 === start ? `${years[start]}` : `${years[start]}–${years[i - 1]}`);
      start = i;
    }
  }
  return parts.join(", ");
}

export function azimuthLabelDe(azimuthDeg: number): string {
  const labels: Record<number, string> = {
    0: "Nord",
    45: "Nordost",
    90: "Ost",
    135: "Südost",
    180: "Süd",
    225: "Südwest",
    270: "West",
    315: "Nordwest",
  };
  return labels[azimuthDeg] ?? `${formatNumberDe(azimuthDeg)}°`;
}
