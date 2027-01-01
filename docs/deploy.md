# Deployment

Vercel settings that the repository layout depends on. Each application is a
separate Vercel project inside this monorepo.

## Vercel project `speicher-physik`

> **Warning**
> Vercel project `speicher-physik`: Root Directory = `apps/speicher-physik`.
> Do not configure Output Directory manually.

| Setting | Value |
|---|---|
| Root Directory | `apps/speicher-physik` |
| Build Command | leave to Vercel / Framework Preset auto-detection — no custom workspace command |
| Output Directory | do not set manually — auto-detected |
| Static assets | `apps/speicher-physik/public` |

The repository root also contains a `public/` directory. It belongs to an
unrelated leftover Next.js skeleton and must never serve this project.

### Domains

`speichergrenze.pvnavigator.de` is the canonical domain of this project since
2026-12-26 (assigned to Vercel project `speicher-physik`; DNS zone
`pvnavigator.de` is on Vercel DNS, certificate `*.pvnavigator.de`). The former
`speicher.pvnavigator.de` stays assigned to the same project and is configured
as a permanent (308) redirect to the new host, with path and query preserved.
The shared auth cookie domain `.pvnavigator.de` covers both hosts. The origin
default lives in `@pv-auth/session` (`redirects.ts`), so the Hub and SPEICHERWERT
pick the new host up with their next deployment; no environment variable names
the SPEICHERGRENZE origin on Vercel (`NEXT_PUBLIC_SPEICHER_GRENZE_URL` is unset).
Historic entries below keep the host that was valid at the time.

From B11 (deployed 2026-12-15 with release `24c04b1`; migration
`20261214120000` applied to production), the SPEICHERGRENZE server also needs `SUPABASE_SERVICE_ROLE_KEY` (server-only,
Sensitive, never `NEXT_PUBLIC_*`) to write the Speicherwert source provenance
record after each calculation and on the robustness continuation. Without it
calculations still complete and save, but get no record, so Speicherwert
asks for a new calculation (logged: `Calculation provenance not recorded`).

### Temporary notice: scheduled PVGIS interruption (23 Dec 2026 – 3 Jan 2027)

The European Commission (JRC) announced that PVGIS (web application and API)
is unavailable from 23 December 2026 to 3 January 2027 inclusive, with
resumption expected on 4 January 2027. While it lasts, `/calculate` of this
project shows the planned-maintenance notice „Neue Berechnungen vorübergehend
nicht verfügbar.“ instead of the form, also for signed-out visitors (they are
not sent to sign-in first). The window lives in one place,
`apps/speicher-physik/src/lib/pvgisInterruption.ts` (`startsAt` 2026-12-22T23:00Z,
`endsAt` 2027-01-03T23:00Z, i.e. 4 January 2027 00:00 Europe/Berlin, end
exclusive). It is evaluated on every request (`src/middleware.ts` and
`calculate/layout.tsx`; the segment is `force-dynamic`, responses are
`Cache-Control: private, no-store`), so the form returns after the end without a
deployment. Saved calculations, results, PDFs, Methodik and SPEICHERWERT are
not affected. If PVGIS stays down after the window, the regular explicit
calculation error applies. After the window the notice, the helper and the
middleware condition can be removed in a normal cleanup commit.

## Vercel project `speicherwert`

Status (B11, 2026-12-16): release `24c04b1` is live with the calculation
flow enabled on Production (rollout status below). Before that (B10,
2026-12-14) the app was a skeleton (session reader, one placeholder page, no
calculation). Owner decisions for the B10
deployment: own Vercel project `speicherwert`, `speicherwert.pvnavigator.de`
as the **only** custom domain (no separate Preview hostname), and
`feat/speicherwert` as the project's Production Branch until the feature is
merged to `main`.

> **Warning**
> Same rule as `speicher-physik`: Root Directory = `apps/speicherwert`.
> Do not configure Output Directory manually.

| Setting | Value |
|---|---|
| Project | own Vercel project `speicherwert`, same Git repository as the other apps |
| Framework Preset | Next.js |
| Root Directory | `apps/speicherwert` |
| Include files outside the Root Directory in the Build Step | enabled (Vercel default); the app imports workspace packages from `packages/` |
| Install / Build Command | leave to Vercel auto-detection — no custom workspace command |
| Output Directory | do not set manually — auto-detected |
| Static assets | none (`apps/speicherwert/public` was removed on 2026-12-27 with the landing redesign: the landing page uses inline SVG and `next/font` only; the middleware matcher is unchanged) |
| Production Branch | `feat/speicherwert` (for now; switch to `main` after the merge). Since 2026-12-27 both branches point to `7757aec` (before: `24c04b1`, `0bb5174`, `c318b58`, `b149a40`); the setting itself is unchanged |
| Custom domain | `speicherwert.pvnavigator.de` only (Production) |

Local equivalents: `npm run dev:speicherwert` (port 3002),
`npm run build:speicherwert`.

**Block worker (B11).** The app's `build` and `dev` scripts first run
`scripts/build-block-worker.mjs` (esbuild, devDependency of the app), which
bundles the simulation worker into `apps/speicherwert/worker-dist/block-worker.mjs`
(generated, gitignored). `next build` then copies it to
`.next/server/assets/block-worker.<hash>.mjs` and lists it in the file trace of
`/api/jobs/[jobId]/block`. Vercel's auto-detected build runs `npm run build`,
so no custom Build Command is needed; a custom command that calls `next build`
directly would skip the worker bundle (the block route then fails with
`PVN_SPEICHERWERT_WORKER_FAILED`). Verified on a Vercel Preview (2026-12-15,
see below): the default build produces the bundle, the asset is deployed with
the function and the worker thread starts there.

