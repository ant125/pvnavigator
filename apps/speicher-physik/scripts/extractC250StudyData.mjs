/**
 * Extracts the compact figure dataset of `/methodik/technische-speicherdimensionierung`
 * (Abbildung 3 and 4) from the archived C250 investigation.
 *
 *   node scripts/extractC250StudyData.mjs <research directory> [--check]
 *
 * The research directory stays outside the repository and is only read. The
 * script refuses source files whose SHA-256 differs from the values below,
 * copies the cycle values without rounding and derives the study summary from
 * the annual values. `--check` compares the result with the committed file
 * byte by byte and writes nothing.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCES = {
  "configuration_matrix.json": "0ec1c4fbde5906d63a1be0bea7ca8b13c910adccbfb9d08cd7f9f4baf19680cf",
  "mean_curves_m131.csv": "c30919a18f190296414d300ca23b99c8a73f1cb87e061b7c4b128cbfd2327c5e",
  "annual_dc_cycles_m131.csv": "58c318d543c8072affb0a6589b9ff408850a4e2e1f0ab861a6bf7ad39be4cf7e",
  "limits_by_case.csv": "f95ed9b766fd33c48271a24f84af5f21257490c5276d82fd9658517907742778",
  "interannual_at_limit.csv": "886647af674e4252ea4550d5ebc1695dcbaba1432a321663a9f841f8f774fd37",
};
const THRESHOLD = 250;
const INTERANNUAL_ID = "G96";

const args = process.argv.slice(2);
const check = args.includes("--check");
const research = args.find((arg) => arg !== "--check");
if (!research) {
  console.error("usage: node scripts/extractC250StudyData.mjs <research directory> [--check]");
  process.exit(2);
}
const outFile = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../src/lib/methodik/data/c250Study.json"
);

function fail(message) {
  throw new Error(`extractC250StudyData: ${message}`);
}

function readSource(name) {
  const bytes = readFileSync(path.join(research, "results", name));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== SOURCES[name]) fail(`${name} has SHA-256 ${sha256}, expected ${SOURCES[name]}`);
  return bytes.toString("utf8");
}

/** RFC 4180 subset used by the research files: commas, optional double quotes. */
function parseCsv(text) {
  const split = (line) =>
    [...line.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)]
      .slice(0, line.endsWith(",") ? undefined : -1)
      .map((m) => m[2] ?? m[1]);
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const keys = split(header);
  return lines.map((line) => {
    const cells = split(line);
    if (cells.length !== keys.length) fail(`malformed CSV row: ${line.slice(0, 60)}`);
    return Object.fromEntries(keys.map((key, i) => [key, cells[i]]));
  });
}

function number(text) {
  const value = Number(text);
  if (text === "" || !Number.isFinite(value)) fail(`not a number: "${text}"`);
  return value;
}

const matrix = JSON.parse(readSource("configuration_matrix.json"));
const meanRows = parseCsv(readSource("mean_curves_m131.csv"));
const annualRows = parseCsv(readSource("annual_dc_cycles_m131.csv"));
const limitRows = parseCsv(readSource("limits_by_case.csv"));
const interannualRows = parseCsv(readSource("interannual_at_limit.csv"));

const capacitiesKwh = Array.from({ length: 28 }, (_, i) => 3 + i);
const weatherYears = Array.from({ length: 15 }, (_, i) => 2006 + i);
const grid = matrix.filter((entry) => entry.set === "grid96");
if (grid.length !== 96) fail(`expected 96 grid configurations, found ${grid.length}`);

const strictlyDecreasing = (values) => values.every((v, i) => i === 0 || v < values[i - 1]);

