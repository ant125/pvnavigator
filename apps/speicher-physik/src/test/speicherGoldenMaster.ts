/**
 * SpeicherGrenze golden master (B3).
 *
 * Pins the complete `calculateSpeicherResult` output, the requested PVGIS
 * URLs and the main kernel's per-weather-year result for deterministic
 * fixtures. The production PV path runs unchanged: a deterministic
 * `fetch` stub stands in for PVGIS seriescalc, so URL building, multi-roof
 * summation, UTC→Berlin alignment, 29 Feb removal and 15-minute expansion
 * are all inside the pinned path.
 *
 * Exactness:
 * - Numbers are stored as JSON doubles (shortest round-trip form, exact).
 *   `-0`, NaN and ±Infinity are encoded as `{ "$num": "-0" | ... }`.
 * - Numeric arrays longer than {@link LONG_ARRAY} are stored as SHA-256 of
 *   their little-endian Float64 bytes plus length, sum, min and max.
 * - Byte arrays are stored as SHA-256 plus length.
 * - Explicit `undefined` properties are kept as `{ "$undefined": true }`.
 *
 * Update: `SPEICHER_GOLDEN_UPDATE=1 npx vitest run src/lib/goldenMaster`.
 * Without that variable a missing or different golden file fails the test.
 * Never update a golden file only to make a test pass: a difference is a
 * behaviour change that needs its own explanation and approval.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type {
  PhysicalKernelResult,
  RunPhysicalKernelParams,
} from "../../../../packages/pv-core";

export const GOLDEN_DIR = path.resolve(
  __dirname,
  "../lib/goldenMaster/__golden__",
);
export const LONG_ARRAY = 48;
export const GOLDEN_FORMAT = "speicher-grenze-golden-master/v1";

export type KernelCall = {
  params: RunPhysicalKernelParams;
  result: PhysicalKernelResult;
};

// ---------------------------------------------------------------------------
// Deterministic PVGIS seriescalc stub
// ---------------------------------------------------------------------------

/** mulberry32: small deterministic PRNG for fixture weather. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEG = Math.PI / 180;

/**
 * Fixture-only synthetic hourly PV power in W (not a physical model).
 * Daylength and noon elevation follow a simple declination formula;
 * daily cloudiness and hourly noise come from a seeded PRNG keyed by
 * weather year and day, so every roof sees the same weather.
 */
export function syntheticPvgisHourlyRows(url: URL): { time: string; P: number }[] {
  const q = url.searchParams;
  const lat = Number(q.get("lat"));
  const lon = Number(q.get("lon"));
  const peakKw = Number(q.get("peakpower"));
  const angle = Number(q.get("angle"));
  const aspect = Number(q.get("aspect"));
  const startYear = Number(q.get("startyear"));
  const endYear = Number(q.get("endyear"));
  if (![lat, lon, peakKw, angle, aspect, startYear, endYear].every(Number.isFinite)) {
    throw new Error(`golden PVGIS stub: incomplete URL ${url.toString()}`);
  }
  const rows: { time: string; P: number }[] = [];
  for (let year = startYear; year <= endYear; year++) {
    const daysInYear = Date.UTC(year + 1, 0, 1) / 86_400_000 - Date.UTC(year, 0, 1) / 86_400_000;
    for (let doy = 0; doy < daysInYear; doy++) {
      const day = mulberry32(year * 1000 + doy);
      const cloud = 0.2 + 0.8 * day();
      const decl = 23.44 * Math.sin((2 * Math.PI * (284 + doy + 1)) / 365);
      const cosH0 = Math.max(-1, Math.min(1, -Math.tan(lat * DEG) * Math.tan(decl * DEG)));
      const halfDayH = Math.acos(cosH0) / DEG / 15;
      const noonUtc = 12 - lon / 15;
      const peakUtc = noonUtc + (aspect / 90) * 1.5;
      const noonElevation = Math.max(0, 90 - lat + decl);
      const seasonal = Math.sin(noonElevation * DEG);
      const tilt = 0.9 + 0.1 * Math.cos((angle - 35) * DEG);
      for (let hour = 0; hour < 24; hour++) {
        const h = hour + 10 / 60;
        const noise = 0.85 + 0.15 * day();
        let p = 0;
        if (Math.abs(h - noonUtc) < halfDayH) {
          const x = (h - peakUtc) / (halfDayH + Math.abs(peakUtc - noonUtc));
          const shape = Math.max(0, Math.cos((Math.PI / 2) * x));
          const edge = Math.max(0, Math.cos((Math.PI / 2) * ((h - noonUtc) / halfDayH)));
          p = peakKw * 1000 * 0.8 * shape * Math.sqrt(edge) * seasonal * tilt * cloud * noise;
        }
        const ms = Date.UTC(year, 0, 1 + doy, hour, 10);
        const iso = new Date(ms).toISOString();
        rows.push({
          time: `${iso.slice(0, 10).replaceAll("-", "")}:${iso.slice(11, 16).replace(":", "")}`,
          P: Math.round(p * 100) / 100,
        });
      }
    }
  }
  return rows;
}

