/**
 * Sign-aware labels for the benefit breakdown. Values are the model's
 * changes against the same PV system without storage; the label names the
 * direction, so the displayed amount never contradicts its label. The sign
 * is taken from the displayed (rounded) value: a value that rounds to zero
 * keeps the default wording.
 */
import { formatEurSigned, formatKwh } from "./format";

export type BreakdownLine = { label: string; value: string };

const roundsBelowZero = (value: number) => Math.round(value) < 0;

/** avoidedImportKwh > 0: the battery reduces grid purchase. */
export function gridImportChange(avoidedImportKwh: number): BreakdownLine {
  return roundsBelowZero(avoidedImportKwh)
    ? { label: "Mehr Netzbezug", value: formatKwh(-avoidedImportKwh) }
    : { label: "Weniger Netzbezug", value: formatKwh(avoidedImportKwh) };
}

/** avoidedImportCostEur > 0: saving on grid purchase (adds to the benefit). */
export function gridImportCost(avoidedImportCostEur: number): BreakdownLine {
  return {
    label: roundsBelowZero(avoidedImportCostEur)
      ? "Mehrkosten beim Netzbezug"
      : "Ersparnis beim Netzbezug",
    value: formatEurSigned(avoidedImportCostEur),
  };
}

/** lostExportKwh > 0: the battery reduces feed-in. */
export function feedInChange(lostExportKwh: number): BreakdownLine {
  return roundsBelowZero(lostExportKwh)
    ? { label: "Mehr Einspeisung", value: formatKwh(-lostExportKwh) }
    : { label: "Weniger Einspeisung", value: formatKwh(lostExportKwh) };
}

/** lostFeedInRevenueEur > 0: feed-in revenue forgone (reduces the benefit). */
export function feedInRevenue(lostFeedInRevenueEur: number): BreakdownLine {
  return {
    label: roundsBelowZero(lostFeedInRevenueEur)
      ? "Zusätzliche Einspeisevergütung"
      : "Entgangene Einspeisevergütung",
    value: formatEurSigned(-lostFeedInRevenueEur),
  };
}

/** Signed change of an energy flow for the annual table (− = less). */
export function formatKwhChange(changeKwh: number): string {
  const rounded = Math.round(changeKwh);
  if (rounded === 0) return formatKwh(0);
  return `${rounded > 0 ? "+" : "−"}${formatKwh(Math.abs(rounded))}`;
}
