# Speicherwert B11 worker — Vercel Preview check (bench branch only)

Branch `bench/speicherwert-worker`, based on `33a5f15` (B11 calculation flow with
worker-thread blocks). Not for merge. The other apps' `vercel.json` disable Git
deployments for `bench/**`, so only the `speicherwert` project builds a Preview.

Endpoint (404 unless `VERCEL_ENV=preview`; locally only with
`SPEICHERWERT_BENCHMARK_LOCAL=1`):

- `GET /api/benchmark/block?window=1-5|6-10|11-15[&mode=worker|inline][&payloads=1]`
  runs the real `runNextJobBlock` with `processWorkerBlockComputer()` — the same
  worker computer, bundled `worker-dist/block-worker.mjs` and entry point as the
  block route `/api/jobs/[jobId]/block` — against an in-memory stand-in for the
  block's database RPCs (load job, load source PV, acquire/renew/release lease,
  store header/years). Job and stored source PV: the B7 combined-case fixture
  (`src/benchmark/combinedFixture.json`, PV sha256 `c91e11f9…`). No database,
  no credentials, no network. `mode=inline` uses the inline computer (pre-worker
  path) for a same-deployment reference.
- `GET /api/benchmark/block?ping=1` and `GET /api/benchmark/ping`: lightweight
  answers with the instance id, to probe responsiveness during an active block.

Reported per block: wall time, process-wide RSS (main + worker thread; sampled
every 25 ms, `maxRSS`, cgroup `memory.peak` when readable), main-thread
event-loop delay, lease renewals, worker log events, bundled worker asset,
per-year content hashes, ledger validation, runtime build id
(`vercel:<VERCEL_DEPLOYMENT_ID>:node-<version>-<arch>`), optional payloads for
cross-build comparison (`compareAcrossBuilds`, 1e-6 kWh/EUR).
