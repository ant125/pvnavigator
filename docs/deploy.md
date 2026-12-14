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

### Environment variables (names only; values never in the repository)

| Name | Production | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | required | bare project origin, identical to the Hub (`docs/auth.md`); inlined at build time |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | required | identical to the Hub |
| `NEXT_PUBLIC_HUB_URL` | optional | Hub origin for the login/logout links; default `https://pvnavigator.de` in production builds |
| `AUTH_COOKIE_DOMAIN`, `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` | optional | if set, only `.pvnavigator.de` |
| `SPEICHERWERT_SAMPLE_REPORT` | **do not set** | `1` serves the sample report at `/beispiel` (local review: `SPEICHERWERT_SAMPLE_REPORT=1 npm run start --workspace=apps/speicherwert`); unset, the route answers 404 outside `next dev` |
| `SUPABASE_SERVICE_ROLE_KEY` | **not for B10**; required from B11 | server-only, marked Sensitive, never `NEXT_PUBLIC_*`, never imported by client code; used only for the Speicherwert write RPCs (`docs/internal/speicherwert-model.md` §8c) |

On the **Hub** project, `NEXT_PUBLIC_SPEICHERWERT_URL` overrides where
`next=speicherwert` / `returnTo=speicherwert` lead (default
`https://speicherwert.pvnavigator.de`).

### Hub dependency and limits

- **Hub alias:** the return to `speicherwert.pvnavigator.de` after Hub
  sign-in/sign-out needs the `speicherwert` alias in `@pv-auth/session`
  (`redirects.ts`) in the **deployed Hub**. The Hub's production deployment
  follows `main`; until a Hub build containing the alias is live, the
  production Hub ignores `next=speicherwert` / `returnTo=speicherwert` and uses
  its default destinations.
- **Sessions:** only `speicherwert.pvnavigator.de` receives the shared
  `.pvnavigator.de` cookie. Automatic `*.vercel.app` deployment URLs always
  show the signed-out state; there is deliberately no separate Preview
  hostname.
- **Database:** the repository knows one hosted Supabase project
  (production). The skeleton only calls `auth.getUser()` and writes nothing.
  From B11 the app writes Speicherwert rows; the Speicherwert migration exists
  only locally, so its rollout is a separate approved step.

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
