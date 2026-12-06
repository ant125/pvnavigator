/**
 * Static PVGIS-5.2 reference yields used on `/methodik/pv-erzeugung`.
 * Values are the Berlin-aligned annual energies from the audited query
 * (lat 48.5, lon 10.8, 10 kWp, tilt 30°, aspect 0°, loss 14 %, SARAH2).
 * The documentation page must not fetch PVGIS at runtime.
 */

export const PV_ERZEUGUNG_REFERENCE_QUERY_URL =
  "https://re.jrc.ec.europa.eu/api/v5_2/seriescalc?lat=48.5&lon=10.8&peakpower=10&angle=30&aspect=0&loss=14&outputformat=json&hourly=1&startyear=2006&endyear=2020&pvcalculation=1&pvtechchoice=crystSi&raddatabase=PVGIS-SARAH2";

export type PvErzeugungWeatherYearRow = {
  year: number;
  yieldKwh: number;
};

/** Aligned Jahreserträge in kWh (rounded display values from the audit). */
export const PV_ERZEUGUNG_WEATHER_YEARS: readonly PvErzeugungWeatherYearRow[] = [
  { year: 2006, yieldKwh: 11081.856 },
  { year: 2007, yieldKwh: 11619.615 },
  { year: 2008, yieldKwh: 11003.854 },
  { year: 2009, yieldKwh: 10544.595 },
  { year: 2010, yieldKwh: 10050.248 },
  { year: 2011, yieldKwh: 11464.711 },
  { year: 2012, yieldKwh: 11095.403 },
  { year: 2013, yieldKwh: 10053.97 },
  { year: 2014, yieldKwh: 10460.597 },
  { year: 2015, yieldKwh: 11183.828 },
  { year: 2016, yieldKwh: 10708.232 },
  { year: 2017, yieldKwh: 11207.11 },
  { year: 2018, yieldKwh: 11595.771 },
  { year: 2019, yieldKwh: 11407.197 },
  { year: 2020, yieldKwh: 11815.776 },
] as const;

export type PvErzeugungWeatherStats = {
  meanKwh: number;
  medianKwh: number;
  minKwh: number;
  maxKwh: number;
  populationStdDevKwh: number;
  coefficientOfVariationPct: number;
  specificYieldKwhPerKwp: number;
  rangeKwh: number;
  representativeYear: number;
  representativeYieldKwh: number;
  representativeDeltaKwh: number;
  representativeRelativeDeltaPct: number;
  peakPowerKwp: number;
};

function populationStdDev(values: readonly number[], mean: number): number {
  if (values.length === 0) return Number.NaN;
  const sumSq = values.reduce((sum, value) => {
    const d = value - mean;
    return sum + d * d;
  }, 0);
  return Math.sqrt(sumSq / values.length);
}

function median(values: readonly number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Same selection rule as `selectClosestPvWeatherYear` (earlier year on ties). */
export function selectClosestYieldYear(
  rows: readonly PvErzeugungWeatherYearRow[],
  meanKwh: number
): PvErzeugungWeatherYearRow | null {
  let best: { year: number; yieldKwh: number; distance: number } | null = null;
  for (const row of rows) {
    const distance = Math.abs(row.yieldKwh - meanKwh);
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && row.year < best.year)
    ) {
      best = { year: row.year, yieldKwh: row.yieldKwh, distance };
    }
  }
  return best;
}

export function computePvErzeugungWeatherStats(
  rows: readonly PvErzeugungWeatherYearRow[] = PV_ERZEUGUNG_WEATHER_YEARS,
  peakPowerKwp = 10
): PvErzeugungWeatherStats {
  const values = rows.map((row) => row.yieldKwh);
  const meanKwh = values.reduce((sum, value) => sum + value, 0) / values.length;
  const minKwh = Math.min(...values);
  const maxKwh = Math.max(...values);
  const populationStdDevKwh = populationStdDev(values, meanKwh);
  const selected = selectClosestYieldYear(rows, meanKwh);
  if (!selected) {
    throw new Error("computePvErzeugungWeatherStats: empty series");
  }
  return {
    meanKwh,
    medianKwh: median(values),
    minKwh,
    maxKwh,
    populationStdDevKwh,
    coefficientOfVariationPct: (populationStdDevKwh / meanKwh) * 100,
    specificYieldKwhPerKwp: meanKwh / peakPowerKwp,
    rangeKwh: maxKwh - minKwh,
    representativeYear: selected.year,
    representativeYieldKwh: selected.yieldKwh,
    representativeDeltaKwh: selected.yieldKwh - meanKwh,
    representativeRelativeDeltaPct:
      ((selected.yieldKwh - meanKwh) / meanKwh) * 100,
    peakPowerKwp,
  };
}

export function formatPvErzeugungNumberDe(
  value: number,
  fractionDigits: number
): string {
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}