### Environment variables (names only; values never in the repository)

| Name | Production | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | required | bare project origin, identical to the Hub (`docs/auth.md`); inlined at build time |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | required | identical to the Hub |
| `NEXT_PUBLIC_HUB_URL` | optional | Hub origin for the login/logout links; default `https://pvnavigator.de` in production builds |
| `AUTH_COOKIE_DOMAIN`, `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` | optional | if set, only `.pvnavigator.de` |
| `SPEICHERWERT_SAMPLE_REPORT` | **do not set** | `1` serves the sample report at `/beispiel` (local review: `SPEICHERWERT_SAMPLE_REPORT=1 npm run start --workspace=apps/speicherwert`); unset, the route answers 404 outside `next dev` |
| `SPEICHERWERT_CALCULATION_ENABLED` | **set to `1` on Production** (2026-12-16, rollout step 5); not set for Preview or Development | exactly `1` enables `/berechnung/[id]`, the start-page list and `/api/jobs*`; unset (default), pages and API answer 404. Even when set, every calculation request is refused (503) while the readiness check fails; each fresh readiness evaluation is logged as `[speicherwert] readiness {…}` (ready flag, problems, build-id source and build id; never the key) |
| `SUPABASE_SERVICE_ROLE_KEY` | required from B11; set on Production (Sensitive, 2026-12-15) | server-only, marked Sensitive, never `NEXT_PUBLIC_*`, never imported by client code; used only for the Speicherwert write RPCs (`docs/internal/speicherwert-model.md` §8c) |
| `VERCEL_DEPLOYMENT_ID` | system variable (from B11) | simulation build id of a deployment (`vercel:<id>:node-<version>-<arch>`); needs the project setting "Automatically expose System Environment Variables" (on for `speicherwert`, checked 2026-12-15). Present at function runtime on a Preview deployment (2026-12-15, worker Preview check below) and on Production (readiness check, rollout status below); without it a calculation fails explicitly |
| `SPEICHERWERT_SIMULATION_BUILD_ID` | **do not set** on Vercel (ignored there) | local runs only (`next dev`, local production build): names the simulation build; change it whenever the code or build changes, otherwise a pending job could be continued by different code |

On the **Hub** project, `NEXT_PUBLIC_SPEICHERWERT_URL` overrides where
`next=speicherwert` / `returnTo=speicherwert` lead (default
`https://speicherwert.pvnavigator.de`).

### Hub dependency and limits

- **Hub alias:** the return to `speicherwert.pvnavigator.de` after Hub
  sign-in/sign-out needs the `speicherwert` alias in `@pv-auth/session`
  (`redirects.ts`) in the **deployed Hub** (production follows `main`).
  Live and verified by the owner with a real account (2026-12-15).
- **Workspace alias (2026-12-26):** the sign-in links on `/berechnung` (button
  „Anmelden und auswählen“ and the header „Anmelden“) use
  `next=speicherwert-berechnung`, which resolves to
  `https://speicherwert.pvnavigator.de/berechnung`. `next=speicherwert` stays
  the landing page `/`. The alias lives in `@pv-auth/session` and is therefore
  part of the **Hub** deployment (`main`). **Deploy the Hub first, then
  SPEICHERWERT.** Until the Hub knows the alias, it falls back to
  `/konto/berechnungen` for an unknown `next` (safe, but the visitor does not
  return to SPEICHERWERT), so a SPEICHERWERT deployment ahead of the Hub only
  loses the return for that interval.
- **Sessions:** only `speicherwert.pvnavigator.de` receives the shared
  `.pvnavigator.de` cookie. Automatic `*.vercel.app` deployment URLs always
  show the signed-out state; there is deliberately no separate Preview
  hostname.
- **Database:** the repository knows one hosted Supabase project
  (production). The skeleton only calls `auth.getUser()` and writes nothing.
  From B11 the app writes Speicherwert rows; the Speicherwert migrations
  (`20261213120000`, `20261214120000`, `20261215120000`, `20261215130000`)
  were applied to the production database on 2026-12-15 (rollout step 1).

### B11 rollout order and runtime build-ID check

Every step needed its own approval; the real calculation flow stayed
disabled until step 5.

**Rollout status (release `24c04b1`, owner-approved step by step):**

