/**
 * Civil calendar for one stored non-leap simulation year.
 * February has 28 days because the year series uses the 365-day grid.
 * Weekdays are the historical weekdays of the weather year, Monday first.
 */

export const YEAR_DAY_MONTH_LENGTHS = [
  31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
] as const;

export const YEAR_DAY_MONTH_NAMES = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
] as const;

export const YEAR_DAY_WEEKDAY_SHORT = [
  "Mo",
  "Di",
  "Mi",
  "Do",
  "Fr",
  "Sa",
  "So",
] as const;

export const YEAR_DAY_WEEKDAY_NAMES = [
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
  "Sonntag",
] as const;

export const STORED_DAY_QUICK_PICKS = [
  { month: 6, day: 20, label: "20. Juni" },
  { month: 12, day: 20, label: "20. Dezember" },
] as const;

export function daysInStoredMonth(month: number): number {
  const length = YEAR_DAY_MONTH_LENGTHS[month - 1];
  if (length === undefined) throw new Error(`Invalid month: ${month}`);
  return length;
}

export function storedSimulationDayCount(): number {
  return YEAR_DAY_MONTH_LENGTHS.reduce((sum, length) => sum + length, 0);
}

/** 0 = Monday … 6 = Sunday, for the civil date in `year`. */
export function mondayIndex(year: number, month: number, day: number): number {
  const utc = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (utc + 6) % 7;
}

export function monthGrid(
  year: number,
  month: number,
): Array<{ day: number } | null> {
  const lead = mondayIndex(year, month, 1);
  const cells: Array<{ day: number } | null> = [];
  for (let index = 0; index < lead; index++) cells.push(null);
  const count = daysInStoredMonth(month);
  for (let day = 1; day <= count; day++) cells.push({ day });
  return cells;
}

export function clampStoredMonth(month: number): number {
  if (month < 1) return 1;
  if (month > 12) return 12;
  return month;
}

export function isStoredDay(month: number, day: number): boolean {
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1) return false;
  return day <= daysInStoredMonth(month);
}

export function formatStoredDayLabel(month: number, day: number): string {
  return `${day}. ${YEAR_DAY_MONTH_NAMES[month - 1]}`;
}

export function formatStoredDayHeading(
  year: number,
  month: number,
  day: number,
): string {
  const weekday = YEAR_DAY_WEEKDAY_NAMES[mondayIndex(year, month, day)];
  return `${weekday}, ${formatStoredDayLabel(month, day)} ${year}`;
}