/**
 * `fetch` replacement: answers PVGIS seriescalc only and refuses every
 * other URL, so a golden run can never reach the network.
 */
export function createPvgisFetchStub(requested: string[]) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(raw);
    if (url.hostname !== "re.jrc.ec.europa.eu" || !url.pathname.endsWith("/seriescalc")) {
      throw new Error(`golden PVGIS stub: unexpected request ${raw}`);
    }
    requested.push(raw);
    const body = JSON.stringify({ outputs: { hourly: syntheticPvgisHourlyRows(url) } });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
}

// ---------------------------------------------------------------------------
// Canonical, exact serialisation
// ---------------------------------------------------------------------------

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function encodeNumber(value: number): unknown {
  if (Object.is(value, -0)) return { $num: "-0" };
  if (Number.isNaN(value)) return { $num: "NaN" };
  if (value === Infinity) return { $num: "Infinity" };
  if (value === -Infinity) return { $num: "-Infinity" };
  return value;
}

function numericSummary(values: ArrayLike<number>, kind: string): unknown {
  const f64 = Float64Array.from(values as ArrayLike<number>);
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of f64) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return {
    $array: kind,
    length: f64.length,
    sha256Float64: sha256(new Uint8Array(f64.buffer)),
    sum: encodeNumber(sum),
    min: encodeNumber(f64.length ? min : NaN),
    max: encodeNumber(f64.length ? max : NaN),
  };
}

export function canonicalize(value: unknown, at = "$"): unknown {
  if (value === null) return null;
  if (value === undefined) return { $undefined: true };
  switch (typeof value) {
    case "number":
      return encodeNumber(value);
    case "string":
    case "boolean":
      return value;
    case "bigint":
      return { $bigint: value.toString() };
    case "function":
    case "symbol":
      throw new Error(`golden: cannot serialise ${typeof value} at ${at}`);
  }
  if (value instanceof Uint8Array) {
    return { $bytes: value.length, sha256: sha256(value) };
  }
  if (ArrayBuffer.isView(value)) {
    return numericSummary(value as unknown as ArrayLike<number>, value.constructor.name);
  }
  if (value instanceof Date) return { $date: value.toISOString() };
  if (value instanceof Map) {
    return { $map: [...value.entries()].map(([k, v], i) => [canonicalize(k, `${at}<k${i}>`), canonicalize(v, `${at}<v${i}>`)]) };
  }
  if (value instanceof Set) {
    return { $set: [...value].map((v, i) => canonicalize(v, `${at}<${i}>`)) };
  }
  if (Array.isArray(value)) {
    if (value.length > LONG_ARRAY && value.every((v) => typeof v === "number")) {
      return numericSummary(value as number[], "Array");
    }
    return value.map((v, i) => canonicalize(v, `${at}[${i}]`));
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as object).sort()) {
    out[key] = canonicalize((value as Record<string, unknown>)[key], `${at}.${key}`);
  }
  return out;
}

