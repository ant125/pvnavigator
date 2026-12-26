/**
 * Educational example "Was ist gespeicherter Solarstrom wert?" (landing page).
 *
 * Illustrative arithmetic for ONE kWh of surplus PV electricity, mirroring the
 * structure of the implemented benefit formula
 * (packages/energy-economics, docs/internal/speicherwert-model.md §7):
 *
 *   B_t = ΔI · p_t − ΔE · f
 *
 * ΔI: avoided grid import, ΔE: feed-in diverted from the grid. In the real
 * model both come from the simulated meter flows, which already contain all
 * storage losses; the model never applies an efficiency a second time. Here
 * the fixed `STORED_SOLAR_EFFICIENCY_PCT` stands in for those losses and is an
 * illustrative assumption, not a value of the simulation.
 *
 * Not reused from the engine on purpose: the meter ledger. Reused from it: the
 * price path p_t = p_1 · (1 + g)^(t − 1) and the customer scenario set for g
 * (`@energy-economics/core`), so compounding, year indexing and the scenarios
 * cannot drift from the product. This module is a teaching aid, not a second
 * economic engine: no battery ageing, no investment, constant feed-in; it
 * prices nothing a user saved and feeds no result.
 */
import { importPriceForOperatingYear, PRICE_GROWTH_SCENARIOS_V1 } from "@energy-economics/core";

import { PRICE_LIMITS, validatePrices } from "@/calculation/prices";

export type StoredSolarInput = {
  /** Gross variable electricity price in operating year 1 ("today"), ct/kWh. */
  purchaseCtPerKwh: number;
  /** Feed-in remuneration, ct/kWh, constant in the example. */
  feedInCtPerKwh: number;
};

/** Surplus electricity of the example: 1 kWh of energy, not 1 kWh of battery capacity. */
export const SURPLUS_KWH = 1;

/**
 * Illustrative overall storage efficiency, fixed. Not adjustable on the
 * landing page and not the efficiency of any simulated storage system.
 */
export const STORED_SOLAR_EFFICIENCY_PCT = 90;

/**
 * Defaults. 7.70 ct/kWh is a dated example (Bundesnetzagentur, EEG surplus
 * feed-in of new roof installations up to 10 kWp commissioned 1 Aug – 31 Dec
 * 2026, as of 2026-12-26), not a universal tariff. The landing page says so.
 */
export const STORED_SOLAR_DEFAULTS: StoredSolarInput = {
  purchaseCtPerKwh: 32,
  feedInCtPerKwh: 7.7,
};

export const FEED_IN_EXAMPLE_NOTE =
  "7,70 ct/kWh ist ein Beispielwert: EEG-Vergütung für Überschusseinspeisung aus Neuanlagen bis 10 kWp mit Inbetriebnahme vom 1. August bis 31. Dezember 2026 (Stand: 26.12.2026). Für Ihre Anlage kann die Vergütung abweichen.";

/** Operating years shown in the time development; year 1 is "today". */
export const TIMELINE_OPERATING_YEARS = [1, 5, 10, 15] as const;

export type GrowthOption = { id: string; pct: number; annualGrowth: number; isDefault: boolean };

/** The implemented customer scenarios (1 %, 2 % default, 3 %), ascending. */
export const GROWTH_OPTIONS: readonly GrowthOption[] = [...PRICE_GROWTH_SCENARIOS_V1]
  .sort((a, b) => a.annualGrowth - b.annualGrowth)
  .map((s) => ({ id: s.id, pct: Math.round(s.annualGrowth * 100), annualGrowth: s.annualGrowth, isDefault: s.isDefault }));

export const DEFAULT_GROWTH_PCT = GROWTH_OPTIONS.find((o) => o.isDefault)!.pct;

/** Entered form state: the two prices are text, as typed. */
export type StoredSolarFormState = { purchaseText: string; feedInText: string; growthPct: number };

export const STORED_SOLAR_INITIAL_STATE: StoredSolarFormState = {
  purchaseText: "32",
  feedInText: "7,70",
  growthPct: DEFAULT_GROWTH_PCT,
};

export type StoredSolarFormErrors = { purchase?: string; feedIn?: string };

/** Short, so the fixed note slot under a narrow field never needs more than two lines. The rules sit in the verdict slot. */
export const FIELD_ERROR = "Bitte gültigen Wert eingeben.";

/** Same acceptance rules as the calculation flow (`validatePrices`): one source of truth. */
export function parseStoredSolarForm(
  state: StoredSolarFormState,
): { ok: true; input: StoredSolarInput } | { ok: false; errors: StoredSolarFormErrors } {
  const checked = validatePrices({ importCtPerKwh: state.purchaseText, feedInCtPerKwh: state.feedInText });
  if (checked.ok) {
    return {
      ok: true,
      input: { purchaseCtPerKwh: checked.prices.importCtPerKwh, feedInCtPerKwh: checked.prices.feedInCtPerKwh },
    };
  }
  return {
    ok: false,
    errors: {
      ...(checked.errors.importCtPerKwh ? { purchase: FIELD_ERROR } : {}),
      ...(checked.errors.feedInCtPerKwh ? { feedIn: FIELD_ERROR } : {}),
    },
  };
}

