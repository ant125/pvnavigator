import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { YearDayCalendar } from "../app/(speicher)/components/YearDayCalendar";
import {
  STORED_DAY_QUICK_PICKS,
  YEAR_DAY_MONTH_LENGTHS,
  YEAR_DAY_MONTH_NAMES,
  daysInStoredMonth,
  formatStoredDayHeading,
  isStoredDay,
  mondayIndex,
  monthGrid,
  storedSimulationDayCount,
} from "./yearDayCalendar";

describe("stored year calendar", () => {
  it("covers January through December as 365 days and skips 29 February", () => {
    expect(storedSimulationDayCount()).toBe(365);
    expect(YEAR_DAY_MONTH_LENGTHS).toEqual([
      31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ]);
    let counted = 0;
    for (let month = 1; month <= 12; month++) {
      const days = monthGrid(2006, month).filter((cell) => cell !== null);
      expect(days).toHaveLength(daysInStoredMonth(month));
      expect(days.map((cell) => cell?.day)).toEqual(
        Array.from({ length: daysInStoredMonth(month) }, (_, index) => index + 1),
      );
      counted += days.length;
    }
    expect(counted).toBe(365);
    expect(isStoredDay(2, 29)).toBe(false);
    expect(monthGrid(2012, 2).some((cell) => cell?.day === 29)).toBe(false);
  });

  it("starts weeks on Monday and uses the weather year's weekdays", () => {
    expect(mondayIndex(2006, 1, 1)).toBe(6);
    expect(formatStoredDayHeading(2006, 1, 1)).toBe("Sonntag, 1. Januar 2006");
    expect(monthGrid(2006, 1).slice(0, 6).every((cell) => cell === null)).toBe(true);
    expect(formatStoredDayHeading(2006, 6, 20)).toBe("Dienstag, 20. Juni 2006");
    expect(formatStoredDayHeading(2012, 3, 1)).toBe("Donnerstag, 1. März 2012");
    expect(formatStoredDayHeading(2012, 12, 20)).toBe("Donnerstag, 20. Dezember 2012");
    expect(STORED_DAY_QUICK_PICKS.map((pick) => pick.label)).toEqual([
      "20. Juni",
      "20. Dezember",
    ]);
  });

  it("renders one month with the selected day and the quick picks", () => {
    const closed = renderToStaticMarkup(
      <YearDayCalendar
        year={2006}
        month={6}
        selectedMonth={6}
        selectedDay={20}
        onMonth={() => undefined}
        onSelect={() => undefined}
      />,
    );
    expect(closed).toContain("Datum auswählen");
    expect(closed).toContain("20. Juni 2006");
    expect(closed).toContain("Sommer / Winter");
    expect(closed).toContain("Wechseln Sie direkt zwischen einem Sommer- und einem Wintertag.");
    expect(closed).toContain("sm:flex-row");
    expect(closed).toContain("20. Juni");
    expect(closed).toContain("20. Dezember");
    expect(closed).toContain("aria-pressed=\"true\"");
    expect(closed).not.toContain("role=\"grid\"");

    const html = renderToStaticMarkup(
      <YearDayCalendar
        year={2006}
        month={6}
        selectedMonth={6}
        selectedDay={20}
        onMonth={() => undefined}
        onSelect={() => undefined}
        initiallyOpen
      />,
    );
    expect(html).toContain("Dienstag, 20. Juni 2006");
    expect(html).not.toContain("2006-06-29");
    expect(YEAR_DAY_MONTH_NAMES[5]).toBe("Juni");
    expect(html.match(/role="gridcell"/g)).toHaveLength(monthGrid(2006, 6).length);
  });
});
