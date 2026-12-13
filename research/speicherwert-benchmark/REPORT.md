# B7 — Speicherwert operating-year workload benchmark

Date 2026-12-13. Code: `packages/energy-simulation` (B6) on the B4/B5/B6 working tree (uncommitted).

**Owner decision (2026-12-13, B8):**
- 3 × 5-year chunks are adopted provisionally for storage-first cases, pending a combined-case Vercel Preview measurement before the user flow is wired.
- `pvgis-fixtures/` stays local (gitignored); without it, the replay runs need one `record` run first.

**Status of the recommendation: PROVISIONAL.** All timings are local (Apple M1, 8 cores, 16 GiB, Node v25.2.1, `vite-node`). No production-like (Vercel) run was made.

## Workload

`simulateOperatingYears` with defaults:
- 28 nominal capacities (3–30 kWh) × 15 operating years × 15 weather years (2006–2020) = **6 300 battery-year simulations**;
- 30 kernel runs: 2 power classes × 15 operating years;
- ageing curve `usable-capacity-linear-100-80-70-v1`, mid-year sampling;
- dynamised H25 (production default) and PVGIS through `prepareScenario` with roof-fetch concurrency 1 (production default).

| Scenario | Inputs |
|---|---|
| no-ev | 4 500 kWh, one roof 6 kWp / 35° / south |
| heat-pump | + Luft/Wasser 3 500 kWh, heating + DHW |
| standardladen | + EV 15 000 km, unmanaged |
| ev-first | + EV PV-surplus, no phase mode, home 18:00–16:00, 3.7 kW (baseline v2) |
| storage-first | + EV PV-surplus, phase mode automatic |
| multi-roof | 12 kWp: 6 kWp south + 3 kWp east + 3 kWp west |
| combined | 5 000 kWh, 3 roofs (12 kWp), Luft/Wasser 4 000 kWh, storage-first EV, reserve 1 kWh |

**Location:** generic reference point (Munich city centre).

**PVGIS handling:**
- Fixed PVGIS responses: the real responses recorded once (`pvgis-fixtures/`, 3 requests, 37 MB raw, 5 MB gzip), replayed by exact URL. An unknown URL is an error.
- One process per run, so every first run is cold (fresh JIT and heap).

**Scripts:**
- `bench.ts` measures one scenario per run;
- `chunk.ts` runs one chunk per process and does the merge check;
- `scenarios.ts` defines the inputs;
- raw lines are in `results.jsonl`.

## Results — fixed PVGIS responses

Cold runs, one fresh process each:

| Scenario | Prepare (s) | Simulate + ledger (s) | Total (s) | Slowest kernel run (s) | Max RSS (MiB) | Peak heap (MiB) |
|---|---:|---:|---:|---:|---:|---:|
| no-ev | 0.78 | 4.74 | 5.52 | 0.50 | 556 | 211 |
| heat-pump | 0.84 | 4.07 | 4.90 | 0.38 | 528 | 217 |
| standardladen | 1.76 | 4.50 | 6.25 | 0.48 | 682 | 206 |
| ev-first | 1.91 | 4.11 | 6.02 | 0.39 | 667 | 224 |
| **storage-first** | 1.45 | **100.88** | **102.32** | 5.78 | 793 | 298 |
| multi-roof | 1.82 | 4.84 | 6.66 | 0.51 | 630 | 259 |
| **combined** | 2.41 | **118.21** | **120.62** | 7.36 | 883 | 330 |

**Repeats of the two slowest cases** (fresh processes):

| Scenario | Run | Total (s) | Max RSS (MiB) |
|---|---|---:|---:|
| combined | cold / repeat 2 / repeat 3 | 120.62 / 122.00 / 117.53 | 883 / 840 / 761 |
| storage-first | cold / repeat 2 / repeat 3 | 102.32 / 104.32 / 107.90 | 793 / 664 / 772 |

- The result SHA-256 is identical across all runs of a scenario (deterministic).
- Max RSS is the whole process, including `vite-node`. Peak V8 heap is ≤ 330 MiB.

**Why storage-first dominates:** storage-first EV is re-allocated for every one of the 6 300 (C_eff, weather year) pairs. That costs about 16 ms per battery-year, against about 0.7 ms without it. All other cases finish in about 5–7 s.

## End-to-end check with real PVGIS

Combined case, `record` mode, one process:

| | |
|---|---:|
| PVGIS fetch (3 roofs × 2006–2020, sequential, incl. download) | **39.9 s** |
| prepare without fetch | 3.1 s |
| simulate + ledger | 116.2 s |
| total in process / wall clock incl. process start | 159.2 s / 160.5 s |
| max RSS | 693 MiB |

- The result SHA-256 (`72b23e89…`) equals every replay run. The fixtures therefore reproduce the live result exactly.
- The fetch time is a single sample; PVGIS response times vary.

## Threshold assessment (180 s working threshold, 300 s limit)

The slowest realistic case is **combined**:
- 159 s locally including a real PVGIS fetch;
- 118–122 s with PV already available.

That is below 180 s on this machine, but with only about 20 s of margin. That margin is smaller than the plausible gap between an M1 core and a serverless vCPU, and smaller than PVGIS latency variation. A production-like slowdown of 1.15× or more on the CPU part pushes the end-to-end case above 180 s.

**Recommendation (provisional): do not run the full workload as one request; chunk it.**

## Chunking strategy and exactness check

**Strategy:**
1. Fetch PV once. Use the SpeicherGrenze source calculation's persisted PV series (`calculation_pv_weather`, sha256-pinned; the persistence choice is B9), or fetch it once and persist it. Never re-fetch PVGIS per chunk.
2. Split the operating years into **3 windows of 5 years** (1–5, 6–10, 11–15) with `operatingYearWindows(5)`. Each window is one request: `prepareScenario` from the same inputs and PV series, then `simulateOperatingYears({ operatingYears: window })`.
3. Merge with `mergeOperatingYearResults`. It throws if the parameters differ, if the 0 kWh baselines differ by a single bit, or if windows overlap.
4. Drive the windows from the browser with the existing continuation pattern (as in `continueRobustness.ts`). The windows are independent, so a failed window can be retried alone.

**Measured, combined case, one process per window:**

| Window | Prepare (s) | Simulate + ledger (s) | Total (s) | Max RSS (MiB) |
|---|---:|---:|---:|---:|
| 1–5 | 2.40 | 39.59 | 41.99 | 719 |
| 6–10 | 2.38 | 38.88 | 41.27 | 749 |
| 11–15 | 2.42 | 39.76 | 42.18 | 828 |

- **The merged result's SHA-256 equals the single-request run (`72b23e89…`): the ledger is preserved exactly.**
- This is also covered by `packages/energy-simulation/tests/operatingYearChunks.test.ts`: EV-first and storage-first, separately prepared scenarios, windows merged out of order, `toStrictEqual` plus identical JSON, and the rejection cases.

**Margin:**
- Each window is about 42 s locally. It stays under 180 s up to about 4.2× slower CPU.
- If the first window also fetches PVGIS (about 40 s), it stays under 180 s up to about 3.3× slower CPU.

## Limits of this benchmark

- Local only. Vercel CPU type, vCPU share and cold-start overhead are not measured. **Confirm in a production-like environment before B10/B11**: a preview deployment running the combined window.
- `vite-node` (dev transform) instead of the Next.js production bundle. The hot loops are plain JS in both cases.
- One real PVGIS sample. The fetch ran sequentially (concurrency 1); a higher concurrency would shorten it but is an environment setting.
- Storage-first EV allocation is the cost driver. An optimisation of the EV allocation is out of scope and would need its own approval.
