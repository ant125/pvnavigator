"use client";

import { useState } from "react";
import type { SpeicherInput } from "../types/speicher";
import type {
  SpeicherFieldErrorKey,
  SpeicherFieldErrors,
} from "../utils/validateInput";
import {
  DISABLED_EV_FORM_FIELDS,
  EV_FORM_COPY,
  evChargePowerOptionsForStrategy,
  EV_QUARTER_MINUTES,
  formatHeimladenMoeglich,
  homeClocksForEntry,
  homeWindowAvailability,
  isEvHomeChargePowerKw,
  mergeHomeWindow,
  overnightEndNote,
  parseEvClockTime,
  parseEvDecimalInput,
  parseEvIntegerInput,
  readEvTimeParts,
  scheduleEntryOf,
  validateHomeWindowForm,
  weekdayOwnPeriodsNote,
  type EvWindowDay,
} from "../utils/evForm";
import { PresetDropdown } from "./PresetDropdown";
import {
  FORM_ADDON_BG,
  FORM_GROUP_HEADING,
  FORM_HELP,
  FORM_LABEL,
  FORM_RADIO_LABEL,
  quantityInputProps,
  UNIT_FIELD_INPUT_CLASS,
  UNIT_FIELD_SUFFIX_CLASS,
  suppressPointerFocus,
  unitFieldControlClassName,
} from "./formStyles";

const QUARTER_MINUTE_LABELS = EV_QUARTER_MINUTES.map((minute) =>
  String(minute).padStart(2, "0")
);
const HOUR_LABELS = Array.from({ length: 24 }, (_, hour) =>
  String(hour).padStart(2, "0")
);

function homeWindowTimeClassName(hasError: boolean): string {
  return `sg-ev-time h-11 min-w-0 flex-1 appearance-none border-0 bg-transparent px-1.5 text-sm text-ink outline-none lg:h-9 disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ink/70 disabled:opacity-100 ${
    hasError ? "text-danger" : ""
  }`;
}

function homeWindowCellClassName(options: {
  header?: boolean;
  tag?: boolean;
  last?: boolean;
  flush?: boolean;
}): string {
  const { header = false, tag = false, last = false, flush = false } = options;
  const bottom = last ? "" : "border-b border-line ";
  const tone = header || tag ? FORM_ADDON_BG : "bg-field";
  const type = header
    ? "text-xs font-medium text-ink-muted"
    : "text-sm text-ink";
  const pad = flush ? "" : header ? "px-2 py-1.5" : "px-2";
  return `${bottom}min-w-0 ${tone} ${type} ${pad}`.trim();
}

function FieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-danger">
      {message}
    </p>
  );
}

