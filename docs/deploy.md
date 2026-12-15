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

From B11 (not deployed; migration `20261214120000` is local only), the
SPEICHERGRENZE server also needs `SUPABASE_SERVICE_ROLE_KEY` (server-only,
Sensitive, never `NEXT_PUBLIC_*`) to write the Speicherwert source provenance
record after each calculation and on the robustness continuation. Without it
calculations still complete and save, but get no record, so Speicherwert
asks for a new calculation (logged: `Calculation provenance not recorded`).

## Vercel project `speicherwert`

Status (B10, 2026-12-14): the app `apps/speicherwert` is a skeleton (session
reader, one placeholder page, no calculation). Owner decisions for the B10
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
| Static assets | `apps/speicherwert/public` (none yet) |
| Production Branch | `feat/speicherwert` (for now; switch to `main` after the merge) |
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
`PVN_SPEICHERWERT_WORKER_FAILED`). Not yet verified on Vercel: that the
asset is deployed with the function and that a worker thread starts there
(Preview check below).

### Environment variables (names only; values never in the repository)

| Name | Production | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | required | bare project origin, identical to the Hub (`docs/auth.md`); inlined at build time |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | required | identical to the Hub |
| `NEXT_PUBLIC_HUB_URL` | optional | Hub origin for the login/logout links; default `https://pvnavigator.de` in production builds |
| `AUTH_COOKIE_DOMAIN`, `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` | optional | if set, only `.pvnavigator.de` |
| `SPEICHERWERT_SAMPLE_REPORT` | **do not set** | `1` serves the sample report at `/beispiel` (local review: `SPEICHERWERT_SAMPLE_REPORT=1 npm run start --workspace=apps/speicherwert`); unset, the route answers 404 outside `next dev` |
| `SPEICHERWERT_CALCULATION_ENABLED` | **do not set** until rollout step 5 | exactly `1` enables `/berechnung/[id]`, the start-page list and `/api/jobs*`; unset (default), pages and API answer 404. Even when set, every calculation request is refused (503) while the readiness check fails; each fresh readiness evaluation is logged as `[speicherwert] readiness {…}` (ready flag, problems, build-id source and build id; never the key) |
| `SUPABASE_SERVICE_ROLE_KEY` | **not for B10**; required from B11 | server-only, marked Sensitive, never `NEXT_PUBLIC_*`, never imported by client code; used only for the Speicherwert write RPCs (`docs/internal/speicherwert-model.md` §8c) |
| `VERCEL_DEPLOYMENT_ID` | system variable (from B11) | simulation build id of a deployment (`vercel:<id>:node-<version>-<arch>`); needs the project setting "Automatically expose System Environment Variables" (on for `speicherwert`, checked 2026-12-15). Its presence at function runtime is **not yet verified**: check it with the readiness check (below); without it a calculation fails explicitly |
| `SPEICHERWERT_SIMULATION_BUILD_ID` | **do not set** on Vercel (ignored there) | local runs only (`next dev`, local production build): names the simulation build; change it whenever the code or build changes, otherwise a pending job could be continued by different code |

On the **Hub** project, `NEXT_PUBLIC_SPEICHERWERT_URL` overrides where
`next=speicherwert` / `returnTo=speicherwert` lead (default
`https://speicherwert.pvnavigator.de`).

### Hub dependency and limits

- **Hub alias:** the return to `speicherwert.pvnavigator.de` after Hub
  sign-in/sign-out needs the `speicherwert` alias in `@pv-auth/session`
  (`redirects.ts`) in the **deployed Hub** (production follows `main`).
  Live and verified by the owner with a real account (2026-12-15).
- **Sessions:** only `speicherwert.pvnavigator.de` receives the shared
  `.pvnavigator.de` cookie. Automatic `*.vercel.app` deployment URLs always
  show the signed-out state; there is deliberately no separate Preview
  hostname.
- **Database:** the repository knows one hosted Supabase project
  (production). The skeleton only calls `auth.getUser()` and writes nothing.
  From B11 the app writes Speicherwert rows; the Speicherwert migrations
  (`20261213120000`, `20261214120000`, `20261215120000`, `20261215130000`)
  exist only locally, so their rollout is a separate approved step.

### B11 rollout order and runtime build-ID check

Not done yet; every step needs its own approval. The real calculation flow
stays disabled until step 5.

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

**Still open before step 5: Vercel Preview check of the worker.** On a
Preview deployment with the flag set only for Preview (separate approval):
run one combined storage-first job and check in the function log
`[speicherwert] block worker {"event":"start",…}` followed by `"done"` with
the block time for every window, no `"failed"`, and that page and progress
requests to the same deployment are answered while a block runs. Local
production builds were checked (`docs/internal/speicherwert-model.md` §8e);
memory and timing inside a Vercel function with a worker thread are not.

The readiness check runs inside the deployment when the start page `/` is
rendered (also while the flag is unset; nothing is shown, only logged) and on
every page render and API request of the calculation flow (cached per
instance: 60 s when ready, 10 s when not). Step 4 is therefore read from the
function log of a request to `/` before the flag is set. There is no separate
readiness route.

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