| Step | Status |
|---|---|
| 1. Migrations | Done 2026-12-15. Linked project `ftxgcpebzrhvifjnjivm`; remote history ended at `20261206120000`; the dry run listed exactly the four files; after `supabase db push --linked` the history ends at `20261215130000` |
| 2. Service-role key | Done 2026-12-15 on `speicher-physik` and `speicherwert`: Sensitive, Production only, legacy `service_role` JWT of `ftxgcpebzrhvifjnjivm` (role and project ref checked before setting) |
| 3. Deploy SPEICHERGRENZE | Done 2026-12-15: `main` fast-forwarded `e91ed5c` → `24c04b1`, deployment `dpl_2tcQzN1AdsjYgQHmpJR5BzPoQy9K` on `speicher.pvnavigator.de`. First production calculation with a provenance record: `ab0b27a9-30a1-469c-99ca-679aa597f80f` (2026-12-16), assessed `valid` |
| 4. Deploy `speicherwert` + readiness | Done 2026-12-15: `feat/speicherwert` fast-forwarded `291f7b2` → `24c04b1`, deployment `dpl_FHhS37fFvrAf7J5UgGBEuU9NS9H3`; function log `ready: true`, `problems: []`, `buildIdSource: "vercel"`, `simulationBuildId` = `vercel:dpl_FHhS37fFvrAf7J5UgGBEuU9NS9H3:node-v24.24.0-x64` |
| 5. Flag | Done 2026-12-16: `SPEICHERWERT_CALCULATION_ENABLED=1` (Production only), redeploy of `24c04b1` as `dpl_21EDKP2BbPYFL2LruDypFoHQxsYL` (Ready, alias `speicherwert.pvnavigator.de` points to it; build ran `build-block-worker`). Readiness in its function log: `ready: true`, `problems: []`, build id `vercel:dpl_21EDKP2BbPYFL2LruDypFoHQxsYL:node-v24.24.0-x64` (differs from step 4, as required). Signed out: `/` shows the sign-in prompt, `POST /api/jobs` answers 401, `/beispiel` stays 404 |
| First live run | 2026-12-16, owner's account, source `ab0b27a9-…`: job `b109e500-6f3e-498a-a0e5-d63f94a1ad53` complete in 32 s (blocks 1–5, 6–10, 11–15 in the worker, 3.9–4.5 s each; this source has no storage-first EV), simulation build id of `dpl_21EDKP2B…`, years 1–15 stored, validation `passed`, ledger manifest recomputed in the database equals the stored `ledger_sha256`; one pricing (32 / 8 ct/kWh) on that ledger. **Repricing not yet verified:** no second `POST /api/jobs/[id]/pricing` reached the server (Vercel request log, 15:00–16:04 UTC) and no second pricing row exists |

Rollback of step 5: remove `SPEICHERWERT_CALCULATION_ENABLED` from the
Production environment and redeploy; pages and API answer 404 again, stored
jobs stay in the database.

1. Apply the four Speicherwert migrations to the production database in order
   (`supabase/README.md`, "Speicherwert jobs").
2. Set `SUPABASE_SERVICE_ROLE_KEY` (server-only, Sensitive) on the
   `speicher-physik` and `speicherwert` projects.
3. Deploy SPEICHERGRENZE; a new calculation must get a provenance record
   (no `Calculation provenance not recorded` in the function log).
4. Deploy `speicherwert` and run `checkSpeicherwertReadiness`
   (`@speicherwert/store`) **inside a function of that deployment** (the check
   reads the runtime environment, so a local run proves nothing about Vercel).
   Required: `ready: true`, `problems: []`, `buildIdSource: "vercel"`, and
   `simulationBuildId` = `vercel:<deployment id>:node-<version>-<arch>` with
   the deployment id shown for that deployment in the Vercel dashboard
   (`dpl_…`). `build-id-unavailable` means `VERCEL_DEPLOYMENT_ID` is not
   exposed at runtime; `service-role-key-missing`, `service-role-rejected`,
   `database-schema-missing` / `-outdated` or `database-unreachable` mean
   step 1 or 2 is incomplete. A second deployment must report a different id.
5. Only then set `SPEICHERWERT_CALCULATION_ENABLED=1` (separate approval).

**Vercel Preview check of the worker: done (2026-12-15).** Database-free
bench branch `bench/speicherwert-worker` (`4056182` on top of `33a5f15`, not
for merge): the real `runNextJobBlock` with `processWorkerBlockComputer()`
against an in-memory stand-in for the block RPCs and the B7 combined
storage-first fixture, on Preview deployment `dpl_2gbzW76U…` (deleted after
the check). Default build: `npm run build` ran `build-block-worker` before
`next build`; the function had `block-worker.21ac67a6.mjs`. Years 1–5 and
11–15: worker start → done once per call, 73.6–77.0 s per block (1 vCPU Xeon
2.5 GHz; the inline path took 80.2 s on the same instance, B7 measured
≈ 50 s on a 2.9 GHz host), RSS of main + worker ≤ 605 MiB, cgroup peak
≤ 633 MiB of 2 GiB, validation passed (2100 rows), parity with the B7 Vercel
ledger within 1e-6 kWh (max 3.6e-12 kWh). During every block the busy
instance answered lightweight requests (58/58 HTTP 200, median ≈ 0.4 s from
Germany, the same as an idle instance; main-thread event-loop delay ≤ 59 ms).
Runtime build id `vercel:dpl_2gbzW76U…:node-v24.24.0-x64` matched the
deployment. Report and data: `research/speicherwert-benchmark/vercel-worker/`.
Not covered there (database-free): the real database round trip, the
flag-on user flow and a worker crash on Vercel — these are checked with
steps 1–5 above.

The readiness check runs inside the deployment when the calculation start page
`/berechnung` is rendered (since 2026-12-26 the landing page owns `/`; also while
the flag is unset; nothing is shown, only logged) and on
every page render and API request of the calculation flow (cached per
instance: 60 s when ready, 10 s when not). Step 4 is therefore read from the
function log of a request to `/berechnung` before the flag is set (`/` is the
public landing page and runs no readiness check). There is no separate
readiness route.

### Battery model 1.3.1 (reserve maintenance, corrected charging boundary): migration and release order

**Status: released to production on 2026-12-27 (commit `7757aec`).** The
release took production from battery model 1.2.0 directly to 1.3.1: 1.3.0
(automatic reserve maintenance) was never released, and 1.3.1 adds the
corrected normal charging boundary (`speicher-physics-model.md`, „Ladegrenze
der Normalladung (Modell 1.3.1)“). Migration
`20261226120000_speicherwert_source_battery_model_1_3_1.sql` was written for
1.3.0 (as `…_battery_model_1_3_0.sql`) and corrected to 1.3.1 and renamed
(2026-12-27) before it reached any shared or production database. Its version
`20261226120000` is unchanged, and there is no intermediate 1.3.0 step. No
temporary dual-version source policy exists or is planned: the source policy
stays strict.

