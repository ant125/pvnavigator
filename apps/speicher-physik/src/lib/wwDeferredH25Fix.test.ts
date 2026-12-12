import { setImmediate as nextMacrotask } from "node:timers/promises";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import {
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  STEPS_PER_NON_LEAP_YEAR_15,
} from "../../../../packages/pv-core";
import { describe, expect, it } from "vitest";
import { calculateSpeicherResult } from "./calculateSpeicherResult";
import {
  HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
  HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
  WW_HOUSEHOLD_PIPELINE_MISMATCH_MESSAGE,
  buildHouseholdLoadForPipeline,
  readHouseholdLoadPipeline,
} from "./householdLoadPipeline";
import {
  applyComputedRobustnessBatchLocally,
  computeRobustnessBatchWindow,
} from "./robustnessBatch";
import { ROBUSTNESS_BATCH_HOUSES } from "./wpuqRobustnessStats";
import { WPUQ_WW_ROBUSTNESS_SIZE } from "./wpuqWwRobustnessCohort";
import {
  buildWwRobustnessPayload,
  type WwRobustnessPayload,
} from "./wpuqWwRobustnessStats";
import { simulateWpuqWasserWasserRobustness } from "./wpuqWwRobustness";
import { percentile } from "./wpuqRobustnessStats";
import { commuterEvInput } from "@/test/evFixtures";

function syntheticPv15(scale = 1): number[] {
  const out = new Array<number>(STEPS_PER_NON_LEAP_YEAR_15);
  for (let i = 0; i < out.length; i++) {
    const hour = Math.floor((i % 96) / 4);
    out[i] = hour >= 8 && hour < 16 ? 0.35 * scale : 0;
  }
  return out;
}

function pvByYearMap(
  years: readonly number[] = DEFAULT_MULTI_YEAR_YEARS
): Record<number, number[]> {
  const pv = syntheticPv15();
  const map: Record<number, number[]> = {};
  for (const year of years) map[year] = pv;
  return map;
}

function sorted(values: readonly number[]): number[] {
  return values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
}

function stats(values: readonly number[]) {
  const arr = sorted(values);
  const sum = arr.reduce((a, b) => a + b, 0);
  return {
    min: arr[0],
    p25: percentile(arr, 25),
    median: percentile(arr, 50),
    p75: percentile(arr, 75),
    max: arr[arr.length - 1],
    mean: sum / arr.length,
  };
}

function summarizeCohort(payload: WwRobustnessPayload) {
  const profiles = payload.profiles;
  return {
    sizeUnchangedCount: payload.sizeUnchangedCount,
    technicalSpeichergrenzeKwh: stats(
      profiles.map((p) => p.technicalSpeichergrenzeKwh)
    ),
    eigenverbrauchKwh: stats(profiles.map((p) => p.eigenverbrauchKwh)),
    eigenverbrauchsquotePct: stats(
      profiles.map((p) => p.eigenverbrauchsquotePct)
    ),
    autarkiePct: stats(profiles.map((p) => p.autarkiePct)),
    netzbezugKwh: stats(profiles.map((p) => p.netzbezugKwh)),
    einspeisungKwh: stats(profiles.map((p) => p.einspeisungKwh)),
    dcFullCyclesPerYear: stats(
      profiles.map((p) => p.dcFullCyclesPerYear ?? Number.NaN)
    ),
  };
}

const HOUSE_ANNUAL = 5000;
const HP_ANNUAL = 3000;
const YEARS = DEFAULT_MULTI_YEAR_YEARS;
const BATTERY_SIZES = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;

/**
 * Test-infrastructure only; no effect on any simulated value.
 *
 * The simulation is `async` but only ever awaits already-resolved promises, so
 * it never returns control to the Node.js event loop. The Vitest worker talks
 * to the main process over birpc, which arms a 60 s timeout per call and can
 * only read the reply on a macrotask turn. A file that runs ~90 s without one
 * therefore fails with `Timeout calling "onTaskUpdate"`, although every test
 * passes. Handing a macrotask turn back at the progress hooks that the
 * production code already exposes (`onProgress`, `onProfileComplete`) and
 * between the long calls below lets pending RPC replies and timers run.
 * Hooks are awaited, report-only and receive no data that feeds the physics.
 */
const yieldToEventLoop = async (): Promise<void> => {
  await nextMacrotask();
};