/** Paths where two canonical values differ (first `limit`). */
export function diffPaths(a: unknown, b: unknown, at = "$", out: string[] = [], limit = 25): string[] {
  if (out.length >= limit) return out;
  if (Object.is(a, b)) return out;
  const isObj = (v: unknown) => v !== null && typeof v === "object";
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) {
    out.push(`${at}: ${JSON.stringify(b)} → ${JSON.stringify(a)}`);
    return out;
  }
  const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
  for (const key of keys) {
    diffPaths(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
      Array.isArray(a) ? `${at}[${key}]` : `${at}.${key}`,
      out,
      limit,
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Per-weather-year kernel record
// ---------------------------------------------------------------------------

/**
 * Main kernel result: per-year baseline, PV and load in full; the per-size
 * rows of each year as one hash (B4 requires them bit-identical).
 */
export function kernelRecord(result: PhysicalKernelResult): unknown {
  return {
    batteryModelVersion: result.batteryModelVersion,
    batterySizes: result.batterySizes,
    years: result.years.map((y) => {
      const { batteries, ...rest } = y;
      const rowsCanonical = canonicalize(batteries);
      return {
        ...(canonicalize(rest) as Record<string, unknown>),
        batteriesSha256: createHash("sha256")
          .update(JSON.stringify(rowsCanonical))
          .digest("hex"),
      };
    }),
  };
}

/**
 * EV-first audit for one kernel call: per weather year the 0 kWh
 * self-consumption under the three baseline rules. `legacyKwh` (no marker,
 * Σmin(pv, load)) and `v2Kwh` (Σmin(pv, load − evGridOnly)) use the EV plan of
 * the battery runs; `correctedKwh` is the kernel's v3 value from the plan
 * without standby reservation. `gridOnlyKwh` and `gridOnlyWithoutStorageKwh`
 * are the grid top-ups of the two plans.
 */
export function evFirstBaselineAudit(
  call: KernelCall,
  legacyEigenverbrauch: (load: number[], pv: number[]) => number,
): {
  year: number;
  legacyKwh: number;
  v2Kwh: number;
  correctedKwh: number;
  gridOnlyKwh: number;
  gridOnlyWithoutStorageKwh: number;
}[] {
  const grid = call.params.getEvGridOnlyForYear;
  const withoutStorage = call.params.getEvFirstWithoutStorageForYear;
  if (!grid || !withoutStorage) {
    throw new Error("golden: kernel call has no EV-first series");
  }
  return call.result.years.map((y) => {
    const load = call.params.getLoadForYear(y.year);
    const pv = call.params.getPvForYear(y.year);
    const gridOnly = grid(y.year);
    if (!gridOnly) throw new Error(`golden: missing grid-only series for ${y.year}`);
    let gridOnlyKwh = 0;
    for (const v of gridOnly) gridOnlyKwh += v;
    let v2Kwh = 0;
    for (let i = 0; i < load.length; i++) v2Kwh += Math.min(pv[i], load[i] - gridOnly[i]);
    let gridOnlyWithoutStorageKwh = 0;
    for (const v of withoutStorage(y.year).evGridOnlyKwh) gridOnlyWithoutStorageKwh += v;
    return {
      year: y.year,
      legacyKwh: legacyEigenverbrauch(load, pv),
      v2Kwh,
      correctedKwh: y.selfConsumptionWithoutStorageKwh,
      gridOnlyKwh,
      gridOnlyWithoutStorageKwh,
    };
  });
}

// ---------------------------------------------------------------------------
// Compare / update
// ---------------------------------------------------------------------------

export function goldenUpdateRequested(): boolean {
  return process.env.SPEICHER_GOLDEN_UPDATE === "1";
}

/**
 * Compares `snapshot` with `__golden__/<name>.json`. In update mode the
 * file is (re)written instead. Returns the differing paths (empty = equal).
 */
export function compareWithGolden(name: string, snapshot: unknown): string[] {
  const file = path.join(GOLDEN_DIR, `${name}.json`);
  const canonical = canonicalize({ format: GOLDEN_FORMAT, case: name, snapshot });
  if (goldenUpdateRequested()) {
    mkdirSync(GOLDEN_DIR, { recursive: true });
    writeFileSync(file, `${JSON.stringify(canonical, null, 1)}\n`);
    return [];
  }
  if (!existsSync(file)) {
    throw new Error(`golden file missing: ${file} (run with SPEICHER_GOLDEN_UPDATE=1 once, then review)`);
  }
  const stored = JSON.parse(readFileSync(file, "utf8")) as unknown;
  return diffPaths(canonical, stored);
}

/** Report-only progress hook: yields a macrotask so birpc keeps working. */
export async function yieldToEventLoop(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}
