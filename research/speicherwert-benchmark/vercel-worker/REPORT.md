# Speicherwert B11 block worker — Vercel Preview check (2026-12-15)

Result: **passed.** The default Vercel build contains the worker bundle; the
worker starts in a Vercel function and computes the combined storage-first case
for years 1–5 and 11–15 with passing validation and cross-build parity; the
instance answers lightweight requests while a block runs; the runtime build id
matches the deployment.

## Setup

- Bench branch `bench/speicherwert-worker` @ `4056182` (not for merge), on top of
  `33a5f15` (B11 calculation flow with worker-thread blocks). Its endpoint
  `GET /api/benchmark/block` runs the real `runNextJobBlock` with
  `processWorkerBlockComputer()` — the worker computer, bundled
  `worker-dist/block-worker.mjs` and entry point of `/api/jobs/[jobId]/block` —
  against an in-memory stand-in for the block's database RPCs and the B7
  combined-case fixture (3 roofs, Luft/Wasser 4000 kWh, storage-first EV,
  reserve 1 kWh; PV sha256 `c91e11f9…`). No database, credentials or network.
  `mode=inline` runs the pre-worker inline computer on the same deployment.
  Preview-only gate (404 unless `VERCEL_ENV=preview`).
- Vercel project `speicherwert` (Hobby, Fluid compute, `iad1`, default timeout
  300 s); Preview deployment `dpl_2gbzW76UGwSEUoziwCj7xp3zfL6H`, built by
  pushing the bench branch. Access via a temporary deployment-scoped shareable
  link (owner-approved), revoked after the run; the deployment was then deleted
  (see Access).
- Runtime: Node v24.24.0 linux x64, 1 vCPU "Intel Xeon Processor @ 2.50GHz",
  cgroup memory.max 2 GiB.

## Build

Vercel ran its auto-detected `npm run build` (project Build Command unset):
`npm run build:worker && next build` →
`[build-block-worker] worker-dist/block-worker.mjs: 67 inputs, 2.4 MB` →
`next build`. At runtime the function had
`.next/server/assets/block-worker.21ac67a6.mjs` — the same hash as the local
production build of `33a5f15`.

## Runs (one instance `e7af8452`, invocations 1–5; `results.jsonl`)

| Run | Wall time | RSS peak sampled / maxRSS (main + worker) | cgroup memory.peak after run* | Validation | Worker log |
|---|---|---|---|---|---|
| 1–5 worker, first call on instance | 74.0 s | 581 / 581 MiB | 607 MiB | passed, 2100 rows | start → done 73.8 s |
| 1–5 worker | 73.6 s | 598 / 600 MiB | 627 MiB | passed | start → done 73.4 s |
| 11–15 worker | 77.0 s | 602 / 605 MiB | 633 MiB | passed | start → done 76.8 s |
| 11–15 worker | 75.6 s | 592 / 605 MiB | 633 MiB | passed | start → done 75.5 s |
| 11–15 inline (reference) | 80.2 s | 585 / 701 MiB | 727 MiB | passed | — |

\* memory.peak is the instance's lifetime peak (monotonic).

- Lease: 4–5 renewals and one release per block (renewal interval 15 s).
- Main-thread event-loop delay during worker blocks: max 24–59 ms, p99 14 ms.
  During the inline block the loop never turned (0 samples).
- Timing vs B7 (inline, Xeon 2.9 GHz: 49.5–53.1 s): this instance was slower;
  the inline path on the same instance took 80.2 s and reproduced the B7 hashes
  exactly, so the difference is the host, not the worker. 77 s is ≈ 3.5× below
  the 270 s worker timeout and 300 s maxDuration. Wall time per block on Vercel
  therefore varies by host (≈ 50–80 s observed).

## Lightweight requests during a block

Client: Germany → `iad1`, new TLS connection per request (≈ 350 ms network
baseline).

- `GET /api/benchmark/block?ping=1` during the 4 worker blocks: 58/58 HTTP 200,
  all served by the busy instance (`activeBlock` set), median 375–435 ms per
  block, max 518 / 1049 / 1776 / 3866 ms (one outlier each in three blocks).
- Same period, `GET /api/benchmark/ping` (separate function instance, idle):
  median 381–398 ms, max up to 1388 ms. The busy instance answered as fast as
  an idle one apart from single outliers.