**Production release record (2026-12-27, owner-approved, sequence below).**
All times UTC; the SPEICHERWERT calculation flow was unavailable for about six
minutes (10:36:45 push of `main` → 10:42:58 first `ready:true`). No rollback
was needed; the prepared rollback SQL was not executed.

| Step | Result |
|---|---|
| 0 Pre-flight | `main` and `feat/speicherwert` at `b149a40`, fast-forward to `7757aec`; linked project `pvnavigator` (`ftxgcpebzrhvifjnjivm`) = the Supabase project of all three apps' Production `NEXT_PUBLIC_SUPABASE_URL`; `supabase migration list --linked` ended at `20261217120000`; `db push --linked --dry-run` listed only `20261226120000_speicherwert_source_battery_model_1_3_1.sql` |
| 1 `main` → `7757aec` | Production READY: `speicher-physik` `dpl_EuZGCtUF7nNpg5NqDwe5C2Fcgv5Y`, `pvnavigator-web` `dpl_BprfXmGnmCFD5Tu1E3tiRMDgiT9n`, `pvshadow` `dpl_DzzQNG8DUWcwyLGPRsskm1a5qAxZ`, `speicher-wirtschaft` `dpl_9B1BrXeRMrcWt2USZANwVfiaNJip`; `speichergrenze.`/`speicher.pvnavigator.de` and `pvnavigator.de`/`www.` serve them |
| 2 `feat/speicherwert` → `7757aec` | Production READY: `speicherwert` `dpl_DTysJoNZgJvvft8U2PbChsXpicsB` (`speicherwert.pvnavigator.de`); log `readiness {"ready":false,"problems":["database-schema-outdated"],"buildIdSource":"vercel"}`, `POST /api/jobs` 503 (intended fail-closed state) |
| 3 `supabase db push --linked` | `20261226120000` applied; migration list 32/32 local = remote; `private.speicherwert_assess_source` accepts `'1.3.1'` (no longer `'1.2.0'`); `speicherwert_server_readiness()` marker `speicherwert-server/3`, `sourceBatteryModelVersion` `1.3.1`, execute for `service_role` only (not `anon`/`authenticated`); row counts of all 22 tables in `public`/`private` unchanged |
| 4 Readiness | log `readiness {"ready":true,"problems":[],"buildIdSource":"vercel"}`; anonymous `POST /api/jobs` now 401 (passes the readiness gate, stops at the session) |

Production smoke tests (anonymous HTTP, 2026-12-27): SPEICHERGRENZE `/`,
`/calculate` (PVGIS maintenance notice), `/methodik`, its three articles and
`/methodik/referenz` (stamp „Batteriemodell 1.3.1“) 200; `speicher.` → 308 to
`speichergrenze.`; a stored 1.2.0 report `/result/<id>` → 307 to Hub sign-in;
Hub `/`, `/anmelden`, `/konto-erstellen`, `/auth/bestaetigt` 200, `/konto*` →
sign-in, `/auth/callback` without code → 303 error page; SPEICHERWERT `/` and
`/berechnung` 200, `/beispiel` 404 (intended). Runtime logs of all five
projects: no errors besides the expected readiness lines; three Recharts
container-size warnings while rendering Methodik articles this release did not
change.

**Still open (not verified in production):** signed-in browser checks (opening
an old report and its PDF, Hub „Meine Berechnungen“, reopening one of the two
saved 1.2.0 evaluations); a new SPEICHERGRENZE report with
`battery_model_version 1.3.1` and an end-to-end SPEICHERWERT job (step 5 below):
both need PVGIS, unavailable until 4 January 2027. Until then every stored
source is 1.2.0 or older and SPEICHERWERT shows „Neuberechnung nötig“ for it.

**What the migration changes (one transaction).**
1. `private.speicherwert_assess_source`: literal `'1.2.0'` → `'1.3.1'`; body
   otherwise identical to `20261213120000`, `revoke` repeated. Called only by
   `create_speicherwert_job` and `check_speicherwert_eligibility` (Hub). Block
   writes, lease, finalize, pricing, loading a priced job and
   `list_speicherwert_evaluations` do not call it.
2. `public.speicherwert_server_readiness()`: marker `speicherwert-server/2` →
   `/3`, new field `sourceBatteryModelVersion: "1.3.1"`, migration list extended.
   Same attributes, `revoke`/`grant` repeated (`service_role` only).

No table, row, policy or other grant changes.

**Readiness behaviour (`checkSpeicherwertReadiness`).** `ready` needs marker `/3`
**and** `sourceBatteryModelVersion` = the build's `BATTERY_MODEL_VERSION`.
Otherwise the problem is `database-schema-outdated`. Consequences:

| Database | SPEICHERWERT build | Readiness | Calculation flow (`/berechnung*`, `/api/jobs*`) | Saved evaluations |
|---|---|---|---|---|
| without migration (`/2`) | 1.3.1 | not ready: `database-schema-outdated` | unavailable (503 / „nicht verfügbar“, retry button) | open (served before the gate) |
| with migration (`/3`) | 1.2.0 (before the release, expects `/2`) | not ready: `database-schema-outdated` | unavailable | open |
| with migration (`/3`) | 1.3.1 | ready | normal | open |
| without migration (`/2`) | 1.2.0 | ready (before the release) | normal | open |

The previous probe (`/2` only) reported `ready` for a 1.3.1 build on a database
without the migration; that gap is closed. A failing result is cached 10 s, a
passing one 60 s per instance, so the log line `[speicherwert] readiness {…}`
changes within about a minute of the last step. Unfinished jobs of the old build
cannot continue while the flow is unavailable; after the final step they
answer `restart-required` (pinned build) and start again on the new build.