export type StoredSolarResult = {
  /** Without storage: energy exported. */
  exportedKwh: number;
  /** Without storage: feed-in revenue, ct. */
  feedInRevenueCt: number;
  /** With storage: energy later available to the household after storage losses. */
  usableKwh: number;
  /** With storage: storage losses, kWh. */
  lossKwh: number;
  /** Avoided electricity purchase costs, ct. */
  avoidedCostCt: number;
  /** Foregone feed-in revenue, ct. */
  forgoneFeedInCt: number;
  /** avoidedCostCt − forgoneFeedInCt; may be zero or negative. */
  benefitCt: number;
};

/** Removes binary floating-point noise (0.9 · 32 = 28.800000000000004). */
const clean = (value: number) => Math.round(value * 1e6) / 1e6;

function assertInput(input: StoredSolarInput) {
  const { purchaseCtPerKwh: p, feedInCtPerKwh: f } = input;
  if (!Number.isFinite(p) || p <= PRICE_LIMITS.importCtPerKwh.min || p > PRICE_LIMITS.importCtPerKwh.max) {
    throw new RangeError(`purchaseCtPerKwh must be above 0 and at most ${PRICE_LIMITS.importCtPerKwh.max}`);
  }
  if (!Number.isFinite(f) || f < PRICE_LIMITS.feedInCtPerKwh.min || f > PRICE_LIMITS.feedInCtPerKwh.max) {
    throw new RangeError(`feedInCtPerKwh must be between 0 and ${PRICE_LIMITS.feedInCtPerKwh.max}`);
  }
}

/**
 * Display precision of an amount: 0.01 ct, half up. The avoided cost is rounded
 * once, before the subtraction, so the three amounts of the equation add up
 * exactly as shown (e.g. 0.9 · 32.55 = 29.295 shows as 29.30, benefit 21.60).
 */
const roundCt = (value: number) => Math.round(clean(value) * 100 + 1e-7) / 100;

const usableKwhOf = () => clean((SURPLUS_KWH * STORED_SOLAR_EFFICIENCY_PCT) / 100);

/** Today's comparison (operating year 1). The efficiency enters once, through the usable energy. */
export function storedSolarExample(input: StoredSolarInput): StoredSolarResult {
  assertInput(input);
  const usableKwh = usableKwhOf();
  const avoidedCostCt = roundCt(usableKwh * input.purchaseCtPerKwh);
  // The surplus no longer exported is the whole kWh that went into the storage.
  const forgoneFeedInCt = clean(SURPLUS_KWH * input.feedInCtPerKwh);
  return {
    exportedKwh: SURPLUS_KWH,
    feedInRevenueCt: clean(SURPLUS_KWH * input.feedInCtPerKwh),
    usableKwh,
    lossKwh: clean(SURPLUS_KWH - usableKwh),
    avoidedCostCt,
    forgoneFeedInCt,
    benefitCt: clean(avoidedCostCt - forgoneFeedInCt),
  };
}

export type StoredSolarVerdict = "better" | "equal" | "worse";

/** Direction of the financial difference, for the one-line reading hint. */
export function storedSolarVerdict(result: StoredSolarResult): StoredSolarVerdict {
  if (result.benefitCt > 0) return "better";
  if (result.benefitCt < 0) return "worse";
  return "equal";
}

export type TimelinePoint = {
  operatingYear: number;
  /** p_t, ct/kWh. */
  purchaseCtPerKwh: number;
  avoidedCostCt: number;
  forgoneFeedInCt: number;
  /** Benefit of the same 1 kWh in that operating year (not cumulative). */
  benefitCt: number;
};

function growthOption(growthPct: number): GrowthOption {
  const option = GROWTH_OPTIONS.find((o) => o.pct === growthPct);
  if (!option) throw new RangeError(`Unknown price growth scenario: ${growthPct} %`);
  return option;
}

/**
 * Benefit of the same illustrative kWh in operating years 1, 5, 10 and 15.
 * Price: p_t = p_1 · (1 + g)^(t − 1) (year 1 = today's price). Feed-in constant,
 * efficiency fixed, no battery ageing. Year 1 does not depend on g.
 */
export function storedSolarTimeline(input: StoredSolarInput, growthPct: number): TimelinePoint[] {
  assertInput(input);
  const { annualGrowth } = growthOption(growthPct);
  const usableKwh = usableKwhOf();
  const forgoneFeedInCt = clean(SURPLUS_KWH * input.feedInCtPerKwh);
  return TIMELINE_OPERATING_YEARS.map((operatingYear) => {
    const priceEur = importPriceForOperatingYear(
      { grossVariablePriceEurPerKwh: input.purchaseCtPerKwh / 100 },
      annualGrowth,
      operatingYear,
    );
    const purchaseCtPerKwh = clean(priceEur * 100);
    const avoidedCostCt = roundCt(usableKwh * purchaseCtPerKwh);
    return {
      operatingYear,
      purchaseCtPerKwh,
      avoidedCostCt,
      forgoneFeedInCt,
      benefitCt: clean(avoidedCostCt - forgoneFeedInCt),
    };
  });
}

/**
 * Bar scale over ALL scenarios, so switching the scenario never rescales the
 * bars (today's bar stays identical). Always includes zero.
 */
export function storedSolarTimelineScale(input: StoredSolarInput): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const option of GROWTH_OPTIONS) {
    for (const point of storedSolarTimeline(input, option.pct)) {
      min = Math.min(min, point.benefitCt);
      max = Math.max(max, point.benefitCt);
    }
  }
  return { min, max };
}

export const STORED_SOLAR_DISCLOSURE = "Vereinfachtes Modellbeispiel. Keine individuelle Berechnung. Ohne Investitionskosten.";