- During the inline block Vercel routed every ping to another instance
  (`b7f81dc6`); the blocked instance served none.

## Build id

`simulationBuildId` = `vercel:dpl_2gbzW76UGwSEUoziwCj7xp3zfL6H:node-v24.24.0-x64`;
`VERCEL_DEPLOYMENT_ID` = `dpl_2gbzW76UGwSEUoziwCj7xp3zfL6H` (= deployment id from
the Vercel API), `VERCEL_ENV=preview`, commit `4056182`.

## Parity (`compareAcrossBuilds`, 1e-6 kWh / 1e-6 EUR; `compare.mjs`)

| Comparison | Result |
|---|---|
| 1–5 worker (Vercel) vs B7 Vercel payloads (`bench/speicherwert-vercel-chunk`, inline) | equal within tolerance; no structural difference; header identical; max 3.6e-12 kWh |
| 11–15 worker (Vercel) vs 11–15 inline (same Preview) | equal within tolerance; max 3.6e-12 kWh |
| 11–15 inline (this Preview) vs B7 Vercel 11–15 | bit-identical hashes (`5011fe8a…`, all five year hashes) |
| Vercel worker vs local M1 worker (1–5, 11–15) | equal within tolerance |
| local worker vs local inline (11–15, same process) | equal within tolerance; max 3.6e-12 kWh |

Worker block hashes on Vercel are stable per window (`4a640fec…` for 1–5,
`a9e0a60e…` for 11–15) and differ in the last bits from the inline (Turbopack)
path: the worker is a separate esbuild bundle. In the app only the worker
computes, so all blocks of one deployment come from the same bundle (and the
build pin keeps jobs within one deployment).

## Access

- Before creating the link: no protection-bypass record on any alias or on the
  119 most recent deployment URLs of the account (no active link revoked).
- Link revoked via API (HTTP 200, record gone; later scans: no records).
  **Immediate verification failed:** right after revocation a fresh client with
  the old share parameter and the client holding the exchanged cookie still got
  HTTP 200. Secret and cookie were held in memory only and discarded, so a
  delayed re-test was not possible.
- Closure: the Preview deployment was deleted (owner-approved). API: DELETE →
  `state: DELETED`; GET deployment → 404 `not_found`; listed only with
  `state=DELETED`. Both hostnames (deployment URL and branch alias
  `speicherwert-git-bench-speicher-cf6ad1-…`) answer 404 `DEPLOYMENT_NOT_FOUND`
  on `/api/benchmark/block?ping=1`, `/api/benchmark/ping` and `/` — confirmed
  deletion, not a login redirect.

## Not covered

- Database round trip on Vercel (real RPCs, lease timing against the database
  clock), the flag-on user flow, browser reload on Vercel, worker crash on
  Vercel. These are the rollout steps in `docs/deploy.md` (steps 1–5).
- Concurrent blocks of different users on one Fluid instance (the per-instance
  slot answers `busy`; not exercised on Vercel).

## Files

- `results.jsonl` — one line per run (Vercel and local M1 reference): timing,
  memory, event-loop delay, lease, worker events, hashes, validation, build id,
  runtime and the ping probes; without payloads (committed).
- `payloads/` — **local only, gitignored** (~2 MB): the gzip/base64 ledger
  payloads of the runs that requested them (`vercel-preview-1-5-worker-cold`,
  `vercel-preview-11-15-worker-1`, `vercel-preview-11-15-inline`,
  `local-m1-next-start-{1-5,11-15-worker,11-15-inline}`) and the B7 reference
  `b7-vercel-preview-1-5-inline.json`. To regenerate, run the bench branch
  endpoint with `&payloads=1` and keep the response JSON.
- `compare.mjs` — `node compare.mjs payloads/<a>.json payloads/<b>.json` from
  this directory (Node ≥ 23.6; on Node 22 add `--experimental-strip-types`).
  Each file needs a top-level `payloads` array of
  `{ operatingYear (null = header), payloadBase64 }`, i.e. a saved benchmark
  response with `payloads=1` or a file in `payloads/`. It imports
  `compareAcrossBuilds` from `packages/speicherwert-store/src/crossBuildCompare.ts`
  by relative path.