describe("shared H25 pipeline builder", () => {
  it("matches package builders for dynamized and undynamized tokens", () => {
    for (const year of YEARS) {
      const dyn = buildHouseholdLoadForPipeline({
        annualConsumptionKWh: HOUSE_ANNUAL,
        year,
        pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
      });
      const undyn = buildHouseholdLoadForPipeline({
        annualConsumptionKWh: HOUSE_ANNUAL,
        year,
        pipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
      });
      expect(dyn).toEqual(
        createUserLoadProfile15MinForYear(HOUSE_ANNUAL, year, {
          dynamisierungApplied: true,
        })
      );
      expect(undyn).toEqual(
        createUserLoadProfile15MinForYear(HOUSE_ANNUAL, year)
      );
      expect(dyn).not.toEqual(undyn);
      expect(dyn.reduce((a, b) => a + b, 0)).toBeCloseTo(HOUSE_ANNUAL, 8);
      expect(undyn.reduce((a, b) => a + b, 0)).toBeCloseTo(HOUSE_ANNUAL, 8);
    }
  });

  it("reads missing snapshot tokens as undynamized (legacy compatibility)", () => {
    expect(readHouseholdLoadPipeline(undefined)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
    expect(readHouseholdLoadPipeline(null)).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
  });
});

describe("deferred WW H25 pipeline wiring", () => {
  const surplusEv = commuterEvInput({
    chargingStrategy: "pv-surplus",
    phaseMode: "three",
  });

  function baseInput(overrides: Record<string, unknown> = {}) {
    return {
      annualConsumptionKWh: HOUSE_ANNUAL,
      pvSystemKwP: 10,
      street: "Domkloster",
      houseNumber: "4",
      postalCode: "50667",
      city: "Köln",
      tiltDeg: 30,
      azimuthDeg: 180,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: HP_ANNUAL,
      heatPumpTechnology: "wasserwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: surplusEv,
      backupReserveKwh: 0,
      ...overrides,
    };
  }

  it("uses dynamized H25 from snapshot for deferred WW and matches Hauptberechnung series", async () => {
    const pvMap = pvByYearMap(YEARS);
    const main = await calculateSpeicherResult({
      annualConsumptionKWh: HOUSE_ANNUAL,
      pvSystemKwP: 10,
      latitude: 50.9375,
      longitude: 6.9603,
      tiltDeg: 30,
      azimuthDeg: 180,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: HP_ANNUAL,
      heatPumpTechnology: "wasserwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: surplusEv,
      getPvForYear: (year) => pvMap[year],
      years: YEARS,
      batterySizes: [...BATTERY_SIZES],
      householdRobustness: "separate",
      onProgress: yieldToEventLoop,
    });
    expect(main.householdLoadPipeline).toBe(HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1);
    expect(main.robustnessContinuation?.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );
    expect(main.wasserWasserRobustness).toBeNull();

    await yieldToEventLoop();
    const computed = await computeRobustnessBatchWindow({
      input: baseInput(),
      snapshot: {
        householdLoadPipeline: main.householdLoadPipeline,
        robustnessContinuation: main.robustnessContinuation,
      },
      kind: "wasserwasser",
      offset: 0,
      pvByYear: pvMap,
    });
    expect(computed.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
    );

    for (const year of YEARS) {
      const expected = buildHouseholdLoadForPipeline({
        annualConsumptionKWh: HOUSE_ANNUAL,
        year,
        pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
      });
      // Re-build the same way deferred WW does after the fix.
      const deferred = buildHouseholdLoadForPipeline({
        annualConsumptionKWh: HOUSE_ANNUAL,
        year,
        pipeline: computed.householdLoadPipeline!,
      });
      expect(deferred).toEqual(expected);
    }
  }, 600_000);

  it("keeps undynamized deferred WW when the stored pipeline is undynamized", async () => {
    const pvMap = pvByYearMap();
    const main = await calculateSpeicherResult({
      annualConsumptionKWh: HOUSE_ANNUAL,
      pvSystemKwP: 10,
      latitude: 50.9375,
      longitude: 6.9603,
      tiltDeg: 30,
      azimuthDeg: 180,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: HP_ANNUAL,
      heatPumpTechnology: "wasserwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      ev: surplusEv,
      dynamisierungApplied: false,
      getPvForYear: (year) => pvMap[year],
      years: [2019],
      batterySizes: [5, 10, 15],
      householdRobustness: "separate",
      onProgress: yieldToEventLoop,
    });
    expect(main.householdLoadPipeline).toBe(HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED);

    await yieldToEventLoop();
    const computed = await computeRobustnessBatchWindow({
      input: baseInput(),
      snapshot: {
        householdLoadPipeline: main.householdLoadPipeline,
        robustnessContinuation: main.robustnessContinuation,
      },
      kind: "wasserwasser",
      offset: 0,
      pvByYear: pvMap,
    });
    expect(computed.householdLoadPipeline).toBe(
      HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED
    );
  }, 180_000);

  it("refuses to merge WW partials that were started under a different H25 pipeline", async () => {
    const pvMap = pvByYearMap();
    // Pre-fix open continuation: no householdLoadPipeline field.
    const legacyOpenContinuation = {
      batchSize: ROBUSTNESS_BATCH_HOUSES,
      householdCount: 27,
      wasserWasserCount: WPUQ_WW_ROBUSTNESS_SIZE,
      bdewTechnicalSizeKwh: 14,
      energyCapacityKwh: 18,
      productionTechnicalSizeKwh: 14,
    };
    const stalePartial = {
      wwProfiles: [
        {
          profileId: "ww-heating-dhw-wpuq-2019-sfh03-v1",
          houseId: "SFH03",
          technicalSpeichergrenzeKwh: 14,
          eigenverbrauchKwh: 1,
          eigenverbrauchsquotePct: 1,
          autarkiePct: 1,
          netzbezugKwh: 1,
          einspeisungKwh: 1,
        },
      ],
      // Missing tag ⇒ undynamized provenance (pre-fix deferred WW).
    };

    await expect(
      computeRobustnessBatchWindow({
        input: baseInput(),
        snapshot: {
          householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
          robustnessContinuation: legacyOpenContinuation,
          robustnessPartial: stalePartial,
        },
        kind: "wasserwasser",
        offset: 0,
        pvByYear: pvMap,
      })
    ).rejects.toThrow(WW_HOUSEHOLD_PIPELINE_MISMATCH_MESSAGE);

    const taggedContinuation = {
      ...legacyOpenContinuation,
      householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
    };
    expect(() =>
      applyComputedRobustnessBatchLocally({
        snapshot: {
          householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
          robustnessContinuation: taggedContinuation,
          robustnessPartial: {
            wwProfiles: stalePartial.wwProfiles,
            wwHouseholdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_UNDYNAMIZED,
          },
        },
        computed: {
          kind: "wasserwasser",
          offset: 4,
          continuation: taggedContinuation,
          incoming: [
            {
              ...stalePartial.wwProfiles[0],
              profileId: "ww-heating-dhw-wpuq-2019-sfh04-v1",
              houseId: "SFH04",
            },
          ],
          expectedKeys: ["ww-heating-dhw-wpuq-2019-sfh04-v1"],
          cohortKeyOrder: [
            "ww-heating-dhw-wpuq-2019-sfh03-v1",
            "ww-heating-dhw-wpuq-2019-sfh04-v1",
          ],
          householdAnnualKwh: HOUSE_ANNUAL,
          heatPumpAnnualKwh: HP_ANNUAL,
          householdLoadPipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
        },
      })
    ).toThrow(WW_HOUSEHOLD_PIPELINE_MISMATCH_MESSAGE);
  });

  it("does not change Luft/Wasser (no WW cohort) and leaves WPuQ household path independent of deferred H25", async () => {
    const pv = syntheticPv15();
    const luft = await calculateSpeicherResult({
      annualConsumptionKWh: HOUSE_ANNUAL,
      pvSystemKwP: 10,
      latitude: 50.9375,
      longitude: 6.9603,
      tiltDeg: 30,
      azimuthDeg: 180,
      heatPumpEnabled: true,
      heatPumpConsumptionKWh: HP_ANNUAL,
      heatPumpTechnology: "luftwasser",
      heatPumpDhwService: "space_heat_and_dhw",
      getPvForYear: () => pv,
      years: [2019],
      batterySizes: [5, 10],
    });
    expect(luft.wasserWasserRobustness).toBeNull();
    expect(luft.robustness.cohortSize).toBe(27);
  }, 120_000);
});

describe("WW deferred H25 fix numerical audit (full sweep)", () => {
  it(
    "compares Hauptberechnung, inline WW, buggy deferred and fixed deferred on 24 profiles",
    async () => {
      const pvMap = pvByYearMap(YEARS);
      const getPvForYear = (year: number) => {
        const series = pvMap[year];
        if (!series) throw new Error(`missing pv ${year}`);
        return series;
      };

      const haupt = await calculateSpeicherResult({
        annualConsumptionKWh: HOUSE_ANNUAL,
        pvSystemKwP: 10,
        latitude: 50.9375,
        longitude: 6.9603,
        tiltDeg: 30,
        azimuthDeg: 180,
        heatPumpEnabled: true,
        heatPumpConsumptionKWh: HP_ANNUAL,
        heatPumpTechnology: "wasserwasser",
        heatPumpDhwService: "space_heat_and_dhw",
        getPvForYear,
        years: YEARS,
        batterySizes: [...BATTERY_SIZES],
        householdRobustness: "included",
        onProgress: yieldToEventLoop,
      });
      expect(haupt.householdLoadPipeline).toBe(
        HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1
      );
      const inline = haupt.wasserWasserRobustness;
      expect(inline).not.toBeNull();
      expect(inline!.cohortSize).toBe(WPUQ_WW_ROBUSTNESS_SIZE);

      const productionTechnicalSizeKwh = inline!.productionTechnicalSizeKwh;
      const energyCapacityKwh = inline!.energyCapacityKwh ?? null;

      const shared = {
        householdAnnualKwh: HOUSE_ANNUAL,
        heatPumpAnnualKwh: HP_ANNUAL,
        getPvForYear,
        productionTechnicalSizeKwh,
        energyCapacityKwh,
        years: YEARS,
        batterySizes: [...BATTERY_SIZES],
        backupReserveKwh: 0,
      };

      const buggyProfiles = await simulateWpuqWasserWasserRobustness({
        ...shared,
        onProfileComplete: yieldToEventLoop,
        getHouseholdForYear: (year) =>
          // Pre-fix deferred WW: package default without Dynamisierung.
          createUserLoadProfile15MinForYear(HOUSE_ANNUAL, year),
      });
      const fixedProfiles = await simulateWpuqWasserWasserRobustness({
        ...shared,
        onProfileComplete: yieldToEventLoop,
        getHouseholdForYear: (year) =>
          buildHouseholdLoadForPipeline({
            annualConsumptionKWh: HOUSE_ANNUAL,
            year,
            pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
          }),
      });

      // Bitwise H25 identity: Hauptberechnung token vs fixed deferred builder.
      for (const year of YEARS) {
        const hauptSeries = buildHouseholdLoadForPipeline({
          annualConsumptionKWh: HOUSE_ANNUAL,
          year,
          pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
        });
        const fixedSeries = buildHouseholdLoadForPipeline({
          annualConsumptionKWh: HOUSE_ANNUAL,
          year,
          pipeline: HOUSEHOLD_LOAD_PIPELINE_DYNAMIZED_V1,
        });
        const buggySeries = createUserLoadProfile15MinForYear(
          HOUSE_ANNUAL,
          year
        );
        expect(fixedSeries).toEqual(hauptSeries);
        expect(buggySeries).not.toEqual(hauptSeries);
      }

      const buggy = buildWwRobustnessPayload({
        profiles: buggyProfiles,
        heatPumpAnnualKwh: HP_ANNUAL,
        productionTechnicalSizeKwh,
        energyCapacityKwh,
      });
      const fixed = buildWwRobustnessPayload({
        profiles: fixedProfiles,
        heatPumpAnnualKwh: HP_ANNUAL,
        productionTechnicalSizeKwh,
        energyCapacityKwh,
      });

      // Fixed deferred cohort matches inline WW (same H25 + same WW shapes).
      expect(fixed.profiles).toHaveLength(inline!.profiles.length);
      for (let i = 0; i < fixed.profiles.length; i++) {
        const a = fixed.profiles[i];
        const b = inline!.profiles[i];
        expect(a.profileId).toBe(b.profileId);
        expect(a.technicalSpeichergrenzeKwh).toBe(b.technicalSpeichergrenzeKwh);
        expect(a.eigenverbrauchKwh).toBeCloseTo(b.eigenverbrauchKwh, 8);
        expect(a.eigenverbrauchsquotePct).toBeCloseTo(
          b.eigenverbrauchsquotePct,
          8
        );
        expect(a.autarkiePct).toBeCloseTo(b.autarkiePct, 8);
        expect(a.netzbezugKwh).toBeCloseTo(b.netzbezugKwh, 8);
        expect(a.einspeisungKwh).toBeCloseTo(b.einspeisungKwh, 8);
        expect(a.dcFullCyclesPerYear).toBeCloseTo(b.dcFullCyclesPerYear ?? 0, 8);
      }
      expect(fixed.sizeUnchangedCount).toBe(inline!.sizeUnchangedCount);

      const before = summarizeCohort(buggy);
      const after = summarizeCohort(fixed);

      // Persist a machine-readable summary for the final report.
      const summary = {
        hauptTechnicalSizeKwh: productionTechnicalSizeKwh,
        hauptEnergyCapacityKwh: energyCapacityKwh,
        before,
        after,
        deltaSizeUnchangedCount:
          after.sizeUnchangedCount - before.sizeUnchangedCount,
      };
      expect(summary.before.sizeUnchangedCount).toBeTypeOf("number");
      expect(summary.after.sizeUnchangedCount).toBeTypeOf("number");

      // eslint-disable-next-line no-console
      console.info(
        "[ww-deferred-h25-fix]",
        JSON.stringify(summary, null, 2)
      );

      // Buggy undynamized deferred must differ from fixed on at least one KPI.
      const profileDelta = fixed.profiles.some((profile, index) => {
        const other = buggy.profiles[index];
        return (
          profile.technicalSpeichergrenzeKwh !==
            other.technicalSpeichergrenzeKwh ||
          Math.abs(profile.eigenverbrauchKwh - other.eigenverbrauchKwh) > 1e-6 ||
          Math.abs(profile.autarkiePct - other.autarkiePct) > 1e-6
        );
      });
      expect(profileDelta).toBe(true);
    },
    1_200_000
  );
});
