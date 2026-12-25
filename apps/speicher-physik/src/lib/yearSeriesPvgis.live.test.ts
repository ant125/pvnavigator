/**
 * Live PVGIS integration test (moved unchanged from yearSeriesPersistence.test.ts).
 * Calls the public PVGIS API. Runs only with PVGIS_LIVE=1
 * (`npm run test:live --workspace=apps/speicher-physik`); otherwise skipped.
 * When enabled, an unavailable PVGIS service fails the test.
 * No database access: calculateSpeicherResult only fetches PVGIS and runs the
 * physics. The former local-Supabase env check was inherited from
 * yearSeriesPersistence.test.ts and is not needed here.
 */
import { describe, expect, it } from "vitest";

import { DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH } from "../../../../packages/pv-core";
import { calculateSpeicherResult } from "./calculateSpeicherResult";

const live = process.env.PVGIS_LIVE === "1";

describe.skipIf(!live)("one real PVGIS-SARAH2 weather year", () => {
  it(
    "captures the hourly year from the production PV fetch",
    async () => {
      const result = await calculateSpeicherResult({
        annualConsumptionKWh: 5000,
        pvSystemKwP: 8,
        latitude: 48.37,
        longitude: 10.9,
        tiltDeg: 30,
        azimuthDeg: 180,
        backupReserveKwh: 0,
        years: [2006],
        batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
      });
      expect(result.yearSeries?.weatherDatabase).toBe("PVGIS-SARAH2");
      expect(result.yearSeries?.weatherYear).toBe(2006);
      expect(result.yearSeries?.pvKwh).toHaveLength(35040);
      expect(result.dayProfiles.status).toBe("ready");
      if (result.dayProfiles.status !== "ready" || !result.yearSeries) return;
      const summer = result.dayProfiles.days.summer.intervals[0];
      expect(
        Object.is(result.yearSeries.pvKwh[summer.yearIndex], summer.pvKwh),
      ).toBe(true);
      expect(result.yearSeries.pvKwh.some((value) => value > 0)).toBe(true);
    },
    180_000,
  );
});
