# PVNavigator – Architecture Canon

## Philosophy

PVNavigator is a modular photovoltaic tool platform.

Core principles:

- Free tools must remain truly free.
- Physics and economy must be separated.
- UI and math must be separated.
- Single Source of Truth for calculations.
- No hidden selling logic in free tools.
- Engineering transparency: every production assumption cites an official source.

---

## PVNavigator Engineering Rule

**Any new engineering assumption may only become production logic after its
official source has been registered inside the central Methodik & Quellen
registry (`packages/pv-methodology`, `@pv-methodology/registry`).**

This includes (non-exhaustive):

- weather data, PVGIS, BDEW
- batteries, battery efficiencies, inverter assumptions, degradation
- heat pumps, EV, tariffs, economics
- standards (VDI, DIN, …)
- every constant used by the physics model

Rules:

1. Register the source in `@pv-methodology/registry` first (id, category, title,
   organization, description, official URL, version, dates).
2. Only then wire the number / dataset into `packages/*` production code.
3. Do **not** scatter official source URLs across apps, docs footnotes, or PDF
   templates. Consume `getMethodologySources()` / the registry instead.
4. Website (`/methodik`), Referenz (`/methodik/referenz`), documentation and future
   PDF reports all read from the same registry.
5. Empty category sections (e.g. economics, standards) stay visible until filled.

---

## Monorepo Structure

pvnavigator/
├── apps/
│   ├── pvnavigator-web/        # Hub (pvnavigator.de): homepage, sign-in, account, admin, paused billing; no physics
│   ├── speicher-physik/        # SPEICHERGRENZE (speichergrenze.pvnavigator.de): free, physics only
│   ├── speicherwert/           # SPEICHERWERT (speicherwert.pvnavigator.de): financial storage benefit;
│   │                           #   calculation flow in production since 2026-12-16
│   ├── speicher-wirtschaft/    # Economics app, not published
│   └── pvshadow/               # Geometry / shading analysis, not published
│
├── packages/
│   ├── pv-core/                # Pure physics & battery math, 15-minute kernel
│   ├── energy-simulation/      # Shared scenario preparation (PV, load, EV wiring) → pv-core kernel;
│   │                           #   operating-year ledger; PV weather codec (subpath /pvWeather)
│   ├── energy-economics/       # Speicherwert benefit from the ledger (no physics)
│   ├── speicherwert-store/     # Speicherwert persistence (server-only): job input, ledger codec/validation,
│   │                           #   RPC flow, leased blocks, readiness check
│   ├── pvgis-adapter/          # PVGIS fetch, normalization, UTC → Europe/Berlin alignment
│   ├── bdew-profile/           # BDEW H25 load profile (H0 legacy)
│   ├── ev-profile/             # EV charging load model
│   ├── geocoding/              # Address / geocoding
│   ├── heatpump-profile/       # Measured heat-pump electrical profiles
│   ├── pv-methodology/         # Methodik & Quellen registry (SSOT for sources)
│   ├── auth-session/           # Shared Auth cookie / redirect helpers
│   └── pv-access/              # Access rules vocabulary: address key, tiers, German copy

---

## Rules