**Other applications.** SPEICHERGRENZE and the Hub never call the readiness
probe. The Hub only calls `check_speicherwert_eligibility` (the DB source
policy): before the migration it marks new 1.3.1 calculations „Neuberechnung
nötig“, after the migration 1.2.0 calculations (it never hides a saved
evaluation). SPEICHERGRENZE reads stored reports/series only; reopening never
reruns physics.

**Exact sequence (one maintenance window, ideally low traffic).** Each step is
a separate owner approval; do not start the next before the check passes.

| # | Action | Check before the next step |
|---|---|---|
| 0 | Pre-flight: `main` and `feat/speicherwert` carry the reviewed commits; `supabase migration list --linked` ends at `20261217120000`; `supabase db push --linked --dry-run` lists **only** `20261226120000_…`. Full suites, `tsc`, builds green (§ regression in the release report). | dry run shows exactly one migration |
| 1 | Deploy SPEICHERGRENZE + Hub: fast-forward `main` (also deploys `speicher-physik`; the Hub is unaffected by 1.3.1 but ships from the same branch). From here new reports are 1.3.1; the old SPEICHERWERT can still use old 1.2.0 sources; new 1.3.1 reports show „Neuberechnung nötig“ in the Hub (**window opens**). | `/calculate` produces a report with `battery_model_version 1.3.1`; PDF opens; an old 1.2.0 report still opens unchanged |
| 2 | Deploy SPEICHERWERT 1.3.1: fast-forward `feat/speicherwert`. Expected: readiness **not ready** (`database-schema-outdated`), flow unavailable, saved evaluations open. This is the intended fail-closed state, and proves the probe detects the missing migration. | log line shows `ready:false`, problems `["database-schema-outdated"]`; a saved evaluation reopens |
| 3 | `supabase db push --linked` (the single migration). | `speicherwert_server_readiness()` via service role reports `/3`, model `1.3.1`; anonymous call still `42501`; migration list ends at `20261226120000` |
| 4 | Wait ≤ 60 s (cache), request `/berechnung`. | log: `ready:true`, `problems:[]`, `buildIdSource:"vercel"` (**window closes**) |
| 5 | Functional check: Hub shows the new 1.3.1 report as usable; start a SPEICHERWERT job on a recalculated 1.3.1 source, finish it, open the saved evaluation; the 1.2.0 source of an old report shows the battery-model text with the route to recalculate; a previously saved evaluation is unchanged. | job completes; ledger validated; saved evaluation reopens |

Steps 2 and 3 can be swapped (migration first): the old SPEICHERWERT is then
not ready until step 2 (row 2 of the table). The order above is preferred
because the not-ready state before the migration is observable and nothing runs
against a half-switched policy. A failed step 3 changes nothing (one transaction),
leaving SPEICHERWERT closed but all saved data intact; fix forward.

**Temporary incompatibility window.** Between step 1 and step 4: no new
SPEICHERWERT jobs (existing saved evaluations always open, nothing is written or
recalculated). Between step 2 and step 4: the whole calculation flow shows
„nicht verfügbar“. Keep it to minutes by running 1–4 back to back.

**Existing and in-progress jobs.** Stored jobs and ledgers keep
`battery_model_version = '1.2.0'` and stay readable: a saved evaluation
reopens read-only (`savedResult.ts`; ledger validated against its own job's
model, `validateLedger` accepts 1.2.0 ledgers without `gridToReserveKwh`).
Unfinished jobs are pinned to their simulation build, so the new deployment
answers `restart-required` before any write; starting again runs the source
check and, for a 1.2.0 source, ends as „Neuberechnung nötig“ with the German
battery-model text and the route (SPEICHERGRENZE → „Eingaben bearbeiten“ →
new calculation; the old report stays unchanged). A completed 1.2.0 job is never
reused for a 1.3.1 source (different source calculation). SPEICHERGRENZE
robustness continuations of any report from another battery model (1.2.0, or
local 1.3.0 test data) are refused with a German message
(`robustnessModelGuard.ts`), with or without a reserve: 1.3.1 also changes
reserve-free results wherever the battery fills, so the former 1.2.0
reserve-free exception was removed.

**Rollback requirements.** Never edit the production migration history by hand;
a rollback is a new forward migration plus an application rollback, done
together. The database part is prepared and reviewed:
`supabase/rollback/20261226120000_speicherwert_source_battery_model_1_3_1.rollback.sql`.
It lies outside `supabase/migrations/` and outside the seed paths of
`config.toml` (`./post-deploy/*.sql`, `./seed.sql`), so neither `db push` nor
`db reset` can apply it. It has never been executed. Its two functions are
verbatim copies of the last pre-1.3.x definitions (`speicherwert_assess_source`
from `20261213120000`, `speicherwert_server_readiness` from `20261215130000`;
checked by diff); against `20261226120000` it differs only in the literal
`'1.3.1'` → `'1.2.0'`, marker `/3` → `/2` and the removed
`sourceBatteryModelVersion` field. To use it: copy it into
`supabase/migrations/` under a new timestamp, roll the applications back first
(fail-closed), then dry run and `db push`.

What a rollback to the previous builds (`b149a40`) does — verified by reading
that code, not by running it:
- *Database:* source policy back to 1.2.0, marker back to `/2`; the previous
  SPEICHERWERT build is then ready again. No row is deleted or rewritten.
