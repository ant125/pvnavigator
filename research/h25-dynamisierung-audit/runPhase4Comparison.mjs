/**
 * Phase 4 comparison. Real PVGIS-SARAH2 for Köln, 2006–2020.
 * Does not change production defaults. Writes phase4-comparison.json.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "../..");

const LAT = 50.9375;
const LON = 6.9603;
const TILT = 30;
const HOUSE = 5000;
const HP_KWH = 3000;

function sum(values) {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function selectClosestPvWeatherYear(years, averagePvYieldKwh) {
  let best = null;
  for (const row of years) {
    const distance = Math.abs(row.pvYieldKwh - averagePvYieldKwh);
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && row.year < best.year)
    ) {
      best = { year: row.year, distance };
    }
  }
  return best?.year ?? null;
}

function dayEnergy(series, start) {
  return sum(series.slice(start, start + 96));
}

async function main() {
  const { loadPVGISHourlyProfilesByYear, expandAlignedPvgisHourlyToQuarterHours } =
    await import(pathToFileURL(path.join(REPO, "packages/pvgis-adapter/src/index.ts")).href);
  const {
    DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
    DEFAULT_MULTI_YEAR_YEARS,
    TIME_STEP_HOURS_15,
    nonLeapQuarterHourDayStart,
    runPhysicalKernel,
  } = await import(pathToFileURL(path.join(REPO, "packages/pv-core/src/index.ts")).href);
  const { createUserLoadProfile15MinForYear } = await import(
    pathToFileURL(path.join(REPO, "packages/bdew-profile/src/index.ts")).href
  );
  const { createHeatPumpProfile15Min } = await import(
    pathToFileURL(path.join(REPO, "packages/heatpump-profile/src/index.ts")).href
  );
  const { createEvProfile, evClock, evWindowBounded } = await import(
    pathToFileURL(path.join(REPO, "packages/ev-profile/src/index.ts")).href
  );
  const { toPVGISAspect } = await import(
    pathToFileURL(path.join(REPO, "apps/speicher-physik/src/lib/toPVGISAspect.ts")).href
  );
  const { buildSpeicherChartData } = await import(
    pathToFileURL(path.join(REPO, "apps/speicher-physik/src/lib/speicherChartData.ts")).href
  );
  const { deriveRecommendedTechnicalSize } = await import(
    pathToFileURL(path.join(REPO, "apps/speicher-physik/src/lib/speicherRecommendation.ts")).href
  );

  const years = [...DEFAULT_MULTI_YEAR_YEARS];
  const aspectSouth = toPVGISAspect(180);
  console.log("Fetching PVGIS-SARAH2 Köln 10 kWp Süd 2006–2020…");
  const hourly = await loadPVGISHourlyProfilesByYear({
    latitude: LAT,
    longitude: LON,
    systemSizeKwP: 10,
    tiltDeg: TILT,
    azimuthDeg: aspectSouth,
    startYear: 2006,
    endYear: 2020,
  });
  const pvByYear = {};
  for (const year of years) {
    pvByYear[year] = expandAlignedPvgisHourlyToQuarterHours(hourly[year]);
    if (pvByYear[year].length !== 35040) {
      throw new Error(`PV length ${pvByYear[year].length} for ${year}`);
    }
  }

  console.log("Fetching two-surface PVGIS (6 kWp Süd + 4 kWp Ost)…");
  const eastHourly = await loadPVGISHourlyProfilesByYear({
    latitude: LAT,
    longitude: LON,
    systemSizeKwP: 4,
    tiltDeg: TILT,
    azimuthDeg: toPVGISAspect(90),
    startYear: 2006,
    endYear: 2020,
  });
  const south6 = await loadPVGISHourlyProfilesByYear({
    latitude: LAT,
    longitude: LON,
    systemSizeKwP: 6,
    tiltDeg: TILT,
    azimuthDeg: aspectSouth,
    startYear: 2006,
    endYear: 2020,
  });
  const multiPv = {};
  for (const year of years) {
    const combinedHourly = south6[year].map((value, index) => value + eastHourly[year][index]);
    multiPv[year] = expandAlignedPvgisHourlyToQuarterHours(combinedHourly);
  }

  const heatPump = createHeatPumpProfile15Min({
    technology: "luftwasser",
    annualElectricalKwh: HP_KWH,
    dhwService: "space_heat_and_dhw",
    year: years[0],
  }).profile;

  function evProfile(year) {
    return createEvProfile({
      year,
      annualKm: 15000,
      consumptionKwhPer100Km: 18,
      usableBatteryCapacityKwh: 60,
      typicalDailyKm: { WD: 40, SA: 20, SU: 10 },
      maxHomeChargePowerKw: 11,
      homeWindow: {
        WD: evWindowBounded(evClock(18, 0), evClock(7, 0)),
        SA: evWindowBounded(evClock(10, 0), evClock(16, 0)),
        SU: evWindowBounded(evClock(10, 0), evClock(20, 0)),
      },
      workplace: { enabled: true, kwhPerMonth: 80, chargingDaysPerMonth: 8 },
    });
  }

  const evByYear = {};
  for (const year of years) evByYear[year] = evProfile(year);

  function household(year, dynamized) {
    return dynamized
      ? createUserLoadProfile15MinForYear(HOUSE, year, { dynamisierungApplied: true })
      : createUserLoadProfile15MinForYear(HOUSE, year);
  }

  function merged(year, dynamized, withHp, withEv) {
    const house = household(year, dynamized);
    const out = house.slice();
    if (withHp) {
      for (let i = 0; i < out.length; i++) out[i] += heatPump[i];
    }
    if (withEv) {
      const ev = evByYear[year].profile;
      for (let i = 0; i < out.length; i++) out[i] += ev[i];
    }
    return { house, load: out };
  }

  function summarize(label, pvMap, withHp, withEv) {
    console.log(`Simulating ${label}…`);
    const variants = {};
    for (const dynamized of [false, true]) {
      const loadByYear = {};
      const houseByYear = {};
      for (const year of years) {
        const built = merged(year, dynamized, withHp, withEv);
        loadByYear[year] = built.load;
        houseByYear[year] = built.house;
      }
      const kernel = runPhysicalKernel({
        years,
        batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
        timeStepHours: TIME_STEP_HOURS_15,
        weatherDatabase: "PVGIS-SARAH2",
        getPvForYear: (year) => pvMap[year],
        getLoadForYear: (year) => loadByYear[year],
      });
      const chart = buildSpeicherChartData({
        selfConsumptionWithoutStorage: kernel.averageSelfConsumptionWithoutStorageKwh,
        batterySizes: kernel.batterySizes,
        average: kernel.average,
      });
      const technicalKwh = deriveRecommendedTechnicalSize({ data: chart.data });
      const weatherYear = selectClosestPvWeatherYear(
        kernel.years.map((row) => ({ year: row.year, pvYieldKwh: row.pvYieldKwh })),
        kernel.averagePvYieldKwhAnnual
      );
      const at = kernel.years[0].batteries.find((row) => row.usableCapacityKwh === technicalKwh);
      const summerStart = nonLeapQuarterHourDayStart(6, 20);
      const winterStart = nonLeapQuarterHourDayStart(12, 20);
      const house = houseByYear[weatherYear];
      const load = loadByYear[weatherYear];
      const pv = pvMap[weatherYear];
      const yearRows = kernel.years.map((row) => ({
        year: row.year,
        pvYieldKwh: row.pvYieldKwh,
        eigenverbrauchOhneKwh: row.selfConsumptionWithoutStorageKwh,
        energyBalanceAt10kWh: row.batteries.find((item) => item.usableCapacityKwh === 10)
          ?.energyBalanceErrorKwh,
      }));
      variants[dynamized ? "with" : "without"] = {
        pvYieldKwh: kernel.averagePvYieldKwhAnnual,
        loadKwh: kernel.averageLoadKwhAnnual,
        householdKwh: sum(houseByYear[years[0]]) ,
        heatPumpKwh: withHp ? sum(heatPump) : 0,
        evKwh: withEv ? evByYear[years[0]].meta.homeChargedKwh : 0,
        eigenverbrauchOhneKwh: kernel.averageSelfConsumptionWithoutStorageKwh,
        autarkieOhnePct:
          (100 * kernel.averageSelfConsumptionWithoutStorageKwh) / kernel.averageLoadKwhAnnual,
        technischeSpeichergrenzeKwh: technicalKwh,
        eigenverbrauchGrenzeKwh: kernel.average[technicalKwh],
        autarkieGrenzePct:
          (100 * kernel.average[technicalKwh]) / kernel.averageLoadKwhAnnual,
        netzbezugKwh:
          kernel.averageGridToHouseholdKwh[technicalKwh] +
          kernel.averageGridToAuxiliaryKwh[technicalKwh],
        einspeisungKwh: kernel.averageGridExportKwh[technicalKwh],
        batterieLadungKwh: kernel.averageBatteryChargedKwh[technicalKwh],
        batterieEntladungKwh: kernel.averageBatteryDischargedKwh[technicalKwh],
        speicherverlusteKwh:
          kernel.averageChargeLossKwh[technicalKwh] +
          kernel.averageDischargeLossKwh[technicalKwh] +
          kernel.averageSelfDischargeLossKwh[technicalKwh],
        maxAbsEnergyBalanceKwh: Math.max(
          ...kernel.years.map((row) =>
            Math.abs(
              row.batteries.find((item) => item.usableCapacityKwh === technicalKwh)
                ?.energyBalanceErrorKwh ?? 0
            )
          )
        ),
        weatherYear,
        pvYieldWeatherYearKwh: kernel.years.find((row) => row.year === weatherYear)?.pvYieldKwh,
        summerHouseholdKwh: dayEnergy(house, summerStart),
        winterHouseholdKwh: dayEnergy(house, winterStart),
        summerLoadKwh: dayEnergy(load, summerStart),
        winterLoadKwh: dayEnergy(load, winterStart),
        summerPvKwh: dayEnergy(pv, summerStart),
        winterPvKwh: dayEnergy(pv, winterStart),
        unusedBatterySample: at ? true : false,
        yearRows,
      };
    }
    const without = variants.without;
    const withDyn = variants.with;
    const delta = {
      eigenverbrauchOhneKwh: withDyn.eigenverbrauchOhneKwh - without.eigenverbrauchOhneKwh,
      autarkieOhnePp: withDyn.autarkieOhnePct - without.autarkieOhnePct,
      technischeSpeichergrenzeKwh:
        withDyn.technischeSpeichergrenzeKwh - without.technischeSpeichergrenzeKwh,
      eigenverbrauchGrenzeKwh: withDyn.eigenverbrauchGrenzeKwh - without.eigenverbrauchGrenzeKwh,
      autarkieGrenzePp: withDyn.autarkieGrenzePct - without.autarkieGrenzePct,
      netzbezugKwh: withDyn.netzbezugKwh - without.netzbezugKwh,
      einspeisungKwh: withDyn.einspeisungKwh - without.einspeisungKwh,
      batterieLadungKwh: withDyn.batterieLadungKwh - without.batterieLadungKwh,
      batterieEntladungKwh: withDyn.batterieEntladungKwh - without.batterieEntladungKwh,
      speicherverlusteKwh: withDyn.speicherverlusteKwh - without.speicherverlusteKwh,
      summerHouseholdKwh: withDyn.summerHouseholdKwh - without.summerHouseholdKwh,
      winterHouseholdKwh: withDyn.winterHouseholdKwh - without.winterHouseholdKwh,
      pvIdentical: withDyn.pvYieldKwh === without.pvYieldKwh,
      weatherYearIdentical: withDyn.weatherYear === without.weatherYear,
      summerPvIdentical: withDyn.summerPvKwh === without.summerPvKwh,
      heatPumpIdentical: withDyn.heatPumpKwh === without.heatPumpKwh,
      evIdentical: withDyn.evKwh === without.evKwh,
    };
    const yearSpread = without.yearRows.map((row) => {
      const other = withDyn.yearRows.find((item) => item.year === row.year);
      return {
        year: row.year,
        deltaEigenverbrauchOhneKwh: other.eigenverbrauchOhneKwh - row.eigenverbrauchOhneKwh,
      };
    });
    return { label, without, with: withDyn, delta, yearSpread };
  }

  const scenarios = [
    summarize("A Standardhaushalt", pvByYear, false, false),
    summarize("B Wärmepumpe", pvByYear, true, false),
    summarize("C Elektroauto", pvByYear, false, true),
    summarize("D Wärmepumpe und Elektroauto", pvByYear, true, true),
    summarize("E Zwei Dachflächen 6 kWp Süd + 4 kWp Ost", multiPv, false, false),
  ];

  const out = {
    generatedAt: new Date().toISOString(),
    location: { latitude: LAT, longitude: LON, label: "Köln" },
    pv: {
      database: "PVGIS-SARAH2",
      years: "2006-2020",
      tiltDeg: TILT,
      single: "10 kWp, UI-Azimut 180° (Süd)",
      multi: "6 kWp Süd + 4 kWp Ost, stündlich addiert, dann geviertelt",
    },
    ev: "bestehende Testkonfiguration commuterEvInput: 15000 km, 18 kWh/100 km, 60 kWh, 11 kW, Fenster WD 18–7 / SA 10–16 / SU 10–20, Arbeitsplatz 80 kWh/Monat an 8 Tagen",
    heatPump: "Luft/Wasser, space_heat_and_dhw, 3000 kWh, ein Profil für alle Wetterjahre wie in calculateSpeicherResult",
    technicalSizeRule: "deriveRecommendedTechnicalSize, Plateau 50 kWh, Sweep 5–30 kWh",
    scenarios,
  };
  const target = path.join(__dirname, "phase4-comparison.json");
  writeFileSync(target, JSON.stringify(out, null, 2));
  console.log(`Wrote ${target}`);
  for (const scenario of scenarios) {
    console.log(
      scenario.label,
      "Grenze",
      scenario.without.technischeSpeichergrenzeKwh,
      "→",
      scenario.with.technischeSpeichergrenzeKwh,
      "Autarkie Grenze Δ",
      round2(scenario.delta.autarkieGrenzePp),
      "EV ohne Δ",
      round1(scenario.delta.eigenverbrauchOhneKwh)
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