1. All math lives ONLY in packages/*
2. apps/* contain:
   - UI
   - server actions (orchestration only)
   - validation
3. No calculation logic inside apps/*
4. The canonical year model is the fixed non-leap civil year in Europe/Berlin:
   365 days, 35 040 quarter-hour steps (Δt = 0.25 h). Hourly sources are aligned
   to 8760 civil hours first and then expanded (see "Simulation time grid")
5. No duplicated formulas across apps

---

## Product Separation

User-visible product names are `PVNAVIGATOR_`, `SPEICHERGRENZE`, `SPEICHERWERT` and
`RENDITEGUIDE` (exact spelling; `CLAUDE.md` §1). Folder, route, package, database
and environment names keep their technical spelling (`speicher-physik`,
`speicherwert`, …) and are never renamed to match a brand.

Published: the Hub (`pvnavigator.de`), SPEICHERGRENZE (`speichergrenze.pvnavigator.de`)
and SPEICHERWERT (`speicherwert.pvnavigator.de`). Each is its own Vercel project
with Root Directory = its app folder (`docs/deploy.md`). Not published:
`speicher-wirtschaft`, `pvshadow` and RENDITEGUIDE.

### SPEICHERGRENZE (`apps/speicher-physik`, free)
- Physics only: no economics, no prices, no tariffs.
- PVGIS PVGIS-SARAH2, BDEW H25, measured heat-pump profiles, EV model; battery
  simulation in the 15-minute kernel (`packages/pv-core`).
- Simulates every usable capacity 3–30 kWh in each weather year 2006–2020
  separately and averages the 15 years per capacity. The weather years describe
  weather variability, not an operating life: no battery ageing, no operating-year
  aggregation, no money.
- Routes: `/calculate`, `POST /api/calculate`, `/result/[id]`, `/methodik`,
  `/methodik/referenz`. Orchestration: `src/lib/calculateSpeicherResult.ts` →
  `prepareScenario` / `runScenarioKernel` (`@energy-simulation/core`).
- Each signed-in calculation is stored in `public.calculations` together with
  its PV profile (`private.calculation_pv_weather`) and a provenance record
  (`private.calculation_provenance`). These are what SPEICHERWERT reuses.

### SPEICHERWERT (`apps/speicherwert`, in production)
- Financial storage benefit over operating years 1–15, with battery ageing,
  backup reserve and the user's import and feed-in prices.
- Has no physics and no PV source of its own. It reuses the SPEICHERGRENZE
  scenario engine (`prepareScenario`, `runScenarioKernel`) and starts from a
  saved SPEICHERGRENZE calculation. That calculation's stored PV profile is used
  unchanged; there is no PVGIS request from SPEICHERWERT.
- A source is usable only if its provenance record is valid, its model versions
  pass reuse policy v1 and its PV profile is stored. Otherwise the user is sent
  back to SPEICHERGRENZE for a new calculation („Neuberechnung nötig“).
- Pipeline: `@energy-simulation/core` (operating-year meter ledger, run in a
  worker thread in sequential leased blocks) → `@speicherwert/store` (job and
  ledger persistence) → `@energy-economics/core` (prices → cumulative benefit,
  no physics). A pricing is post-processing of the stored ledger and never reruns
  physics.
- Routes: `/` (start page: existing calculation or new system),
  `/berechnung/[calculationId]` (runs the job via `/api/jobs*`), and saved
  evaluations read-only at `/berechnung/[id]?auftrag=<job>&bewertung=<pricing>`.
  The calculation flow is off unless `SPEICHERWERT_CALCULATION_ENABLED=1` (set on
  Production since 2026-12-16) and is refused while the readiness check fails.
- No sign-in UI of its own: it reads the shared session; sign-in happens on the
  Hub. No billing.
- Specification: `docs/internal/speicherwert-model.md`.

### Speicher Wirtschaft (`apps/speicher-wirtschaft`, not published)
Economics app in the repository, not deployed. Planned scope as originally
defined (not published):
- 15-year aggregation
- Degradation
- Cost modeling
- Scenario simulation
- Extended reporting

SPEICHERWERT now covers part of this scope (operating years 1–15, battery
ageing, prices). How the two relate is not decided.

### PVShadow (`apps/pvshadow`, not published)
- Geometry
- Roof analysis
- Shading model

### Hub (`apps/pvnavigator-web`, pvnavigator.de)

Responsibilities:
- Homepage: two equal entry questions, linking SPEICHERGRENZE and SPEICHERWERT,
  plus Methodik; Shadow is shown as planned, without a link.
- Authentication UI for the shared account (`/anmelden`, `/konto-erstellen`,
  `/auth/*`).
- Account: `/konto/berechnungen` (default; `/konto` only redirects),
  `/konto/profil`, feedback threads (`/feedback*`).
- Administration (`/admin*`, see "Administrator role").
- Paused billing (`/tarife*`, `/api/billing/*`, Stripe webhook, daily cron
  `/api/billing/finish-replacements`; see "Access rules").
- Legal and contact pages (Impressum, Datenschutz, Kontakt).

Rules:
- No calculation logic.
- No imports from physics, simulation or economics packages (`pv-core`,
  `energy-simulation`, `energy-economics`, `speicherwert-store`, PVGIS, BDEW, …).
  Workspace imports are limited to `@pv-auth/session` (shared Auth cookie and
  redirect helpers) and `@pv-access/core` (access-rule vocabulary).
- Reads and displays stored results only. The account list shows the stored
  inputs and links to the reports of each calculation. It never reconstructs or
  recomputes a result.
- The service-role client (`src/lib/supabase/serviceRole.ts`) is server-only.
  It is used for billing, the invoice check and the SPEICHERWERT eligibility
  check (`check_speicherwert_eligibility`), always with the user id verified by
  Supabase Auth on the Hub server.

This app must remain lightweight and independent of core logic.

### Shared page frame

Account pages (`/konto*`, `/feedback*`), all SPEICHERGRENZE pages except its
start page `/` (including `/methodik*`) and SPEICHERWERT share one page frame,
header and footer layout. Reference:
`apps/speicher-physik/src/app/(speicher)/components/SpeicherShell.tsx`. Change it
together with the Hub's `src/components/chrome/AccountHeader.tsx`,
`AccountFooter.tsx` and `src/app/account.css`, the Hub homepage chrome
(`HomeHeader.tsx`, `HomeFooter.tsx`, `src/app/home.css`) and SPEICHERWERT's
`src/app/(app)/layout.tsx` / `src/components/SessionBar.tsx` (the SPEICHERWERT landing page `/` is the documented exception with its own root layout, `src/app/(landing)`). Other Hub pages keep `SiteHeader` /
`SiteFooter`. Both Hub footers take their links from `chrome/footerLinks.ts`.
Links to the Methodik from other apps use `getMethodikUrl()` (`@pv-auth/session`).

---

## Simulation time grid and weather years

Implemented in `packages/pv-core/src/quarterHourGrid.ts` and
`packages/pvgis-adapter`; full description in
`docs/internal/speicher-physics-model.md`.

- **Grid.** One modelled year is the fixed non-leap civil year in Europe/Berlin:
  365 days × 96 quarter hours = 35 040 steps (Δt = 0.25 h). Every load and PV
  component must have exactly this length; mixing 8760 and 35 040 is refused.
- **PVGIS.** `seriescalc` stays hourly. Timestamps are read as UTC, converted to
  Europe/Berlin and placed on 365 × 24 civil hours (8760). Each hourly energy
  \(E\) is then spread evenly as \(E/4\) over four quarter hours. There is no
  irradiance interpolation.
- **Leap years.** 2008, 2012, 2016 and 2020 are leap years. The local
  29 February is removed after the time-zone conversion, so PV, load and battery
  use the same non-leap grid in every year. 29 February is not addressable on
  the grid (`nonLeapQuarterHourDayStart` throws).
- **Daylight saving time.** The missing spring hour stays empty. The repeated
  autumn hour is merged into one hourly interval.
- **Weather years.** Production uses the 15 weather years 2006–2020. Each year is
  simulated separately from a fresh battery state: no state-of-charge carry-over
  across 31 December → 1 January, no warm-up year, and no concatenated
  multi-year timeline. If one year fails, the whole calculation fails. No year is
  skipped.
- **SPEICHERWERT** keeps the same grid and weather years. Each operating year
  t = 1…15 runs over all 15 weather years with that year's mean usable capacity
  from the ageing curve. PV and demand are identical in every operating year.

---

## Identity and persistence (Phase 1)

One shared PVNavigator account across products. Authentication UI stays on
`pvnavigator.de`. SPEICHERGRENZE (`speichergrenze.pvnavigator.de`) and SPEICHERWERT
(`speicherwert.pvnavigator.de`) are products on that account. Identity is **Supabase Auth**; `auth.users` is the source of
identity. Email is not duplicated into application tables.

| Relation | Role |
|---|---|
| `auth.users` | Identity (email, credentials, confirmation) |
| `public.profiles` | Application profile (`id` = `auth.users.id`) |
| `public.calculations` | Completed, user-owned historical calculations |

A new Auth user gets a `profiles` row from a signup trigger
(`private.handle_new_user`). Authenticated clients may select/update their own
profile; they cannot insert arbitrary profiles.

**RLS is the ownership boundary.** A calculation belongs to exactly one
authenticated user (`user_id = auth.uid()`). Clients may select, insert,
update, and delete only their own rows, and cannot change `user_id`. Anonymous
roles have no table access. Organisations are not implemented; `user_id`
remains the creator / private owner if `organisation_id` is added later.

**Who can calculate:** Product information (landing page, Methodik, Referenz,
legal pages) stays public. **Executing** a SpeicherGrenze calculation requires
a PVNavigator account. `/calculate` and `POST /api/calculate` are
authentication-gated. Anonymous calculations are not allowed.

**Session:** One identity across products. Production uses a parent-domain
cookie (`.pvnavigator.de`) via `@supabase/ssr` so `pvnavigator.de`,
`speichergrenze.pvnavigator.de` and `speicherwert.pvnavigator.de` share the same Auth
session. Localhost omits the cookie domain.

**Calculation persistence:** store canonical input JSON plus a compact result
snapshot, with schema / battery-model versions. Do not persist 15-minute or
hourly kernel arrays. Opening an old calculation shows that snapshot;
recalculation is an explicit later user action.

Successful authenticated calculations are persisted automatically into
`public.calculations`. That table is the shared cross-product history
(`product_key` distinguishes SpeicherGrenze and future tools). The Hub page
`/konto/berechnungen` lists the current user's rows (`/konto` only redirects
there).

SpeicherGrenze reports are historical snapshots. Reopening a row does **not**
rerun physics, PVGIS, or the 15-minute kernel. `result_schema_version`
selects a reader (`speicher-grenze-result/v1` derives headline sizes;
`v2` prefers frozen `presentation` sizes stored at calculation time).
Unknown schema versions show a compatibility message instead of
recalculating.

The read-only historical report route is
`https://speichergrenze.pvnavigator.de/result/<calculation-id>`.
The Hub account list links SpeicherGrenze rows there („Speichergrenze-Bericht
öffnen“). Live calculation remains `/calculate`.

Shared cookie/redirect helpers: `packages/auth-session` (`@pv-auth/session`).
Schema SQL: `supabase/migrations/`.

### SPEICHERWERT persistence and saved evaluations

| Relation / function | Role |
|---|---|
| `private.calculation_pv_weather` | PV profile stored with each new SPEICHERGRENZE calculation; the only PV source of SPEICHERWERT |
| `private.calculation_provenance` | Record that a calculation row and its PV are exactly what the SPEICHERGRENZE server wrote (written with the service role as the last step of `POST /api/calculate`) |
| `private.speicherwert_jobs` / `private.speicherwert_ledger_years` | One job per owner, source calculation and job input; frozen source copy, pinned PV SHA-256, ledger per operating year (insert-once) |
| `private.speicherwert_pricings` | Pricings of a completed job: the user's import and feed-in prices and the resulting benefit; repricing adds a row and never touches the ledger |
| `list_speicherwert_evaluations()` | `authenticated`, scoped to `auth.uid()`: newest pricing per source calculation (Hub account list) |
| `check_speicherwert_eligibility(...)` | `service_role` only: same source verdict as SPEICHERWERT (`usable`, `recalculation-required`, `invalid`) for at most 50 ids |

Writes go only through the SPEICHERWERT server: service role plus the user id
verified from the session. Unfinished jobs are pinned to a simulation build id.
Completed jobs are reused across builds when source, inputs and model versions
match. Block writes need an unexpired lease on the database clock.

**Account reports.** On `/konto/berechnungen` each source calculation shows the
reports of exactly that calculation: „Speichergrenze-Bericht öffnen“ and, if a
saved evaluation exists, „Speicherwert-Bericht öffnen“ (newest pricing, matched
by `source_calculation_id`). Otherwise it shows the eligibility state: eligible
(„Speicherwert berechnen“), recalculation required, invalid, or check failed (a
temporary state). Evaluations and eligibility load independently. The
SPEICHERWERT part is shown only when the server-only Hub flag
`ACCOUNT_SPEICHERWERT_ENABLED=1` is set (Production since 2026-12-22).
Opening a saved evaluation shows the stored pricing exactly as saved. It has no
readiness check and no source check, and computes and writes nothing; only a
failed read-only provenance check hides the SPEICHERGRENZE sizing figures
(`docs/internal/speicherwert-model.md` §8f).

### Production migration status

All migrations in `supabase/migrations/` up to and including
`20261217120000_account_report_summaries.sql` are in the production history
(checked 2026-12-22 with `supabase migration list --linked`). The SPEICHERWERT
migrations `20261213120000` to `20261215130000` were applied on 2026-12-15 (B11
rollout step 1), and `20261217120000` on 2026-12-22. Dates per migration,
rollout order and checks are in `supabase/README.md` and `docs/deploy.md`.

### Administrator role

An administrator is an ordinary account with one extra row in
`private.admin_users` (`user_id` = `auth.users.id`). The role is never derived
from the e-mail address, from JWT metadata or from anything the browser sends.

| Relation / function | Role |
|---|---|
| `private.admin_users` | Who is an administrator. Written only with SQL by the database owner |
| `private.admin_audit_log` | Trail of role grants, revocations and `admin_user_viewed` card reads |
| `public.is_admin()` | `true` when the calling `auth.uid()` has a row. No argument, read only |
| `public.admin_dashboard()` | Totals, 30 Europe/Berlin days, and Trustpilot invitation counts (shown, link opened; not a published review) |
| `public.admin_list_users(...)` | One page of accounts. Search matches name and e-mail only |
| `public.admin_user_card(...)` | One page of stored calculation fields, and an audit entry |

**Two checks.** The hub verifies the session with Supabase Auth and then asks
the database (`requireAdmin()` in `apps/pvnavigator-web/src/lib/admin.ts`).
Everything under `/admin` calls it on the server; visitors, ordinary accounts
and failed checks get a 404. The "Administration" entry in the account navigation is shown
from the same check and is a convenience, not the protection.

**No RLS bypass.** The existing own-row policies are unchanged and contain no
administrator exception: through the tables an administrator reads and writes
exactly the own rows, like every account, and keeps calculating, saving and
opening the own reports. Administrative reads of other accounts' data must go
through separate `SECURITY DEFINER` functions that call `is_admin()` themselves
and write to the audit log. Do not add `or is_admin()` to a policy: `/konto`,
the pinned-address lookup and `/result/<id>` rely on RLS returning own rows only.

The private schema is not exposed through the Data API; both tables additionally
have RLS without policies and no grants for `anon`, `authenticated` or
`service_role`. The overview functions are `SECURITY DEFINER`, granted only to
`authenticated`, and return before reading when `is_admin()` is false. They do
not widen the own-row policies. A profile stores `privat` or `unternehmen`
with the required names. An empty profile stays `nicht_angegeben`; the type is
never taken from the e-mail address or from signup metadata other than the
four profile keys. Days, weeks and months use
`Europe/Berlin`, and the week starts on Monday. A card read writes
`admin_user_viewed` with the page number and no calculation contents.

Migrations: `supabase/migrations/20261114114503_admin_roles.sql`,
`supabase/migrations/20261114164100_admin_overview.sql`,
`supabase/migrations/20261114184500_account_profiles.sql`.
Checks: `supabase/tests/admin_access.sql`, `supabase/tests/admin_overview.sql`,
`supabase/tests/account_profiles.sql`.
Rollout: `supabase/README.md`.

---

## Access rules (PVNAVIGATOR_)

The published product is free. Every registered account may calculate any
number of different addresses, download the PDF and use the result
commercially. SPEICHERWERT needs a signed-in account and has no billing.
RENDITEGUIDE, Speicher Wirtschaft and PVShadow are not published; the homepage
no longer lists RENDITEGUIDE (the paused tariff pages still mention it). The
decision for SPEICHERGRENZE calculations is
taken **in the database** (`private.decide_calculation_access`, called by the
`SECURITY DEFINER` RPCs under a per-user advisory lock), never in the browser.
The vocabulary lives in `packages/pv-access` (`@pv-access/core`).

| Relation | Role |
|---|---|
| `public.free_addresses` | Historical pins. New calculations do not insert or change one |
| `public.subscription_periods` | Historical paid periods. They neither grant nor limit access |
| `public.subscription_period_addresses` | Addresses formerly counted against a paid period. New calculations do not consume a slot |
| `public.calculations` | Usage record. New rows store `access_tier = free` and reason `open_access`; older rows keep `free`, `paid` or `null` |

**Open access.** A signed-in user with a non-empty address key is allowed.
There is no monthly address quota and no paywall. A missing session and a
blank address key are still refused. `public.calculation_runs` still limits
automated bursts: one concurrent run and at most 12 starts per 10 minutes.

**Address identity.** `buildAddressKey()` normalises the *entered* fields
(case, whitespace, umlauts, `Str.` → `strasse`), so spelling variants do not
create a new object while different house numbers (`12`, `12a`, `12b`) stay
distinct. The geocoder's formatted address is used for display only. The key
is stored with the calculation so new addresses, repeat runs and PDF exports
remain countable.

**Flow.** `POST /api/calculate`: session → validation →
`check_calculation_access(address_key)` → physics →
`record_completed_calculation(...)`. The record step inserts the calculation.
It pins a free address only for the historical reason `free_claim_pending`
and counts a subscription address only for `subscription_new_address`.
`open_access` does neither. Viewing or downloading a saved report does not
write a calculation. If the check or the record step is technically
unavailable (503 / stream `code: "service_unavailable"`), the result is
withheld. Clients have no `INSERT` on `calculations`; rows are created only
by `record_completed_calculation()`.

**Reports.** PDFs do not carry a private-use restriction. The stored tier of
an existing row is left as it is.

**Billing.** Stripe products, prices, customers, invoices and the billing
code stay in the repository for a possible later monetization.
`PUBLIC_PAID_BILLING_ENABLED` is `false`. Checkout, upgrades, plan changes
and the subscription portal return to the hub before Stripe is called, including
direct API requests. The webhook still stores signed events and, while
billing is paused, does not cancel a subscription or void an invoice. Invoice
history stays available. Setting the constant back to `true` is a deliberate
product decision; it does not by itself restore an address quota.

The free decision is `supabase/migrations/20261113203647_free_open_access.sql`.
It replaces only `private.decide_calculation_access` and is already recorded in
production. On 2026-11-14 the two VAT migration filenames were aligned with their
existing production versions (`20261106181748` / `20261106202138`) after verifying
that the stored SQL matches. All local and remote migration versions now match.
This reconciliation changed filenames only; no SQL was reapplied and no production
history rows were altered. See `supabase/README.md` for the old-to-new mapping.


---

This file defines the canonical structure.
Changes must respect this architecture.

---

## Heat-pump profiles

`packages/heatpump-profile` is the production package for measured heat-pump
electrical series. Selection is `(technology, dhwService)` plus optional
`profileId`. Runtime scales unit weights uniformly to the user annual kWh.

Profile-id grammar:

`{tech}-{dhw}-{dataset}-{optionalYear}-{building}-v{n}`

Shared envelope contract: `schemaVersion`, `profileId`, `technology`,
`dhwService`, `timeStepHours`, `steps`, `weights`,
`measuredAnnualElectricalKwh`, `quality`, `methodologySourceId`, `license`,
`generatorVersion`, `sourceWindow`, `calendarAlignment`, `seasonalShares`,
`fillSummary`. Dataset-specific provenance stays optional.

Methodology ids:

- `thermbuild-fordatis-486` — production Luft/Wasser
- `wpuq-wasserwasser-heatpump` — production Wasser/Wasser heat-pump profile
- `wpuq-scientific-data` — WPuQ household robustness only

Wasser/Wasser heating + DHW resolves to `ww-heating-dhw-wpuq-2019-sfh38-v1`.
Wasser/Wasser heating-only is unsupported. Robustness JSON under
`research/wpuq/processed/robustness/` is not part of the production catalogue.

---

## Related physics documents

| Document | Role |
|---|---|
| [`docs/internal/speicher-physics-model.md`](internal/speicher-physics-model.md) | Canonical implemented physics of SpeicherGrenze |
| [Load Profile Scaling Principle](internal/speicher-physics-model.md#load-profile-scaling-principle) | Annual kWh sets energy volume; the selected profile sets only the 15-minute temporal shape |
| [`docs/internal/speicherwert-model.md`](internal/speicherwert-model.md) | SPEICHERWERT specification (financial storage benefit): engine, economics, persistence, calculation flow and saved evaluations, all in production (database and calculation flow since 2026-12-15/16, account reports since 2026-12-22); open decisions listed in §9 |
| [`docs/deploy.md`](deploy.md) | Vercel projects, environment variable names, release order and rollout status |
| [`docs/physics-model.md`](physics-model.md) | Former public simplified methodology (superseded by `/methodik`) |