let annualCurvesDecreasing = 0;
let annualObservationsAtLimit = 0;
let interannual = null;
const configurations = grid.map((entry) => {
  const means = capacitiesKwh.map((size) => {
    const rows = meanRows.filter((r) => r.case === entry.id && Number(r.capacityKwh) === size);
    if (rows.length !== 1) fail(`${entry.id} ${size} kWh: ${rows.length} mean rows`);
    return number(rows[0].A_dcCycles);
  });
  const annual = capacitiesKwh.map((size) => {
    const rows = annualRows.filter((r) => r.case === entry.id && Number(r.capacityKwh) === size);
    if (rows.length !== 1) fail(`${entry.id} ${size} kWh: ${rows.length} annual rows`);
    return weatherYears.map((year) => number(rows[0][year]));
  });
  weatherYears.forEach((_, y) => {
    if (strictlyDecreasing(annual.map((years) => years[y]))) annualCurvesDecreasing += 1;
  });

  const qualifying = capacitiesKwh.filter((_, i) => means[i] >= THRESHOLD);
  const limitKwh = qualifying.at(-1) ?? null;
  const archived = limitRows.find((r) => r.case === entry.id)?.limit_A;
  if (archived !== (limitKwh === null ? "none" : String(limitKwh))) {
    fail(`${entry.id}: limit ${limitKwh} does not match the archived ${archived}`);
  }
  let yearsBelowThresholdAtLimit = null;
  if (limitKwh !== null) {
    const years = annual[capacitiesKwh.indexOf(limitKwh)];
    yearsBelowThresholdAtLimit = years.filter((v) => v < THRESHOLD).length;
    annualObservationsAtLimit += years.length;
    const row = interannualRows.find((r) => r.id === entry.id);
    if (number(row.yearsBelow250) !== yearsBelowThresholdAtLimit) fail(`${entry.id}: years below threshold`);
    if (entry.id === INTERANNUAL_ID) {
      interannual = { configurationId: entry.id, capacityKwh: limitKwh, annualCycles: years };
    }
  }
  return {
    id: entry.id,
    pvKwp: entry.input.pvSystemKwP,
    householdKwh: entry.input.annualConsumptionKWh,
    heatPump: entry.input.heatPumpEnabled === true,
    ev: entry.input.ev?.enabled === true,
    limitKwh,
    yearsBelowThresholdAtLimit,
    meanCycles: means,
  };
});

/** One shared value for all configurations that use the component. */
function shared(label, select) {
  const values = new Set(grid.map(select).filter((v) => v !== undefined).map((v) => JSON.stringify(v)));
  if (values.size !== 1) fail(`${label} differs between configurations`);
  return JSON.parse([...values][0]);
}

if (!interannual) fail(`no technical limit for ${INTERANNUAL_ID}`);
const dataset = {
  studyId: "c250-expanded-validation-2027-01",
  provenance: {
    batteryModelVersion: "1.3.1",
    originalKernelSchemaVersion: "1.2.0",
    originalEngineCommit: "5f0d058dec75651d20bf93b4b340b12366f15385",
    metric: "A_dcCycles",
    extraction: "apps/speicher-physik/scripts/extractC250StudyData.mjs",
    sourceFilesSha256: SOURCES,
    recalculation: {
      date: "2027-01-02",
      engineCommit: "10574527da9031fd4d60a81d53c5f61aff94b976",
      batteryModelVersion: "1.3.1",
      kernelSchemaVersion: "1.3.0",
      comparedAnnualRows: 42420,
      comparedValues: 890820,
      differingValues: 0,
    },
  },
  thresholdCyclesPerYear: THRESHOLD,
  backupReserveKwh: 0,
  heatPump: {
    annualKwh: shared("heat pump consumption", (e) => e.input.heatPumpConsumptionKWh),
    technology: shared("heat pump technology", (e) => e.input.heatPumpTechnology),
  },
  ev: {
    homeChargePowerKw: shared("EV power", (e) => e.input.ev?.maxHomeChargePowerKw),
    annualKm: shared("EV distance", (e) => e.input.ev?.annualKm),
    chargingStrategy: shared("EV strategy", (e) => e.input.ev?.chargingStrategy),
  },
  summary: {
    annualSimulations: grid.length * capacitiesKwh.length * weatherYears.length,
    strictlyDecreasingAnnualCurves: annualCurvesDecreasing,
    annualObservationsAtLimit,
  },
  capacitiesKwh,
  weatherYears,
  interannual,
  configurations,
};

// One line per configuration keeps the file reviewable.
const { configurations: list, ...head } = dataset;
const output =
  JSON.stringify(head, null, 2).replace(/\n}$/, ',\n  "configurations": [\n') +
  list.map((c) => `    ${JSON.stringify(c)}`).join(",\n") +
  "\n  ]\n}\n";
JSON.parse(output);

if (check) {
  if (readFileSync(outFile, "utf8") !== output) fail("the committed dataset differs from the extraction");
  console.log("IDENTICAL");
} else {
  writeFileSync(outFile, output);
  console.log(`${path.relative(process.cwd(), outFile)}: ${list.length} configurations, ${output.length} bytes`);
}