function UnitField({
  id,
  label,
  unit,
  help,
  error,
  inputMode,
  value,
  onChange,
  ariaLabel,
  describedBy,
}: {
  id: string;
  label: string;
  unit: string;
  help?: string;
  error?: string;
  inputMode: "numeric" | "decimal";
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  ariaLabel?: string;
  describedBy?: string;
}) {
  const [raw, setRaw] = useState(
    value === undefined || Number.isNaN(value) ? "" : String(value)
  );
  const helpId = help ? `${id}-help` : null;
  const unitId = `${id}-unit`;
  const describedByIds = [
    unitId,
    error ? `${id}-error` : null,
    describedBy ?? null,
    helpId,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="min-w-0 space-y-1">
      <label className={FORM_LABEL} htmlFor={id}>
        {label}
      </label>
      <div className={unitFieldControlClassName(!!error)}>
        <input
          id={id}
          {...quantityInputProps(inputMode)}
          value={raw}
          onChange={(e) => {
            const next = e.target.value;
            setRaw(next);
            const parsed =
              inputMode === "numeric"
                ? parseEvIntegerInput(next)
                : parseEvDecimalInput(next);
            onChange(parsed);
          }}
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedByIds || undefined}
          className={UNIT_FIELD_INPUT_CLASS}
        />
        <span
          id={unitId}
          className={UNIT_FIELD_SUFFIX_CLASS}
        >
          {unit}
        </span>
      </div>
      <FieldError id={`${id}-error`} message={error} />
      {help ? (
        <p id={helpId ?? undefined} className={FORM_HELP}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function patchForEvEnabled(enabled: boolean): Partial<SpeicherInput> {
  return enabled
    ? { evEnabled: true, evChargingStrategy: "unmanaged" }
    : { ...DISABLED_EV_FORM_FIELDS };
}

export function EvEnableToggle({
  evEnabled,
  onChange,
}: {
  /** `null` when a saved calculation did not record the choice. */
  evEnabled: boolean | null;
  onChange: (patch: Partial<SpeicherInput>) => void;
}) {
  return (
    <fieldset className="ml-auto shrink-0 self-center">
      <legend className="sr-only">{EV_FORM_COPY.enableQuestion}</legend>
      <div className="flex items-center gap-3">
        <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
          <input
            type="radio"
            name="evEnabled"
            checked={evEnabled === false}
            onChange={() => onChange(patchForEvEnabled(false))}
            className="h-4 w-4 shrink-0 border-field-border accent-accent"
          />
          {EV_FORM_COPY.no}
        </label>
        <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
          <input
            type="radio"
            name="evEnabled"
            checked={evEnabled === true}
            onChange={() => onChange(patchForEvEnabled(true))}
            className="h-4 w-4 shrink-0 border-field-border accent-accent"
          />
          {EV_FORM_COPY.yes}
        </label>
      </div>
    </fieldset>
  );
}

type EvInputSectionProps = {
  formData: Partial<SpeicherInput>;
  fieldErrors: SpeicherFieldErrors;
  onChange: (patch: Partial<SpeicherInput>) => void;
  clearFieldError: (field: SpeicherFieldErrorKey) => void;
  /**
   * Keeps the inline error and the summary in step after a window edit.
   * `active` false removes that field from both.
   */
  syncFieldError?: (field: SpeicherFieldErrorKey, active: boolean) => void;
};

export function EvInputSection({
  formData,
  fieldErrors,
  onChange,
  clearFieldError,
  syncFieldError,
}: EvInputSectionProps) {
  const typicalHelpId = "ev-typical-km-help";
  const homeWindowHelpId = "ev-home-window-help";
  const homeWindowOvernightId = "ev-home-window-overnight-help";
  const syncWindowError = (
    field: SpeicherFieldErrorKey,
    active: boolean
  ) => {
    if (syncFieldError) {
      syncFieldError(field, active);
      return;
    }
    if (!active) clearFieldError(field);
  };

  return (
    <div className="@container min-w-0 space-y-field-group-gap">
      <div className="grid grid-cols-1 gap-3 @min-[18rem]:grid-cols-2">
        <UnitField
          id="evAnnualKm"
          label={EV_FORM_COPY.annualKmLabel}
          unit={EV_FORM_COPY.annualKmUnit}
          error={fieldErrors.evAnnualKm}
          inputMode="numeric"
          value={formData.evAnnualKm}
          onChange={(value) => {
            clearFieldError("evAnnualKm");
            onChange({ evAnnualKm: value });
          }}
        />
        <UnitField
          id="evConsumptionKwhPer100Km"
          label={EV_FORM_COPY.consumptionLabel}
          unit={EV_FORM_COPY.consumptionUnit}
          error={fieldErrors.evConsumptionKwhPer100Km}
          inputMode="decimal"
          value={formData.evConsumptionKwhPer100Km}
          onChange={(value) => {
            clearFieldError("evConsumptionKwhPer100Km");
            onChange({ evConsumptionKwhPer100Km: value });
          }}
        />
        <UnitField
          id="evUsableBatteryCapacityKwh"
          label={EV_FORM_COPY.capacityLabel}
          unit={EV_FORM_COPY.capacityUnit}
          error={fieldErrors.evUsableBatteryCapacityKwh}
          inputMode="decimal"
          value={formData.evUsableBatteryCapacityKwh}
          onChange={(value) => {
            clearFieldError("evUsableBatteryCapacityKwh");
            onChange({ evUsableBatteryCapacityKwh: value });
          }}
        />
      </div>

      <section className="space-y-3">
        <h3 className={FORM_GROUP_HEADING}>{EV_FORM_COPY.typicalHeading}</h3>
        <p id={typicalHelpId} className={FORM_HELP}>
          {EV_FORM_COPY.typicalIntro}
        </p>
        <div className="grid grid-cols-1 gap-3 @min-[18rem]:grid-cols-3">
          <UnitField
            id="evTypicalDailyKmWd"
            label={EV_FORM_COPY.typicalWdLabel}
            unit={EV_FORM_COPY.typicalKmUnit}
            error={fieldErrors.evTypicalDailyKmWd}
            inputMode="numeric"
            value={formData.evTypicalDailyKmWd}
            ariaLabel={EV_FORM_COPY.typicalWdAria}
            describedBy={typicalHelpId}
            onChange={(value) => {
              clearFieldError("evTypicalDailyKmWd");
              onChange({ evTypicalDailyKmWd: value });
            }}
          />
          <UnitField
            id="evTypicalDailyKmSa"
            label={EV_FORM_COPY.typicalSaLabel}
            unit={EV_FORM_COPY.typicalKmUnit}
            error={fieldErrors.evTypicalDailyKmSa}
            inputMode="numeric"
            value={formData.evTypicalDailyKmSa}
            ariaLabel={EV_FORM_COPY.typicalSaAria}
            describedBy={typicalHelpId}
            onChange={(value) => {
              clearFieldError("evTypicalDailyKmSa");
              onChange({ evTypicalDailyKmSa: value });
            }}
          />
          <UnitField
            id="evTypicalDailyKmSu"
            label={EV_FORM_COPY.typicalSuLabel}
            unit={EV_FORM_COPY.typicalKmUnit}
            error={fieldErrors.evTypicalDailyKmSu}
            inputMode="numeric"
            value={formData.evTypicalDailyKmSu}
            ariaLabel={EV_FORM_COPY.typicalSuAria}
            describedBy={typicalHelpId}
            onChange={(value) => {
              clearFieldError("evTypicalDailyKmSu");
              onChange({ evTypicalDailyKmSu: value });
            }}
          />
        </div>
      </section>

      <section className="space-y-3">
        <h3 className={FORM_GROUP_HEADING}>{EV_FORM_COPY.homeHeading}</h3>
        <div role="radiogroup" aria-label={EV_FORM_COPY.strategyLegend} className="flex flex-col gap-2">
          <p className={FORM_LABEL}>{EV_FORM_COPY.strategyLegend}</p>
          <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
            <input
              type="radio"
              name="evChargingStrategy"
              checked={formData.evChargingStrategy !== "pv-surplus"}
              onChange={() =>
                onChange({
                  evChargingStrategy: "unmanaged",
                  evPhaseMode: undefined,
                })
              }
              className="h-4 w-4 shrink-0 border-field-border accent-accent"
            />
            {EV_FORM_COPY.strategyStandard}
          </label>
          <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
            <input
              type="radio"
              name="evChargingStrategy"
              checked={formData.evChargingStrategy === "pv-surplus"}
              onChange={() => onChange({ evChargingStrategy: "pv-surplus" })}
              className="h-4 w-4 shrink-0 border-field-border accent-accent"
            />
            {EV_FORM_COPY.strategySurplus}
          </label>
        </div>
        {formData.evChargingStrategy === "pv-surplus" ? (
          <div role="radiogroup" aria-label={EV_FORM_COPY.phaseLegend} className="flex flex-col gap-2">
            <p className={FORM_LABEL}>{EV_FORM_COPY.phaseLegend}</p>
            {(
              [
                ["single", EV_FORM_COPY.phaseSingle],
                ["three", EV_FORM_COPY.phaseThree],
                ["automatic", EV_FORM_COPY.phaseAutomatic],
              ] as const
            ).map(([mode, label]) => (
              <label key={mode} className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
                <input
                  type="radio"
                  name="evPhaseMode"
                  checked={formData.evPhaseMode === mode}
                  onChange={() => {
                    clearFieldError("evPhaseMode");
                    onChange({ evPhaseMode: mode });
                  }}
                  className="h-4 w-4 shrink-0 border-field-border accent-accent"
                />
                {label}
              </label>
            ))}
            <FieldError id="evPhaseMode-error" message={fieldErrors.evPhaseMode} />
          </div>
        ) : null}
        <div className="min-w-0 space-y-1">
          <label className={FORM_LABEL} htmlFor="evMaxHomeChargePowerKw">
            {EV_FORM_COPY.homePowerLabel}
          </label>
          <PresetDropdown
            id="evMaxHomeChargePowerKw"
            value={formData.evMaxHomeChargePowerKw ?? ""}
            placeholder={EV_FORM_COPY.homePowerPlaceholder}
            hasError={!!fieldErrors.evMaxHomeChargePowerKw}
            describedBy={
              fieldErrors.evMaxHomeChargePowerKw
                ? "evMaxHomeChargePowerKw-error"
                : undefined
            }
            options={evChargePowerOptionsForStrategy(
              formData.evChargingStrategy,
              formData.evPhaseMode
            ).map((opt) => ({
              value: opt.kw,
              label: opt.label,
              description: opt.note,
            }))}
            onChange={(n) => {
              clearFieldError("evMaxHomeChargePowerKw");
              if (!isEvHomeChargePowerKw(n)) return;
              onChange({ evMaxHomeChargePowerKw: n });
            }}
          />
          <FieldError
            id="evMaxHomeChargePowerKw-error"
            message={fieldErrors.evMaxHomeChargePowerKw}
          />
        </div>

        <div className="min-w-0 space-y-2">
          <div role="group" aria-labelledby="ev-home-window-label" className="min-w-0 space-y-2">
            <p id="ev-home-window-label" className={FORM_LABEL}>
              {EV_FORM_COPY.scheduleLegend}
            </p>
            <div className="flex flex-col gap-2">
              <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
                <input
                  type="radio"
                  name="evHomeScheduleEntry"
                  checked={scheduleEntryOf(formData) !== "away"}
                  onChange={() => onChange({ evHomeScheduleEntry: "connected" })}
                  className="h-4 w-4 shrink-0 border-field-border accent-accent"
                />
                {EV_FORM_COPY.homeWindowLabel}
              </label>
              <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
                <input
                  type="radio"
                  name="evHomeScheduleEntry"
                  checked={scheduleEntryOf(formData) === "away"}
                  onChange={() => onChange({ evHomeScheduleEntry: "away" })}
                  className="h-4 w-4 shrink-0 border-field-border accent-accent"
                />
                {EV_FORM_COPY.awayEntryLabel}
              </label>
            </div>
          </div>
          {scheduleEntryOf(formData) === "away" ? (
            <p id="ev-home-away-assumption" className={FORM_HELP}>
              {EV_FORM_COPY.awayAssumption}
            </p>
          ) : null}
          <div
            role="table"
            aria-labelledby="ev-home-window-label"
            aria-describedby={
              scheduleEntryOf(formData) === "away"
                ? `ev-home-away-assumption ${homeWindowOvernightId} ${homeWindowHelpId}`
                : `${homeWindowOvernightId} ${homeWindowHelpId}`
            }
            className="overflow-hidden rounded-sm border border-field-border"
          >
            <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
              <div role="row" className="contents">
                <div
                  role="columnheader"
                  className={homeWindowCellClassName({ header: true, tag: true })}
                >
                  {EV_FORM_COPY.homeWindowTagLabel}
                </div>
                <div
                  role="columnheader"
                  className={`border-l border-line ${homeWindowCellClassName({ header: true })}`}
                >
                  {EV_FORM_COPY.fromLabel}
                </div>
                <div
                  role="columnheader"
                  className={`border-l border-line ${homeWindowCellClassName({ header: true })}`}
                >
                  {EV_FORM_COPY.toLabel}
                </div>
              </div>
              <HomeWindowRow
                dayKey="evHomeWindowWd"
                day="WD"
                showAssumedChargeTime={formData.evChargingStrategy !== "pv-surplus"}
                label={EV_FORM_COPY.weekdayRow}
                ariaDay={EV_FORM_COPY.weekdayAria}
                window={formData.evHomeWindowWd}
                entry={scheduleEntryOf(formData)}
                error={fieldErrors.evHomeWindowWd}
                describedBy={`${homeWindowOvernightId} ${homeWindowHelpId}`}
                onChange={onChange}
                syncFieldError={syncWindowError}
              />
              <HomeWindowRow
                dayKey="evHomeWindowSa"
                day="SA"
                showAssumedChargeTime={formData.evChargingStrategy !== "pv-surplus"}
                label={EV_FORM_COPY.saturdayRow}
                ariaDay={EV_FORM_COPY.saturdayAria}
                window={formData.evHomeWindowSa}
                entry="connected"
                error={fieldErrors.evHomeWindowSa}
                describedBy={`${homeWindowOvernightId} ${homeWindowHelpId}`}
                onChange={onChange}
                syncFieldError={syncWindowError}
              />
              <HomeWindowRow
                dayKey="evHomeWindowSu"
                day="SU"
                showAssumedChargeTime={formData.evChargingStrategy !== "pv-surplus"}
                label={EV_FORM_COPY.sundayRow}
                ariaDay={EV_FORM_COPY.sundayAria}
                window={formData.evHomeWindowSu}
                entry="connected"
                error={fieldErrors.evHomeWindowSu}
                describedBy={`${homeWindowOvernightId} ${homeWindowHelpId}`}
                onChange={onChange}
                syncFieldError={syncWindowError}
                last
              />
            </div>
          </div>
          <p id={homeWindowOvernightId} className={FORM_HELP}>
            {EV_FORM_COPY.homeWindowOvernightHelp}
          </p>
          <p id={homeWindowHelpId} className={FORM_HELP}>
            {EV_FORM_COPY.homeWindowHelp}
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3 className={FORM_GROUP_HEADING}>
            {EV_FORM_COPY.workplaceHeading}
          </h3>
          <fieldset
            aria-invalid={
              fieldErrors.evWorkplaceEnabled ? true : undefined
            }
            aria-describedby={
              fieldErrors.evWorkplaceEnabled
                ? "evWorkplaceEnabled-error"
                : undefined
            }
          >
            <legend className="sr-only">{EV_FORM_COPY.workplaceQuestion}</legend>
            <div className="flex items-center gap-3">
              <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
                <input
                  type="radio"
                  name="evWorkplaceEnabled"
                  checked={formData.evWorkplaceEnabled === false}
                  onChange={() => {
                    clearFieldError("evWorkplaceEnabled");
                    clearFieldError("evWorkplaceKwhPerMonth");
                    clearFieldError("evWorkplaceChargingDaysPerMonth");
                    onChange({
                      evWorkplaceEnabled: false,
                      evWorkplaceKwhPerMonth: undefined,
                      evWorkplaceChargingDaysPerMonth: undefined,
                    });
                  }}
                  className="h-4 w-4 shrink-0 border-field-border accent-accent"
                />
                {EV_FORM_COPY.no}
              </label>
              <label className={FORM_RADIO_LABEL} onMouseDown={suppressPointerFocus}>
                <input
                  type="radio"
                  name="evWorkplaceEnabled"
                  checked={formData.evWorkplaceEnabled === true}
                  onChange={() => {
                    clearFieldError("evWorkplaceEnabled");
                    onChange({ evWorkplaceEnabled: true });
                  }}
                  className="h-4 w-4 shrink-0 border-field-border accent-accent"
                />
                {EV_FORM_COPY.yes}
              </label>
            </div>
            <FieldError
              id="evWorkplaceEnabled-error"
              message={fieldErrors.evWorkplaceEnabled}
            />
          </fieldset>
        </div>

        {formData.evWorkplaceEnabled === true && (
          <div className="grid grid-cols-1 gap-3 @min-[18rem]:grid-cols-2">
            <UnitField
              id="evWorkplaceKwhPerMonth"
              label={EV_FORM_COPY.workplaceEnergyLabel}
              unit={EV_FORM_COPY.workplaceEnergyUnit}
              help={EV_FORM_COPY.workplaceEnergyHelp}
              error={fieldErrors.evWorkplaceKwhPerMonth}
              inputMode="decimal"
              value={formData.evWorkplaceKwhPerMonth}
              onChange={(value) => {
                clearFieldError("evWorkplaceKwhPerMonth");
                onChange({ evWorkplaceKwhPerMonth: value });
              }}
            />
            <UnitField
              id="evWorkplaceChargingDaysPerMonth"
              label={EV_FORM_COPY.workplaceDaysLabel}
              unit={EV_FORM_COPY.workplaceDaysUnit}
              help={EV_FORM_COPY.workplaceDaysHelp}
              error={fieldErrors.evWorkplaceChargingDaysPerMonth}
              inputMode="numeric"
              value={formData.evWorkplaceChargingDaysPerMonth}
              onChange={(value) => {
                clearFieldError("evWorkplaceChargingDaysPerMonth");
                onChange({ evWorkplaceChargingDaysPerMonth: value });
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}

function commitTimeParts(hour: string, minute: string): string {
  if (hour && minute) return `${hour}:${minute}`;
  if (hour) return `${hour}:`;
  if (minute) return `:${minute}`;
  return "";
}

/**
 * Hour and minute lists. Not `<input type="time">`: Chrome on macOS
 * anchors `step` to the current minute, so 14:19 offers 04/19/34/49.
 * An off-grid minute stays selected until the user picks 00, 15, 30 or 45.
 */
function QuarterHourTimeField({
  id,
  value,
  onChange,
  hourLabel,
  minuteLabel,
  invalid,
  describedBy,
  caption,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  hourLabel: string;
  minuteLabel: string;
  invalid: boolean;
  describedBy?: string;
  caption?: string;
}) {
  const parts = readEvTimeParts(value);
  const hourValue =
    parts?.hour == null ? "" : String(parts.hour).padStart(2, "0");
  const minuteValue =
    parts?.minute == null ? "" : String(parts.minute).padStart(2, "0");
  const minuteOffGrid =
    minuteValue !== "" && !QUARTER_MINUTE_LABELS.includes(minuteValue);
  const hintId = minuteOffGrid ? `${id}-minute-hint` : null;
  const describedByIds = [describedBy, hintId].filter(Boolean).join(" ");

  return (
    <div className="min-w-0">
      {caption ? (
        <p className="px-2 pt-1 text-xs text-ink-muted">{caption}</p>
      ) : null}
      <div className="flex min-w-0 items-center">
        <select
          id={id}
          value={hourValue}
          onChange={(event) =>
            onChange(commitTimeParts(event.target.value, minuteValue))
          }
          aria-label={hourLabel}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedByIds || undefined}
          className={homeWindowTimeClassName(invalid)}
        >
          <option value="">––</option>
          {HOUR_LABELS.map((hour) => (
            <option key={hour} value={hour}>
              {hour}
            </option>
          ))}
        </select>
        <span aria-hidden="true" className="text-ink-muted">
          :
        </span>
        <select
          id={`${id}-minute`}
          value={minuteValue}
          onChange={(event) =>
            onChange(commitTimeParts(hourValue, event.target.value))
          }
          aria-label={minuteLabel}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedByIds || undefined}
          className={homeWindowTimeClassName(invalid)}
        >
          <option value="">––</option>
          {QUARTER_MINUTE_LABELS.map((minute) => (
            <option key={minute} value={minute}>
              {minute}
            </option>
          ))}
          {minuteOffGrid ? (
            <option value={minuteValue}>{minuteValue}</option>
          ) : null}
        </select>
      </div>
      {hintId ? (
        <p id={hintId} className="px-1.5 pb-1 text-xs text-danger">
          {EV_FORM_COPY.offGridMinuteHint}
        </p>
      ) : null}
    </div>
  );
}

function HomeWindowRow({
  dayKey,
  day,
  label,
  ariaDay,
  window,
  entry,
  error,
  describedBy,
  onChange,
  syncFieldError,
  showAssumedChargeTime,
  last = false,
}: {
  dayKey: "evHomeWindowWd" | "evHomeWindowSa" | "evHomeWindowSu";
  day: EvWindowDay;
  label: string;
  ariaDay: string;
  window: SpeicherInput["evHomeWindowWd"];
  entry: "connected" | "away";
  error?: string;
  describedBy?: string;
  onChange: (patch: Partial<SpeicherInput>) => void;
  syncFieldError: (field: SpeicherFieldErrorKey, active: boolean) => void;
  showAssumedChargeTime: boolean;
  last?: boolean;
}) {
  const startId = `${dayKey}-start`;
  const endId = `${dayKey}-end`;
  const errorId = `${dayKey}-error`;
  const noteId = `${dayKey}-note`;
  const availability = homeWindowAvailability(window);
  const describedByIds = [describedBy, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  const updateWindow = (
    patch: Partial<NonNullable<SpeicherInput["evHomeWindowWd"]>>
  ) => {
    const next = mergeHomeWindow(window, patch);
    onChange({ [dayKey]: next });
    const valid = validateHomeWindowForm(next) === "ok";
    if (valid) syncFieldError(dayKey, false);
    else if (error) syncFieldError(dayKey, true);
  };

  const startClock =
    availability === "bounded" ? parseEvClockTime(window?.start ?? "") : null;
  const endClock =
    availability === "bounded" ? parseEvClockTime(window?.end ?? "") : null;
  const homeClocks =
    startClock && endClock
      ? homeClocksForEntry(entry, startClock, endClock)
      : null;
  const intervalNote = homeClocks
    ? formatHeimladenMoeglich(homeClocks.start, homeClocks.end)
    : null;
  const folgetagNote = homeClocks
    ? overnightEndNote(day, homeClocks.start, homeClocks.end)
    : null;
  const weekdayPeriods =
    day === "WD" && homeClocks
      ? weekdayOwnPeriodsNote(homeClocks.start, homeClocks.end)
      : null;
  const showInterval =
    weekdayPeriods == null && (entry === "away" || folgetagNote != null);

  const fromWord =
    entry === "away" ? EV_FORM_COPY.departureLabel : EV_FORM_COPY.fromLabel;
  const toWord =
    entry === "away" ? EV_FORM_COPY.returnLabel : EV_FORM_COPY.toLabel;
  const lastWithoutError = last && !error;
  const choiceLabel =
    availability === "allDay"
      ? EV_FORM_COPY.allDayOption
      : availability === "none"
        ? EV_FORM_COPY.noneDayOption
        : null;

  return (
    <div role="row" className="contents">
      <div
        role="rowheader"
        className={`flex items-center whitespace-nowrap ${homeWindowCellClassName({
          tag: true,
          last: lastWithoutError,
        })}`}
      >
        {label}
      </div>
      <div
        role="cell"
        className={`col-span-2 border-l border-line ${homeWindowCellClassName({
          last: lastWithoutError,
          flush: true,
        })}`}
      >
        <select
          id={`${dayKey}-availability`}
          value={availability}
          onChange={(event) => {
            const next = event.target.value;
            if (next === "allDay" || next === "none" || next === "bounded") {
              updateWindow({ availability: next });
            }
          }}
          aria-label={`${ariaDay} Verfügbarkeit`}
          className="h-9 w-full min-w-0 border-0 bg-transparent px-2 text-sm text-ink outline-none"
        >
          <option value="bounded">
            {entry === "away"
              ? EV_FORM_COPY.awayBoundedOption
              : EV_FORM_COPY.boundedOption}
          </option>
          <option value="allDay">{EV_FORM_COPY.allDayOption}</option>
          <option value="none">{EV_FORM_COPY.noneDayOption}</option>
        </select>
        {availability === "bounded" ? (
          <div className="grid grid-cols-2 border-t border-line">
            <div className="min-w-0 border-r border-line">
              <QuarterHourTimeField
                id={startId}
                value={window?.start ?? ""}
                onChange={(start) => updateWindow({ start })}
                hourLabel={`${ariaDay} ${fromWord} Stunde`}
                minuteLabel={`${ariaDay} ${fromWord} Minute`}
                invalid={!!error}
                describedBy={describedByIds || undefined}
                caption={entry === "away" ? fromWord : undefined}
              />
            </div>
            <div className="min-w-0">
              <QuarterHourTimeField
                id={endId}
                value={window?.end ?? ""}
                onChange={(end) => updateWindow({ end })}
                hourLabel={`${ariaDay} ${toWord} Stunde`}
                minuteLabel={`${ariaDay} ${toWord} Minute`}
                invalid={!!error}
                describedBy={describedByIds || undefined}
                caption={entry === "away" ? toWord : undefined}
              />
            </div>
          </div>
        ) : (
          <div className="border-t border-line px-2 py-1.5">
            <p className="text-sm text-ink">{choiceLabel}</p>
            {availability === "allDay" && showAssumedChargeTime ? (
              <p className="mt-1 text-sm text-ink">
                {EV_FORM_COPY.allDayAssumedCharge}
              </p>
            ) : null}
          </div>
        )}
        {weekdayPeriods ? (
          <p id={noteId} className={`${FORM_HELP} px-2 py-1`}>
            {weekdayPeriods}
          </p>
        ) : null}
        {showInterval && intervalNote ? (
          <p id={weekdayPeriods ? undefined : noteId} className={`${FORM_HELP} px-2 py-1`}>
            {intervalNote}
          </p>
        ) : null}
        {weekdayPeriods ? null : folgetagNote ? (
          <p className={`${FORM_HELP} px-2 pb-1`}>{folgetagNote}</p>
        ) : null}
      </div>
      {error ? (
        <div
          role="cell"
          className={`col-span-3 px-2 py-1 ${last ? "" : "border-b border-line"}`}
        >
          <FieldError id={errorId} message={error} />
        </div>
      ) : null}
    </div>
  );
}
