// Cross-build ledger comparison (1e-6 kWh/EUR) of two Speicherwert benchmark runs.
// Usage, from this directory: node compare.mjs payloads/<a>.json payloads/<b>.json
// Inputs: JSON files with a top-level `payloads` array of { operatingYear (null = header),
// payloadBase64 } — saved responses of GET /api/benchmark/block?...&payloads=1 (bench branch).
// `payloads/` is local only (gitignored); see REPORT.md › Files. Needs Node >= 23.6 (type stripping).
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { compareAcrossBuilds } from "../../../packages/speicherwert-store/src/crossBuildCompare.ts";

const load = (p) => {
  const r = JSON.parse(readFileSync(p, "utf8"));
  if (!r.payloads) throw new Error(`${p}: no payloads`);
  return new Map(r.payloads.map((x) => [x.operatingYear ?? "header", JSON.parse(gunzipSync(Buffer.from(x.payloadBase64, "base64")).toString("utf8"))]));
};
const [a, b] = [load(process.argv[2]), load(process.argv[3])];
const keys = [...new Set([...a.keys(), ...b.keys()])];
let allEqual = true;
for (const k of keys) {
  if (!a.has(k) || !b.has(k)) { console.log(k, "missing in one side"); allEqual = false; continue; }
  const c = compareAcrossBuilds(a.get(k), b.get(k));
  allEqual &&= c.equal;
  console.log(String(k).padEnd(7), "equal", c.equal, "structDiffs", c.structure.differenceCount,
    "compared", JSON.stringify(c.numeric.compared), "differing", JSON.stringify(c.numeric.differing),
    "maxAbs", JSON.stringify(c.numeric.maxAbsDiff), "violations", c.numeric.violationCount);
  if (c.structure.differenceCount) console.log("  ", JSON.stringify(c.structure.differences.slice(0, 3)));
}
console.log("ALL-EQUAL-WITHIN-TOLERANCE", allEqual);
