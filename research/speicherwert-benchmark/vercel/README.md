# Speicherwert five-year-block benchmark on Vercel (bench branch only)

Branch `bench/speicherwert-vercel-chunk`, based on `origin/feat/speicherwert` (`291f7b2`).
Not for merge. Measures one Speicherwert chunk (5 operating years × 28 capacities ×
15 weather years) on a Vercel **Preview** deployment of the `speicherwert` project.

- Endpoint: `GET /api/benchmark/chunk?window=1-5|6-10|11-15` (`apps/speicherwert/src/app/api/benchmark/chunk/route.ts`),
  `maxDuration = 300`, Node.js runtime.
- Gate (`src/benchmark/gate.ts`): open only when `VERCEL_ENV=preview`; 404 in Production and
  whenever `VERCEL_ENV` is missing on Vercel. Locally only with `SPEICHERWERT_BENCHMARK_LOCAL=1`.
  Preview URLs are additionally behind the project's Deployment Protection.
- No database: `src/benchmark/runChunkBenchmark.ts` runs the unchanged `runJobChunk` of
  `@speicherwert/store` against an in-memory stand-in for its four RPCs
  (`load_speicherwert_job`, `load_calculation_pv_weather`, `store_speicherwert_ledger_header`,
  `store_speicherwert_ledger_year`). The project's Preview environment has no Supabase variables.
- Fixture (`src/benchmark/combinedFixture.json`, built by `buildFixture.ts` from the local B7
  PVGIS replay archive): frozen job summary (`buildJobInput`) and the stored source PV row in the
  SPEICHERGRENZE format (`encodePvWeather`, 15 weather years). B7 "combined" case: 3 roofs
  6/3/3 kWp (S/E/W, 35°), Luft/Wasser 4000 kWh, storage-first EV commuter, 5000 kWh, reserve 1 kWh,
  Munich reference point.
- Result hashes: `contentSha256` of every gzip-encoded ledger year (the value stored in
  `speicherwert_ledger_years.content_sha256`) and of the header; `blockSha256` over both.
- `localReplay.ts`: same function locally (`-- <window> <runs>`), and `-- b7` checks that the
  fixture reproduces the B7 single-run SHA `72b23e89…`.
- The other apps' `vercel.json` disable Git deployments for `bench/**` so this branch builds
  only the speicherwert Preview.
