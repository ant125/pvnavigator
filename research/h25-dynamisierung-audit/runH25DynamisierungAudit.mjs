/**
 * Isolated H25 Dynamisierung audit — does NOT modify production logic.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSZip from "jszip";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "../..");
const OUT_DIR = __dirname;
const XLSX = path.join(
  REPO,
  "apps/speicher-physik/src/app/(speicher)/data/source/bdew_representative_profiles_2025.xlsx"
);

function round4(x) {
  return Math.round(x * 1e4) / 1e4;
}
function round3(x) {
  return Math.round(x * 1e3) / 1e3;
}

/** Official BDEW H25 Dynamisierungsfunktion (AWH März 2025 §2.1). */
function dynamizationFactorRaw(t) {
  return (
    -3.92e-10 * t ** 4 +
    3.2e-7 * t ** 3 -
    7.02e-5 * t ** 2 +
    2.1e-3 * t +
    1.24
  );
}
function dynamizationFactor(t) {
  return round4(dynamizationFactorRaw(t));
}

function dayOfYearNonLeap(month, day) {
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let t = day;
  for (let m = 1; m < month; m++) t += lengths[m - 1];
  return t;
}

function sum(arr) {
  let s = 0;
  for (const v of arr) s += v;
  return s;
}

function colLettersToNumber(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
function colNumberToLetters(n) {
  let s = "";
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}
function decodeXml(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
function parseSharedStrings(xml) {
  const strings = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml))) {
    const texts = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(m[1]))) texts.push(decodeXml(tm[1]));
    strings.push(texts.join(""));
  }
  return strings;
}
function parseSheetCells(xml, sharedStrings) {
  const cells = new Map();
  const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
  let m;
  while ((m = cRe.exec(xml))) {
    const attrs = m[1];
    const body = m[2];
    const refM = /r="([A-Z]+\d+)"/.exec(attrs);
    if (!refM) continue;
    const tM = /\bt="([^"]+)"/.exec(attrs);
    const type = tM ? tM[1] : null;
    const vM = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
    if (!vM) continue;
    let value = vM[1];
    if (type === "s") value = sharedStrings[Number(value)] ?? "";
    cells.set(refM[1], { type, value });
  }
  return cells;
}
function cell(cells, col, row) {
  return cells.get(`${col}${row}`);
}

async function loadH25RawTemplates() {
  const zip = await JSZip.loadAsync(readFileSync(XLSX));
  const workbookXml = await zip.file("xl/workbook.xml").async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  let rId = null;
  for (const sm of workbookXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const nameM = /name="([^"]+)"/.exec(sm[1]);
    const idM = /r:id="([^"]+)"/.exec(sm[1]);
    if (nameM?.[1] === "H25" && idM) {
      rId = idM[1];
      break;
    }
  }
  const relM = new RegExp(
    `<Relationship\\b[^>]*Id="${rId}"[^>]*Target="([^"]+)"`
  ).exec(relsXml);
  const target = relM[1].replace(/^\//, "");
  const sheetPath = target.startsWith("xl/") ? target : `xl/${target}`;
  const sharedXml = await zip.file("xl/sharedStrings.xml").async("string");
  const sheetXml = await zip.file(sheetPath).async("string");
  const cells = parseSheetCells(sheetXml, parseSharedStrings(sharedXml));

  const labels = [];
  for (let row = 5; row <= 100; row++) {
    labels.push(String(cell(cells, "B", row).value));
  }
  const startCol = colLettersToNumber("C");
  const templates = {};
  for (let month = 1; month <= 12; month++) {
    templates[month] = { SA: [], FT: [], WT: [] };
    for (let t = 0; t < 3; t++) {
      const colNum = startCol + (month - 1) * 3 + t;
      const typ = cell(cells, colNumberToLetters(colNum), 4).value;
      const slots = [];
      for (let row = 5; row <= 100; row++) {
        slots.push(Number(cell(cells, colNumberToLetters(colNum), row).value));
      }
      templates[month][typ] = slots;
    }
  }
  return { labels, templates };
}

