import { STEPS_PER_NON_LEAP_YEAR_15 } from "@pv-core/calculations";

/** Seasonal bell-shaped PV (kWh per 15 min), slightly different per year. */
export function seasonalPv(year: number, scale = 1): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < STEPS_PER_NON_LEAP_YEAR_15; i++) {
    const day = Math.floor(i / 96);
    const hour = (i % 96) / 4;
    const season = 0.55 + 0.45 * Math.cos(((day - 172) / 365) * 2 * Math.PI);
    const sun = hour > 6 && hour < 20 ? Math.sin(((hour - 6) / 14) * Math.PI) : 0;
    out[i] = scale * 1.6 * season * sun * (1 + 0.03 * ((year % 7) - 3));
  }
  return out;
}

/** Hourly PV (8760 values) with the same shape, for the PVGIS fetch seam. */
export function seasonalHourlyPv(year: number, scale = 1): number[] {
  const out = new Array<number>(8760);
  for (let h = 0; h < 8760; h++) {
    const day = Math.floor(h / 24);
    const hour = (h % 24) + 0.5;
    const season = 0.55 + 0.45 * Math.cos(((day - 172) / 365) * 2 * Math.PI);
    const sun = hour > 6 && hour < 20 ? Math.sin(((hour - 6) / 14) * Math.PI) : 0;
    out[h] = scale * 6.4 * season * sun * (1 + 0.03 * ((year % 7) - 3));
  }
  return out;
}

/** Stored SPEICHERGRENZE input shape (subset written by mapCompletedCalculation). */
export function storedInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    annualConsumptionKWh: 4500,
    pvSystemKwP: 9,
    street: "Teststraße",
    houseNumber: "1",
    postalCode: "80331",
    city: "München",
    tiltDeg: 30,
    azimuthDeg: 180,
    heatPumpEnabled: false,
    backupReserveKwh: 0,
    displayAddress: "Teststraße 1, 80331 München",
    ...overrides,
  };
}

export const EV_FIRST_INPUT = {
  enabled: true,
  annualKm: 15000,
  consumptionKwhPer100Km: 18,
  usableBatteryCapacityKwh: 60,
  typicalDailyKm: { WD: 40, SA: 20, SU: 10 },
  maxHomeChargePowerKw: 3.7,
  homeWindow: {
    WD: { kind: "bounded", start: { hour: 18, minute: 0 }, end: { hour: 16, minute: 0 } },
    SA: { kind: "bounded", start: { hour: 18, minute: 0 }, end: { hour: 16, minute: 0 } },
    SU: { kind: "bounded", start: { hour: 18, minute: 0 }, end: { hour: 16, minute: 0 } },
  },
  workplace: { enabled: false },
  chargingStrategy: "pv-surplus",
  reserveKwh: 10,
};

export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