- *SPEICHERGRENZE reports created after the release cannot be displayed by the
  previous build.* Every new report carries the C1 sizing rule
  `dc-full-cycles-reserve-additive-v1`; the previous reader accepts only
  `dc-full-cycles-v1` and answers „inkompatibel“ (`incompatibleFromRow`),
  explicitly, without recalculating. They become readable again with a build
  that knows the rule. Reports from before the release are unaffected.
- *Saved SPEICHERWERT evaluations created after the release:* with a reserve,
  the previous build refuses to reopen them (its ledger check requires
  import = household + auxiliary; 1.3.1 ledgers also carry grid energy for the
  reserve) — an explicit error, no recomputation. Without a reserve
  (`gridToReserveKwh` = 0) they reopen. Their sources (1.3.1) cannot start new
  jobs under the 1.2.0 policy.
- *Unfinished SPEICHERWERT jobs* of the 1.3.1 build are pinned to it: the previous
  build answers `restart-required`; a restart on a 1.3.1 source is refused by
  the source check. Nothing is written.
- *Robustness continuations:* the previous build has no model guard and no C1
  sizing in the continuation; continuing a post-release report with a reserve
  there would add profiles computed under the old model and old sizing to its
  cohort. Do not continue such reports while rolled back.
- *Readiness:* the 1.3.1 SPEICHERWERT build on the rolled-back database reports
  `database-schema-outdated` (fails closed), so roll the app back first.

Consequence: an application rollback to the pre-release build is lossy for
display (new reports „inkompatibel“, saved evaluations with reserve
unreadable) although no data is lost. For a defect found after the release,
prefer a forward fix; use the rollback only if the 1.3.1 results themselves
must be withdrawn.

### EV-first baseline v3: release notes, order and recovery

**Status: prepared, NOT released (2027-01-01).** Nothing in this section has
been deployed, and migration `20270101120000` has not been applied to any
shared or production database by this change. Every step needs separate owner
approval.

**Release notes**

- *Scope:* EV-first PV surplus charging (`pv-surplus` without `phaseMode`).
  The product form cannot create it; only direct `POST /api/calculate` requests
  and older rows use it. Other charging modes and calculations without an EV
  are unchanged.
- *Correction:* the case without storage is planned without the 15 W standby
  demand of a battery system that does not exist (`zero-storage-baseline/v3`).
  Before (v2), the car was offered 3.75 Wh less PV per quarter hour and took it
  from the grid.
- *Effect:* grid import without storage falls by 2.1–3.1 kWh per year in the
  four reference cases (mean of 15 weather years), and the storage benefit
  falls by the same energy. Battery results, technical limit, recommended size
  and cycles are unchanged.
- *Versions:* `PHYSICAL_KERNEL_SCHEMA_VERSION` 1.2.0 → 1.3.0 (new optional
  kernel fields and marker); `BATTERY_MODEL_VERSION` stays 1.3.1; result schema
  stays `speicher-grenze-result/v3`; readiness marker stays
  `speicherwert-server/3`. The kernel schema 1.3.0 is not the former, never
  released battery model 1.3.0.
- *Stored data:* no row is rewritten. SPEICHERGRENZE reports with v2 stay
  readable and keep their figures. Completed SPEICHERWERT evaluations of v2
  EV-first calculations can be viewed, but not priced again or used for a new
  evaluation; a new SPEICHERGRENZE calculation is required first.
- *Validation:* a v3 result must carry its load without storage as a finite
  number above zero. Otherwise the report is incompatible and the source invalid
  (application, Hub and database).

**Before the release (read-only checks)**

1. `supabase migration list --linked`: production must end at `20261226120000`.
   If `20270101120000` is already listed, stop: this file was corrected after its
   first draft and must then be split into a new migration.
2. Count EV-first rows in production, so that the affected number is known:
   sources with `input.ev.chargingStrategy = 'pv-surplus'` and no `phaseMode`,
   and `private.speicherwert_jobs` with `source_ev_first`.
3. Record the current production deployments of all three apps and the row
   counts of `calculations`, `speicherwert_jobs`, `speicherwert_ledger_years`
   and `speicherwert_pricings`.
4. SPEICHERWERT deploys from `feat/speicherwert`, the other two apps from
   `main`. Both branches need the same commit of this change.

**Order**

| Step | Action | State until the next step (EV-first only; everything else keeps working) |
|---|---|---|
| 1 | Apply migration `20270101120000` | The previous SPEICHERWERT build gets "recalculation required" for v2 sources. Repricing a completed v2 evaluation is refused by the database; that build shows it as a general error |
| 2 | Deploy SPEICHERWERT (`feat/speicherwert`) | Accepts v3 only; v2 evaluations open without the price form |
| 3 | Deploy SPEICHERGRENZE and Hub (`main`) | New EV-first results carry v3 and can be used |

After step 2 the log line must read `[speicherwert] readiness
{"ready":true,"problems":[],"limitations":[],…}`. If an application is deployed
before the migration, the line stays `ready:true` but names
`"limitations":["ev-first-baseline-migration-missing"]`: new EV-first
evaluations are refused with "currently unavailable", all others continue. The
readiness marker was not raised, because that would stop every evaluation for a
change that concerns one charging mode.

**Recovery**

Prefer a forward fix. No step below deletes or rewrites a row.

1. *Application defect, default:* roll back only the affected application and
   **leave the migration in place**. The database then still refuses v2
   sources and keeps v3 rows valid. Roll back SPEICHERGRENZE before
   SPEICHERWERT, so that no new v3 source is created that SPEICHERWERT cannot
   read.
