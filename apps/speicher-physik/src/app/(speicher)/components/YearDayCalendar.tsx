"use client";

import { useEffect, useId, useRef, useState } from "react";

import {
  STORED_DAY_QUICK_PICKS,
  YEAR_DAY_MONTH_NAMES,
  YEAR_DAY_WEEKDAY_SHORT,
  clampStoredMonth,
  formatStoredDayHeading,
  formatStoredDayLabel,
  monthGrid,
} from "@/lib/yearDayCalendar";

export function YearDayCalendar({
  year,
  month,
  selectedMonth,
  selectedDay,
  onMonth,
  onSelect,
  initiallyOpen = false,
}: {
  year: number;
  month: number;
  selectedMonth: number;
  selectedDay: number;
  onMonth: (month: number) => void;
  onSelect: (month: number, day: number) => void;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();
  const cells = monthGrid(year, month);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const choose = (nextMonth: number, nextDay: number) => {
    onSelect(nextMonth, nextDay);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="min-w-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="relative min-w-0">
          <p className="text-xs text-ink-secondary">Datum auswählen</p>
          <button
            type="button"
            className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-sm border border-line bg-surface px-3 text-sm font-medium text-ink"
            aria-expanded={open}
            aria-controls={dialogId}
            onClick={() => setOpen((current) => !current)}
          >
            {formatStoredDayLabel(selectedMonth, selectedDay)} {year}
          </button>
          {open ? (
        <div
          id={dialogId}
          role="dialog"
          aria-label={`${YEAR_DAY_MONTH_NAMES[month - 1]} ${year}`}
          className="absolute z-20 mt-1 w-80 max-w-[calc(100vw-2rem)] border border-line bg-surface p-2 shadow-sm"
        >
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-sm text-ink disabled:text-ink-muted"
              aria-label="Vorheriger Monat"
              disabled={month <= 1}
              onClick={() => onMonth(clampStoredMonth(month - 1))}
            >
              ‹
            </button>
            <select
              aria-label="Monat"
              className="h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink"
              value={month}
              onChange={(event) => onMonth(clampStoredMonth(Number(event.target.value)))}
            >
              {YEAR_DAY_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-sm text-ink disabled:text-ink-muted"
              aria-label="Nächster Monat"
              disabled={month >= 12}
              onClick={() => onMonth(clampStoredMonth(month + 1))}
            >
              ›
            </button>
          </div>
          <div className="mt-2 grid grid-cols-7" role="grid" aria-label={YEAR_DAY_MONTH_NAMES[month - 1]}>
            {YEAR_DAY_WEEKDAY_SHORT.map((name) => (
              <div
                key={name}
                className="py-1 text-center text-[11px] font-medium text-ink-muted"
                role="columnheader"
              >
                {name}
              </div>
            ))}
            {cells.map((cell, index) =>
              cell ? (
                <button
                  key={cell.day}
                  type="button"
                  role="gridcell"
                  aria-selected={selectedMonth === month && selectedDay === cell.day}
                  aria-label={formatStoredDayHeading(year, month, cell.day)}
                  onClick={() => choose(month, cell.day)}
                  className={`h-8 rounded-sm text-xs tabular-nums ${
                    selectedMonth === month && selectedDay === cell.day
                      ? "bg-ink font-semibold text-canvas"
                      : "text-ink hover:bg-surface-muted"
                  }`}
                >
                  {cell.day}
                </button>
              ) : (
                <span key={`blank-${index}`} role="gridcell" />
              ),
            )}
          </div>
          </div>
        ) : null}
        </div>
        <div className="min-w-0 sm:text-right">
          <p className="text-xs text-ink-secondary">Sommer / Winter</p>
          <div className="mt-1 inline-flex flex-wrap gap-1 sm:justify-end" role="group" aria-label="Schnellwahl">
        {STORED_DAY_QUICK_PICKS.map((pick) => {
          const pressed = selectedMonth === pick.month && selectedDay === pick.day;
          return (
            <button
              key={pick.label}
              type="button"
              aria-pressed={pressed}
              onClick={() => choose(pick.month, pick.day)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-3 text-sm ${
                pressed
                  ? "border-line-strong bg-surface font-semibold text-ink shadow-sm"
                  : "border-line bg-surface-muted text-ink-secondary"
              }`}
            >
              {pick.month === 6 ? <SeasonSun /> : <SeasonSnow />}
              {pick.label}
            </button>
          );
        })}
          </div>
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Wechseln Sie direkt zwischen einem Sommer- und einem Wintertag.
      </p>
    </div>
  );
}

function SeasonSun() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.5 6.5l1.4 1.4M16.1 16.1l1.4 1.4M17.5 6.5l-1.4 1.4M7.9 16.1l-1.4 1.4" />
      </g>
    </svg>
  );
}

function SeasonSnow() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-ink-secondary" aria-hidden="true" focusable="false">
      <path
        d="M12 4v16M6 7.5l12 9M18 7.5l-12 9M8 6l4 2 4-2M8 18l4-2 4 2M6 12h3M15 12h3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