function hourSlots(hour) {
  const start = hour * 4;
  return [start, start + 1, start + 2, start + 3];
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });

  const {
    BDEW_H25_TEMPLATES,
    BDEW_H25_SOURCE,
    buildBdewH25QuarterHourWeightsForYear,
    createUserLoadProfile15MinForYear,
    classifyBdewDayTypeEuropeBerlin,
    iterateBdewProfileDays,
  } = await import(
    pathToFileURL(path.join(REPO, "packages/bdew-profile/src/index.ts")).href
  );

  const { labels: xlsxLabels, templates: rawTemplates } =
    await loadH25RawTemplates();

  const SCALE = BDEW_H25_SOURCE.scaleAppliedToMatchReferenceYear;
  const juneWtRaw = rawTemplates[6].WT;
  const juneWtProd = [...BDEW_H25_TEMPLATES[6].WT];

  const YEAR = 2006;
  const MONTH = 6;
  const DAY = 20;
  const t = dayOfYearNonLeap(MONTH, DAY);
  const fRaw = dynamizationFactorRaw(t);
  const f = dynamizationFactor(t);
  const dayType = classifyBdewDayTypeEuropeBerlin(YEAR, MONTH, DAY);

  let dayIdx = 0;
  for (const d of iterateBdewProfileDays(YEAR)) {
    if (d.month === MONTH && d.day === DAY) break;
    dayIdx++;
  }
  const prodYear = buildBdewH25QuarterHourWeightsForYear(YEAR);
  const prodDay = prodYear.slice(dayIdx * 96, dayIdx * 96 + 96);

  const hours = [14, 17, 19, 21];
  const hourCompare = hours.map((h) => {
    const idxs = hourSlots(h);
    const rawQh = idxs.map((i) => juneWtRaw[i]);
    const prodQh = idxs.map((i) => prodDay[i]);
    const dynQh = rawQh.map((v) => round3(v * f));
    const dynFromProdQh = idxs.map((i) => round3(juneWtProd[i] * f));
    return {
      hour: h,
      slotLabels: idxs.map((i) => xlsxLabels[i]),
      xlsxRaw_qh: rawQh,
      xlsxRaw_hourSum: sum(rawQh),
      production_qh: prodQh,
      production_hourSum: sum(prodQh),
      dyn_fromXlsx_qh: dynQh,
      dyn_fromXlsx_hourSum: sum(dynQh),
      dyn_fromProdScaled_qh: dynFromProdQh,
      dyn_fromProdScaled_hourSum: sum(dynFromProdQh),
      ratio_prod_vs_xlsx: prodQh[0] / rawQh[0],
      ratio_dyn_vs_xlsx: dynQh[0] / rawQh[0],
    };
  });

  function assembleYear(templates, applyDyn, useBdewRounding) {
    const out = [];
    let doy = 0;
    for (const { month, day } of iterateBdewProfileDays(2025)) {
      doy++;
      const cal = classifyBdewDayTypeEuropeBerlin(2025, month, day);
      const src = cal === "SA" ? "SA" : cal === "SU" ? "FT" : "WT";
      let block = [...templates[month][src]];
      if (applyDyn) {
        const factor = useBdewRounding
          ? dynamizationFactor(doy)
          : dynamizationFactorRaw(doy);
        block = block.map((v) =>
          useBdewRounding ? round3(v * factor) : v * factor
        );
      }
      out.push(...block);
    }
    return out;
  }

  const rawNoDyn = assembleYear(rawTemplates, false, false);
  const rawDynRounded = assembleYear(rawTemplates, true, true);
  const prodNoDyn = buildBdewH25QuarterHourWeightsForYear(2025);

  function monthlyShares(series) {
    const monthSums = Array(12).fill(0);
    let i = 0;
    for (const { month } of iterateBdewProfileDays(2025)) {
      for (let s = 0; s < 96; s++) monthSums[month - 1] += series[i++];
    }
    const total = sum(monthSums);
    return monthSums.map((m, idx) => ({
      month: idx + 1,
      kwh: m,
      sharePct: (100 * m) / total,
    }));
  }

  const seasonal = {
    rawNoDynSum: sum(rawNoDyn),
    rawDynRoundedSum: sum(rawDynRounded),
    prodNoDynSum: sum(prodNoDyn),
    monthlyNoDyn: monthlyShares(rawNoDyn),
    monthlyDyn: monthlyShares(rawDynRounded),
  };
  seasonal.monthlyDeltaPp = seasonal.monthlyNoDyn.map((m, i) => ({
    month: m.month,
    noDynSharePct: m.sharePct,
    dynSharePct: seasonal.monthlyDyn[i].sharePct,
    deltaPp: seasonal.monthlyDyn[i].sharePct - m.sharePct,
  }));

  const winterMonths = [11, 12, 1];
  const summerMonths = [6, 7, 8];
  const shareGroup = (rows, months) =>
    rows
      .filter((r) => months.includes(r.month))
      .reduce((a, r) => a + r.sharePct, 0);
  seasonal.winterShareNoDyn = shareGroup(seasonal.monthlyNoDyn, winterMonths);
  seasonal.winterShareDyn = shareGroup(seasonal.monthlyDyn, winterMonths);
  seasonal.summerShareNoDyn = shareGroup(seasonal.monthlyNoDyn, summerMonths);
  seasonal.summerShareDyn = shareGroup(seasonal.monthlyDyn, summerMonths);

  const factorCurve = [];
  for (let d = 1; d <= 365; d++) {
    factorCurve.push({
      t: d,
      raw: dynamizationFactorRaw(d),
      rounded4: dynamizationFactor(d),
    });
  }

  const {
    expandAlignedPvgisHourlyToQuarterHours,
    loadPVGISHourlyProfilesByYear,
  } = await import(
    pathToFileURL(path.join(REPO, "packages/pvgis-adapter/src/index.ts")).href
  );
  const {
    TIME_STEP_HOURS_15,
    runPhysicalKernel,
    DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  } = await import(
    pathToFileURL(path.join(REPO, "packages/pv-core/src/index.ts")).href
  );
  const { buildSpeicherChartData } = await import(
    pathToFileURL(
      path.join(REPO, "apps/speicher-physik/src/lib/speicherChartData.ts")
    ).href
  );
  const { deriveRecommendedTechnicalSize } = await import(
    pathToFileURL(
      path.join(REPO, "apps/speicher-physik/src/lib/speicherRecommendation.ts")
    ).href
  );
  const { toPVGISAspect } = await import(
    pathToFileURL(
      path.join(REPO, "apps/speicher-physik/src/lib/toPVGISAspect.ts")
    ).href
  );

  const LAT = 50.9375;
  const LON = 6.9603;
  const KWP = 10;
  const TILT = 30;
  const UI_AZ = 180;
  const ANNUAL = 5000;
  const IMPACT_YEARS = [2006, 2012, 2018, 2019, 2020];

  console.log("Fetching PVGIS for impact years…");
  const pvByYearHourly = await loadPVGISHourlyProfilesByYear({
    latitude: LAT,
    longitude: LON,
    systemSizeKwP: KWP,
    tiltDeg: TILT,
    azimuthDeg: toPVGISAspect(UI_AZ),
    startYear: Math.min(...IMPACT_YEARS),
    endYear: Math.max(...IMPACT_YEARS),
  });

  function buildDynLoad(annualKWh, year) {
    const weights = [];
    let doy = 0;
    for (const { month, day } of iterateBdewProfileDays(year)) {
      doy++;
      const cal = classifyBdewDayTypeEuropeBerlin(year, month, day);
      const src = cal === "SA" ? "SA" : cal === "SU" ? "FT" : "WT";
      const factor = dynamizationFactor(doy);
      const block = rawTemplates[month][src].map((v) => round3(v * factor));
      weights.push(...block);
    }
    const s = sum(weights);
    const scale = annualKWh / s;
    return weights.map((w) => w * scale);
  }

  function buildProdLoad(annualKWh, year) {
    return createUserLoadProfile15MinForYear(annualKWh, year);
  }

  function runScenario(label, getLoad) {
    const pvQh = {};
    const loadQh = {};
    for (const year of IMPACT_YEARS) {
      pvQh[year] = expandAlignedPvgisHourlyToQuarterHours(pvByYearHourly[year]);
      loadQh[year] = getLoad(ANNUAL, year);
    }
    const kernel = runPhysicalKernel({
      years: IMPACT_YEARS,
      batterySizes: [...DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH],
      timeStepHours: TIME_STEP_HOURS_15,
      getPvForYear: (y) => pvQh[y],
      getLoadForYear: (y) => loadQh[y],
    });
    const avgEv0 = kernel.averageSelfConsumptionWithoutStorageKwh;
    const avgPv = kernel.averagePvYieldKwhAnnual;
    const avgLoad = kernel.averageLoadKwhAnnual;
    const chart = buildSpeicherChartData({
      selfConsumptionWithoutStorage: avgEv0,
      batterySizes: kernel.batterySizes,
      average: kernel.average,
    });
    const grenze = deriveRecommendedTechnicalSize({ data: chart.data });
    const atGrenze = kernel.average[grenze] ?? null;
    const autarkieMitGrenzePct =
      atGrenze != null && avgLoad > 0 ? (100 * atGrenze) / avgLoad : null;

    const load2019 = loadQh[2019];
    const monthLoad = Array(12).fill(0);
    let idx = 0;
    for (const { month } of iterateBdewProfileDays(2019)) {
      for (let s = 0; s < 96; s++) monthLoad[month - 1] += load2019[idx++];
    }

    return {
      label,
      avgPvYieldKwh: avgPv,
      avgLoadKwh: avgLoad,
      eigenverbrauchOhneKwh: avgEv0,
      eigenverbrauchOhnePctOfPv: (100 * avgEv0) / avgPv,
      eigenverbrauchOhneAutarkiePct: (100 * avgEv0) / avgLoad,
      speicherGrenzeKwh: grenze,
      eigenverbrauchMitGrenzeKwh: atGrenze,
      eigenverbrauchsquoteMitGrenzePct:
        atGrenze != null ? (100 * atGrenze) / avgPv : null,
      autarkieMitGrenzePct,
      monthLoad2019: monthLoad.map((kwh, i) => ({ month: i + 1, kwh })),
      winter2019: winterMonths.reduce((a, m) => a + monthLoad[m - 1], 0),
      summer2019: summerMonths.reduce((a, m) => a + monthLoad[m - 1], 0),
      curveSample: [5, 8, 10, 12, 15, 20, 25, 30].map((size) => ({
        size,
        ev: kernel.average[size],
      })),
    };
  }

  console.log("Running physics without Dynamisierung…");
  const impactNoDyn = runScenario("ohne_dynamisierung", buildProdLoad);
  console.log("Running physics with Dynamisierung…");
  const impactDyn = runScenario("mit_dynamisierung", buildDynLoad);

  const impactDelta = {
    eigenverbrauchOhne_kwh:
      impactDyn.eigenverbrauchOhneKwh - impactNoDyn.eigenverbrauchOhneKwh,
    eigenverbrauchOhne_pp_autarkie:
      impactDyn.eigenverbrauchOhneAutarkiePct -
      impactNoDyn.eigenverbrauchOhneAutarkiePct,
    speicherGrenze_kwh:
      impactDyn.speicherGrenzeKwh - impactNoDyn.speicherGrenzeKwh,
    eigenverbrauchMitGrenze_kwh:
      (impactDyn.eigenverbrauchMitGrenzeKwh ?? 0) -
      (impactNoDyn.eigenverbrauchMitGrenzeKwh ?? 0),
    autarkieMitGrenze_pp:
      (impactDyn.autarkieMitGrenzePct ?? 0) -
      (impactNoDyn.autarkieMitGrenzePct ?? 0),
    evQuoteMitGrenze_pp:
      (impactDyn.eigenverbrauchsquoteMitGrenzePct ?? 0) -
      (impactNoDyn.eigenverbrauchsquoteMitGrenzePct ?? 0),
    winterLoad2019_kwh: impactDyn.winter2019 - impactNoDyn.winter2019,
    summerLoad2019_kwh: impactDyn.summer2019 - impactNoDyn.summer2019,
  };

  const dynWeightsUnscaled = (() => {
    const w = [];
    let doy = 0;
    for (const { month, day } of iterateBdewProfileDays(2006)) {
      doy++;
      const cal = classifyBdewDayTypeEuropeBerlin(2006, month, day);
      const src = cal === "SA" ? "SA" : cal === "SU" ? "FT" : "WT";
      const factor = dynamizationFactor(doy);
      w.push(...rawTemplates[month][src].map((v) => round3(v * factor)));
    }
    return w;
  })();
  const prodWeightsUnscaled = buildBdewH25QuarterHourWeightsForYear(2006);

  const report = {
    generatedAt: new Date().toISOString(),
    officialFormula:
      "x = x0 × (−3.92E−10·t⁴ + 3.20E−7·t³ − 7.02E−5·t² + 2.10E−3·t + 1.24)",
    rounding: {
      factor: "4 Nachkommastellen (empfohlen)",
      result: "3 Nachkommastellen",
    },
    productionState: {
      dynamisierungApplied: BDEW_H25_SOURCE.dynamisierungApplied,
      weekdayHolidayRemap: BDEW_H25_SOURCE.weekdayHolidayRemap,
      scaleAppliedToMatchReferenceYear: SCALE,
      rawReferenceYearSumKwh: BDEW_H25_SOURCE.rawReferenceYearSumKwh,
      note: "createUserLoadProfile15MinForYear: Kalender-Remap → Skalierung auf Jahresverbrauch. Keine Dynamisierung.",
    },
    june20_2006: {
      weekday: dayType,
      dayOfYear: t,
      factorRaw: fRaw,
      factorRounded4: f,
      hourCompare,
      daySum_xlsxRaw: sum(juneWtRaw),
      daySum_production: sum(prodDay),
      daySum_dynFromXlsx: sum(juneWtRaw.map((v) => round3(v * f))),
    },
    seasonal,
    factorExtrema: {
      min: factorCurve.reduce((a, b) => (b.rounded4 < a.rounded4 ? b : a)),
      max: factorCurve.reduce((a, b) => (b.rounded4 > a.rounded4 ? b : a)),
      jan1: factorCurve[0],
      jun20: factorCurve[170],
      jul1: factorCurve[181],
      dec31: factorCurve[364],
    },
    normalization: {
      productionOrder: [
        "H25-Monats-Typtag-Templates (bereits ≈1e6-skaliert für 2025)",
        "Kalender-Remap (WD/SA/SU→WT/SA/FT)",
        "Skalierung: annualKWh / sum(remappedWeights)",
      ],
      recommendedOrderWithDynamisierung: [
        "H25-Templates (entdynamisiert, XLSX-Rohwerte)",
        "Kalender-Remap",
        "Dynamisierung je Kalendertag t (Faktor 4 NK, Ergebnis 3 NK)",
        "Skalierung: annualKWh / sum(dynamisierteWeights)",
      ],
      sumWeights2006_production: sum(prodWeightsUnscaled),
      sumWeights2006_afterDynBeforeScale: sum(dynWeightsUnscaled),
      productionScalesAfterRemapOnly: true,
      dynamisierungWouldPrecedeUserScale: true,
    },
    impactScenario: {
      location: "Köln",
      lat: LAT,
      lon: LON,
      kwp: KWP,
      tilt: TILT,
      azimuthUi: UI_AZ,
      annualLoadKwh: ANNUAL,
      weatherYears: IMPACT_YEARS,
      note: "Isolierter Vergleich. Keine WP/EV. Produktion: ohne Dynamisierung. Variante: mit BDEW-Dynamisierung + Rundung auf Roh-XLSX.",
    },
    impactNoDyn,
    impactDyn,
    impactDelta,
  };

  const outPath = path.join(OUT_DIR, "h25-dynamisierung-audit.json");
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log("Wrote", outPath);
  console.log(
    JSON.stringify(
      {
        dynamisierungAppliedInProd: BDEW_H25_SOURCE.dynamisierungApplied,
        june20: {
          t,
          f,
          dayType,
          hours: hourCompare.map((h) => ({
            hour: h.hour,
            xlsx: h.xlsxRaw_hourSum,
            prod: h.production_hourSum,
            dyn: h.dyn_fromXlsx_hourSum,
          })),
        },
        seasonal: {
          winterNoDyn: seasonal.winterShareNoDyn,
          winterDyn: seasonal.winterShareDyn,
          summerNoDyn: seasonal.summerShareNoDyn,
          summerDyn: seasonal.summerShareDyn,
        },
        impactDelta,
        grenze: {
          noDyn: impactNoDyn.speicherGrenzeKwh,
          dyn: impactDyn.speicherGrenzeKwh,
        },
        kpis: {
          noDyn: {
            ev0: impactNoDyn.eigenverbrauchOhneKwh,
            grenze: impactNoDyn.speicherGrenzeKwh,
            evMit: impactNoDyn.eigenverbrauchMitGrenzeKwh,
            autarkie: impactNoDyn.autarkieMitGrenzePct,
          },
          dyn: {
            ev0: impactDyn.eigenverbrauchOhneKwh,
            grenze: impactDyn.speicherGrenzeKwh,
            evMit: impactDyn.eigenverbrauchMitGrenzeKwh,
            autarkie: impactDyn.autarkieMitGrenzePct,
          },
        },
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