2. *Database rollback, only if v2 EV-first sources must be accepted again:*
   after both applications were rolled back, copy
   `supabase/rollback/20270101120000_speicherwert_ev_first_baseline_v3.rollback.sql`
   into `supabase/migrations/` under a new timestamp, dry run, then apply. It
   restores four functions and keeps the widened constraints, so stored v3 jobs
   stay valid.
3. *Return to v3:* apply the content of `20270101120000` again under a new
   timestamp, then deploy the applications. Stored v3 sources and evaluations
   are usable again without recalculation.
4. After each step compare the row counts with the recorded ones.

Limits while the previous builds run:

- The previous SPEICHERGRENZE build shows v3 reports as „inkompatibel“.
- The previous SPEICHERWERT build cannot open v3 EV-first evaluations. It does
  not handle that ledger error and shows its retry page, although a retry does
  not help (read from its code, not run). The data is intact.
- Unfinished jobs are pinned to their build and need a restart; on a v3 source
  the restart is refused.
- After the database rollback v3 sources are reported as invalid, not as
  "recalculation required", and new evaluations of v2 sources use the
  superseded baseline again.

Steps 2 and 3 and the first migration over stored v2 data are checked locally
with stored v2 and v3 evaluations
(`supabase/tests/ev_first_baseline_v3_recovery/`): all rows are byte-identical
and readable before and after.

**Performance (local measurements, Apple M1, not measured on Vercel)**

- Heaviest EV-first request (15 weather years, 28 capacities, water/water heat
  pump, 27 household and 24 heat-pump profiles): 37.0 s before, 56.9 s after,
  measured side by side. The EV is planned twice per profile and year.
- `/api/calculate` has `maxDuration = 300`. A slower server CPU or a backup
  reserve (additional sizing runs) reduces the margin. Check the duration in the
  function log after the first EV-first request.
- Other charging modes do no additional work.

## Account reports: saved SPEICHERWERT evaluations in the Hub (live since 2026-12-22)

The Hub account (`/konto/berechnungen` as default page, `/konto/profil`,
`/feedback`; `/konto` redirects) has a new design and lists saved
SPEICHERWERT evaluations next to SPEICHERGRENZE reports
(`docs/internal/speicherwert-model.md` §8f). Released with `c318b58`
(2026-12-22), which also contains the new Hub homepage; all four steps below
are live.

**Rollout status (release `c318b58`):**

| Step | Status |
|---|---|
| 1. Migration | Done 2026-12-22. Linked project `ftxgcpebzrhvifjnjivm`; remote history ended at `20261216120000`; the dry run listed only `20261217120000_account_report_summaries.sql`; after `supabase db push --linked` the history ends at `20261217120000`. Anonymous calls to both functions answer `42501` |
| 2. Hub deploy | Done 2026-12-22: `main` fast-forwarded `0bb5174` → `c318b58` (this also deploys `speicher-physik`). `pvnavigator.de` → `dpl_GjsGyRrPqQM6jNccHx8ry8aisNyC`, `speicher.pvnavigator.de` → `dpl_J1YV7vxhBVTjy9ADaxsD4xKjaVfn`. Flag still unset at this step (set in step 4). `/anmelden?next=speicherwert-evaluation:…` keeps the alias |
| 3. SPEICHERWERT deploy | Deployed 2026-12-22: `feat/speicherwert` fast-forwarded `0bb5174` → `c318b58`, `dpl_EBHg7h6KUXenJkseSVLb256q4A2d` (build ran `build-block-worker`). Readiness: `ready: true`, `problems: []`, `buildIdSource: "vercel"`, build id `vercel:dpl_EBHg7h6KUXenJkseSVLb256q4A2d:node-v24.24.0-x64`. Signed out, the saved view asks for sign-in and links with the evaluation alias; an incomplete query answers 404. Signed-in check passed 2026-12-22 (owner, existing saved evaluation): the same prices and figures after refresh and after signing out and in again; no job or pricing row added (counts read before and after) |
| 4. Hub flag | Done 2026-12-22: `ACCOUNT_SPEICHERWERT_ENABLED` added for Production only, type Config, value exactly `1` (read back with `vercel env run`); Preview and Development unset. Hub redeployed from the step 2 deployment (same commit `c318b58`, `main`): `pvnavigator.de` and `www.pvnavigator.de` → `dpl_Eh6rwBCa94E7D932MGnYD3yhVqfm`. Check: `list_speicherwert_evaluations()` run as the owner returns the newest pricing of the checked source; the owner confirmed that the row in Meine Berechnungen shows „Speichergrenze-Bericht öffnen“ and „Speicherwert-Bericht öffnen“, and that the latter opens that newest saved evaluation with the stored prices and figures. Opening it added no job or pricing row and sent no pricing request; the Hub logged no warnings or errors |

Hub environment variables:
- `ACCOUNT_SPEICHERWERT_ENABLED` (server-only): set to `1` in Production since
  2026-12-22 (step 4); not set in Preview or Development.
  Only the exact value `1` enables the SPEICHERWERT part of the account
  („Speicherwert-Bericht öffnen“, „Speicherwert berechnen“). When unset,
  the Hub makes no SPEICHERWERT request and shows SPEICHERGRENZE reports only.
- `SUPABASE_SERVICE_ROLE_KEY`: already used by Hub billing. With the flag set,
  it also runs the source check on `/konto/berechnungen`. Without it, those
  calculations show a temporary notice („… lässt sich gerade nicht prüfen“),
  never „Neuberechnung nötig“. Saved evaluations stay listed and can be
  opened.

Release order (each step needs its own approval). The Hub shows links to
saved evaluations only after SPEICHERWERT serves them:

1. **Migration** `20261217120000_account_report_summaries.sql`
   (`supabase/README.md`). It adds two read-only functions; nothing calls
   them yet.
