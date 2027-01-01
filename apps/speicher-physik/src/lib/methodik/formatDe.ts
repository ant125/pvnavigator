/** Display number with German separators (`1,5`, `2.000`). No model imports, usable in client components. */
export function formatDeNumber(
  value: number,
  minFractionDigits: number,
  maxFractionDigits = minFractionDigits
): string {
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: minFractionDigits,
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}