2. **Hub deploy** (`main`): the account redesign and the sign-in alias
   `speicherwert-evaluation:<calc>:<job>:<pricing>` (`@pv-auth/session`),
   with the flag unset. Users see the new design with SPEICHERGRENZE reports
   only.
3. **SPEICHERWERT deploy** (`feat/speicherwert`): the saved-evaluation view
   `/berechnung/<calc>?auftrag=<job>&bewertung=<pricing>`, `pricingId` in the
   pricing answer with the URL switch after pricing, and the sign-in link with
   the evaluation alias. The alias is already live from step 2, so the return
   after sign-in works from the first request. Check: open the URL of an
   existing pricing signed in, refresh, and sign out then in again. Each
   time, the same prices and figures appear, and no pricing row is added.
4. **Hub flag:** set `ACCOUNT_SPEICHERWERT_ENABLED=1` (Production) and
   redeploy. Only now does the Hub show SPEICHERWERT reports and links.

Rollback of step 4: unset the flag and redeploy. The Hub returns to
SPEICHERGRENZE reports only. Steps 1–3 can stay; nothing links to the saved
view while the flag is unset.

## Vercel project `pvshadow`: address lookup protection

`POST /api/geocode` calls Google only after: same-origin check, body ≤ 1 KB (bytes
actually received), BotID Basic, and strict structured-address validation. Google
is asked for Germany only (`components=country:DE`, `language`/`region` `de`) with
a 5 s timeout; only exact building addresses whose postal code matches the entered
one are accepted. Failures answer with fixed German messages, and the page offers
manual marker placement. The page waits 700 ms after the last keystroke and
cancels outdated requests.

No database and no PVSHADOW-specific environment variables. Required, as before:
`GOOGLE_SERVER_GEOCODE_KEY` (server, Geocoding API only) and
`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (browser, referrer-restricted).

Limits live outside the code:

- Per-IP rate limit: Vercel Firewall rule for `POST /api/geocode` (answers 429;
  the page shows the rate-limit message and manual placement).
- Cost limit: Google Cloud quotas (requests per day / per minute) on the project
  of the server key; an exhausted quota answers 503 with manual placement.

Production status (2026-12-25):

| Item | State |
|---|---|
| Release | `main` fast-forwarded `c318b58` → `16accfe` (release branch `release/speicherwert-b11-rc1`). Production: `pvshadow.pvnavigator.de` → `dpl_8H9a9jJ9x3rRASaTcjJbeeuLBX6i`, `speicher.pvnavigator.de` → `dpl_3m4qQR3dyvNKZ3kuEE7C6J3eFn8d`, `pvnavigator.de`/`www` → `dpl_89SS4KRMxcQi6wouVXPPFwuqn8nk`. SPEICHERWERT Production (`feat/speicherwert`) unchanged at `c318b58` |
| Server key | Key restricted to the Geocoding API, stored as Sensitive, Production only, in `pvshadow` and `speicher-physik`. No Preview or Development value in Vercel, so Preview lookups answer 503 with manual placement (SPEICHERGRENZE Preview calculations fail at the address step) until a Preview key is configured |
| Browser key | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, restricted to the PVSHADOW domain; read only by `apps/pvshadow` (`src/lib/maps/googleMapsLoader.ts`, after the user clicks „Karte laden“) |
| Key rotation | Completed 2026-12-25: both obsolete Google keys deleted in Google Cloud by the owner, PVSHADOW checked by the owner afterwards. Local `.env.local` files keep only variables that code reads (`NEXT_PUBLIC_GOOGLE_GEOCODE_KEY` had no consumer and is gone everywhere; the browser key is kept only in `apps/pvshadow`) |
| Google quotas | Geocoding API: 300 requests/day, 60 requests/minute (set by the owner) |
| Budget alerts | Monthly budget €10 with alerts at 50 %, 90 % and 100 %. Alerts only notify; they do not stop requests (the quotas do) |
| Firewall | Custom rule „Geocoding Rate Limit“ (`rule_geocoding_rate_limit_RRRYo5`): `POST /api/geocode`, fixed window 60 s, 30 requests per IP, action rate limit (429); BotID Basic |
| Checked in production | Headed Chrome: lookup of a public address answered 200 with the building position, the Google map loaded, a marker drag switched to „Marker manuell angepasst“; BotID header sent and accepted. Headless Chrome: refused by BotID (403, log outcome `rejected_bot`), page fell back to manual placement and a map click placed the marker |

Privacy: the Hub `/datenschutz` describes Vercel hosting, BotID Basic, the Maps
JavaScript API (loaded only after „Karte laden“) and the Geocoding API. Open
legal questions: `docs/internal/privacy-open-questions.md`.

Rollback: do not use Instant Rollback to a deployment from before this change and
do not redeploy one; roll forward. To stop all lookups at once, enable a Firewall
rule that denies `POST /api/geocode`. The route still accepts the previous page's
request format, so reverting only the page keeps the protection.

## Why

Vercel resolves static files against the Root Directory, independently of where
the build command happens to produce `.next`. If the Root Directory stays at the
monorepo root and Build Command and Output Directory are pointed at the
application by hand, the Next.js build still succeeds, but Vercel collects
`public/` from the monorepo root. Files under `apps/speicher-physik/public` then
never reach the deployment and return 404 in production while the application
itself works.

This is not hypothetical: the scene images under `/system-scene/*.png` were
missing from production for exactly this reason, with the build log reporting
`Collected static files (public/, static/, .next/static): 4.353ms` — too fast
for several megabytes of assets, because only the root skeleton's five SVGs were
collected.
