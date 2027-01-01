# Supabase

Version-controlled schema for the existing PVNavigator Supabase project.

Convention:

- SQL migrations live in `migrations/`
- Do not create production tables only in the Dashboard
- Do not use Prisma

Apply a reviewed migration with the Supabase CLI or the project migration API. The Data API must keep using the anon / publishable key in clients; never the service role.

The VAT migration filenames were aligned with production history on 2026-11-14 after comparing their stored SQL. Remote history matches the local versions up to and including `20261217120000_account_report_summaries.sql` (checked 2026-12-22, `supabase migration list --linked`). See the history alignment note below, `docs/ARCHITECTURE.md › Access rules`, [Administrator role](#administrator-role-migrations20261114114503_admin_rolessql) and [Administrator overview](#administrator-overview-migrations20261114164100_admin_overviewsql).

Layout:

- `migrations/` – everything `supabase db push` may apply right now
- `post-deploy/` – SQL that must run only **after** a specific code deployment; never
  picked up by `db push` until it is moved into `migrations/`
- `config.toml`, `seed.sql` – local stack only (`supabase start`); see below. The repo is
  deliberately **not** linked to the hosted project (`supabase link` was not run), so a
  `db push` always has to state the project explicitly.

## Access rules (`migrations/20261012200000_access_rules.sql`, `post-deploy/20261012200100_access_rules_lockdown.sql`)

See `docs/ARCHITECTURE.md › Access rules`. Step 1 (`…200000`)

- adds `free_addresses`, `subscription_periods`, `subscription_period_addresses`
- adds `calculations.access_tier` / `address_key` (existing rows stay `null` = legacy)
- narrows the client `INSERT` grant on `calculations` to the pre-existing columns, so the
  code deployed before this step keeps saving (as legacy rows) but can never write a tier
- exposes two RPCs to `authenticated`: `check_calculation_access(text)` (read only) and
  `record_completed_calculation(text, text, jsonb)` (atomic under a per-user advisory lock)

Step 2 (`…200100`) revokes client `INSERT` on `calculations` entirely; from then on new rows
are created only by `record_completed_calculation()`.

Nothing in the browser can create a paid period. The functions use `auth.uid()`;
`set search_path = ''`, so the stubs in a local Postgres need `auth.uid()` and
`auth.users`.

### Production rollout order

The app code that calls the RPCs returns `503 Die Zugangsprüfung ist derzeit nicht
möglich …` (PostgREST `PGRST202`, function not in schema cache) until step 1 is applied,
and the code deployed before it fails to save once step 2 is applied. The two steps are
therefore kept in different directories so that no single command can run both:

1. **Step 1 – schema.** `supabase link --project-ref <prod-ref>` once, then
   `supabase db push --dry-run` (must list exactly `20261012200000_access_rules.sql`) and
   `supabase db push`. It applies only what is pending in `migrations/`; `post-deploy/` is
   not touched. Safe while the old code is live. Without the CLI: paste the file into the
   Dashboard SQL editor, then
   `insert into supabase_migrations.schema_migrations (version, name) values ('20261012200000', 'access_rules');`
2. **Deploy** the code that uses `check_calculation_access` / `record_completed_calculation`
   (both apps: speicher-physik and the hub, which reads `access_tier` and the access tables).
3. **Step 2 – lockdown.** Apply `migrations/20261102202308_access_rules_lockdown.sql`
   with `supabase db push --dry-run` (must list only that file) and then `supabase db push`.
   Leave `post-deploy/20261012200100_access_rules_lockdown.sql` where it is. Its old
   version must not be inserted into `migrations/` or into `schema_migrations`.

The lockdown is already applied in production as
`20261102202308_access_rules_lockdown.sql`. Keep that file in `migrations/`.
Do not move the older post-deploy file into `migrations/` or record its old
version in `schema_migrations`.

## Administrator role (`migrations/20261114114503_admin_roles.sql`)

See `docs/ARCHITECTURE.md › Administrator role`. The migration only adds objects:

- `private.admin_users` – one row per administrator, keyed by `auth.users.id`
- `private.admin_audit_log` – every grant, change and revocation of the role
- `public.is_admin()` – `true` when the calling `auth.uid()` has a row; the only
  role check used by the app

It creates no administrator and changes no existing table, policy, grant or function.
Both tables are closed to `anon`, `authenticated` and `service_role`; the role is
granted and revoked with SQL as the database owner, never from the app.

```bash
# local check, always rolled back
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/admin_access.sql
```

### Production rollout

Applied in production on 2026-11-14: schema, then the hub, then the role for one
existing confirmed account. `20261114114503_admin_roles.sql` is already recorded in
`schema_migrations`. Do not apply it again. SPEICHERGRENZE was not part of this
rollout.

A later grant reuses the statement below. It refuses to run if id and e-mail do not
belong to one confirmed account:

   ```sql
   -- a) read only: exactly one confirmed account is expected
   select id, email_confirmed_at is not null as confirmed, created_at
     from auth.users where lower(email) = lower('<e-mail>');

   -- b) grant by id
   do $$
   declare v_rows integer;
   begin
     insert into private.admin_users (user_id, note)
     select id, '<who approved, when>'
       from auth.users
      where id = '<id from a>'
        and lower(email) = lower('<e-mail>')
        and email_confirmed_at is not null;
     get diagnostics v_rows = row_count;
     if v_rows <> 1 then
       raise exception 'no administrator granted: id and e-mail do not match one confirmed account';
     end if;
   end $$;

   -- c) verify
   select user_id, granted_at, note from private.admin_users;
   select occurred_at, action, target_user_id, db_role from private.admin_audit_log order by id;
   ```

Revoke (takes effect on the next request): `delete from private.admin_users where user_id = '<id>';`

## Administrator overview (`migrations/20261114164100_admin_overview.sql`)

Applied in production on 2026-11-14. It adds the read functions and two indexes. It does not change existing tables, rows, grants or RLS policies. See `docs/ARCHITECTURE.md › Administrator role`.

`public.admin_dashboard()`, `public.admin_list_users(...)` and `public.admin_user_card(...)` answer only when `public.is_admin()` is true. They are the only path to another account's name, e-mail and saved calculation fields. Opening a card writes `admin_user_viewed` to `private.admin_audit_log`. Unternehmen counts profiles stored as `unternehmen`. A private name or Firmenname is shown only when that profile is saved. An empty profile stays `nicht_angegeben`, and the type is never taken from the e-mail address.

## Account profiles (`migrations/20261114184500_account_profiles.sql`)

Applied in production on 2026-11-14. It adds nullable profile columns and replaces the signup trigger and the administrator read functions. Existing profile and calculation rows are not rewritten. Own-row profile policies stay as they are; calculation policies are not changed.

```bash
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/account_profiles.sql
```

```bash
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/admin_overview.sql
```

## Trustpilot invitation (`migrations/20261114200000_trustpilot_invitation.sql`)

Applied in production on 2026-11-14, before the SPEICHERGRENZE and hub code that
reads the new columns.
Existing profile and calculation rows are not rewritten. Two nullable timestamps
are added on `public.profiles`:

- `trustpilot_shown_at` — the invitation was shown once for this account
- `trustpilot_clicked_at` — the account opened the Trustpilot link

The first value of each stamp stays. A click is not a published review. Own-row
RLS is unchanged; authenticated accounts receive `UPDATE` on these two columns
only. `public.admin_dashboard()` keeps its existing keys and adds
`trustpilot_shown` and `trustpilot_clicked`. Deleted accounts are excluded.

Mein Konto shows the invitation after one saved calculation for a Privatperson
and after three for an Unternehmen. The count is the account's saved
calculations. The SPEICHERGRENZE report does not show it. Existing stamps stay.

```bash
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/trustpilot_invitation.sql
```

## Speicherwert jobs (`migrations/20261213120000_speicherwert_jobs.sql`)

**Applied to production on 2026-12-15 (B11 rollout step 1, `docs/deploy.md`).** Written in B9 (2026-12-13).
Applied locally with `supabase migration up --local` (no reset). It adds three
private tables (`speicherwert_jobs`, `speicherwert_ledger_years`,
`speicherwert_pricings`) and eight `SECURITY DEFINER` functions (write signatures changed by `20261215120000`, below):

- five authoritative writes (`create_speicherwert_job`,
  `store_speicherwert_ledger_header`, `store_speicherwert_ledger_year`,
  `finalize_speicherwert_job`, `store_speicherwert_pricing`): EXECUTE for
  `service_role` only, explicit `p_user_id` verified by the server from the
  session, ownership checked against it. Browser credentials (user JWT, anon)
  get `permission denied`;
- three owner reads (`load_speicherwert_job`, `load_speicherwert_ledger`,
  `load_speicherwert_pricings`): EXECUTE for `authenticated` only, scoped by
  `auth.uid()`.

A job requires the source calculation's stored PV profile
(`private.calculation_pv_weather`); without it creation fails with
`PVN_SPEICHERWERT_SOURCE_PV_MISSING`. Existing tables, rows, grants and
policies are not changed. Every Speicherwert row is removed with its source
calculation (`ON DELETE CASCADE`). Specification:
`docs/internal/speicherwert-model.md` §8c.

Rollout prerequisite (done 2026-12-15, Sensitive, Production only): the Speicherwert server needs the project's
service-role key as a server-only environment variable; it must never reach a
browser bundle.

Local re-apply after an in-place edit of this migration (local stack only, no
reset): drop the Speicherwert functions and tables, delete version
`20261213120000` from `supabase_migrations.schema_migrations`, then
`supabase migration up --local`.

```bash
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/speicherwert_jobs.sql
npm test --workspace=packages/speicherwert-store   # includes the local API test
```

The local API test reads the local service-role key from
`supabase status -o env` at run time (never printed or stored) and refuses
any URL other than `http://127.0.0.1:54321`.

### `20261214120000_calculation_provenance.sql` (B11; production since 2026-12-15)

Server-written provenance of SPEICHERGRENZE calculations
(`private.calculation_provenance`, no client grants). Functions:

- `record_calculation_provenance(p_user_id, p_calculation_id, p_expected)` and
  `check_calculation_provenance(p_user_id, p_calculation_id)`: `service_role`
  only, owner-checked; digests computed in SQL; issuing is refused
  (`PVN_PROVENANCE_SOURCE_CHANGED` / `…_PV_CHANGED`) if the stored row or PV
  differs from what the server wrote;
- `merge_calculation_robustness_batch_trusted` /
  `finalize_calculation_robustness_cohort_trusted`: `service_role` only;
  verify the previous record, update the snapshot and renew a valid record
  in one transaction (missing/mismatching records stay as they are);
- the owner-callable robustness functions keep signature, grants and
  behaviour (bodies moved verbatim into `private.*_for(p_user, …)`);
- `create_speicherwert_job` additionally requires a valid record
  (`PVN_SPEICHERWERT_SOURCE_PROVENANCE_MISSING` / `…_MISMATCH`) and locks the
  PV row.

Calculations saved before this migration have no record and need a new
SPEICHERGRENZE run before Speicherwert accepts them.

```bash
supabase migration up --local
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/calculation_provenance.sql
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/merge_robustness_batch.sql
```

Rollout prerequisite (done 2026-12-15, Sensitive, Production only): the SPEICHERGRENZE server needs
`SUPABASE_SERVICE_ROLE_KEY` (server-only) to issue and renew records; without
it calculations still complete, but get no record.

### `20261215120000_speicherwert_build_pin_and_block_lease.sql` (B11; production since 2026-12-15)

Simulation build pinning and block lease for Speicherwert jobs. Adds
`simulation_build_id` (null for jobs created before; such pending jobs can never
be continued) and the lease columns `block_lease_token`,
`block_lease_operating_years`, `block_lease_expires_at` to
`private.speicherwert_jobs`.

- `create_speicherwert_job` additionally requires `job_input.simulation.buildId`
  (part of the job digest, so another build creates another job);
- new `acquire_speicherwert_block`, `renew_speicherwert_block`,
  `release_speicherwert_block` (`service_role` only, owner-checked): the next
  missing operating-year window, one lease per job, `busy` while another
  token's lease is unexpired, takeover after expiry;
- `store_speicherwert_ledger_header` / `_year` and `finalize_speicherwert_job`
  are **replaced** (old signatures dropped) by versions with
  `p_simulation_build_id` (and `p_block_token` for the writes): a pending job
  of another build → `PVN_SPEICHERWERT_BUILD_CHANGED`; a write without the
  current lease → `PVN_SPEICHERWERT_LEASE_LOST`, outside the leased window →
  `PVN_SPEICHERWERT_LEASE_YEAR`; writes to a complete job →
  `PVN_SPEICHERWERT_JOB_COMPLETE`. Completed jobs stay loadable and priceable
  by any build.

Rollout: together with the two migrations above, `20261215130000` below and
the matching `@speicherwert/store` version (the old write signatures no longer
exist).

```bash
supabase migration up --local
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/speicherwert_jobs.sql
npm test --workspace=packages/speicherwert-store
```

### `20261215130000_speicherwert_completed_reuse_and_lease_fence.sql` (B11; production since 2026-12-15)

- `job_reuse_sha256` (job input without `simulation.buildId`, computed in SQL,
  backfilled, not null) and a partial index on complete jobs;
  `create_speicherwert_job` returns an existing **complete** job of the same
  owner and source when reuse digest, EV-first flag, baseline version,
  battery model version and PV SHA-256 match (`reused_completed: true`), after
  all source, provenance and PV checks. Unfinished jobs stay pinned to their
  build.
- Lease fence: header and year writes additionally require an unexpired lease
  on the database clock (`PVN_SPEICHERWERT_LEASE_EXPIRED`, helper
  `private.speicherwert_require_live_lease`). Renewal after expiry is allowed
  while no other token has taken over.
- `speicherwert_server_readiness()` (`service_role` only) returns
  `{"schema": "speicherwert-server/3", "sourceBatteryModelVersion": "1.3.0",
  "migrations": [...]}` for the rollout check in `@speicherwert/store`
  (`checkSpeicherwertReadiness`). Marker `/3` and the source-policy battery
  model come from `20261226120000`; `/2` was the schema before it.

```bash
supabase migration up --local
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/speicherwert_jobs.sql
npm test --workspace=packages/speicherwert-store
```

### `20261216120000_speicherwert_source_check_batch.sql` (production; in the remote history on 2026-12-22)

- `check_speicherwert_sources(p_user_id uuid, p_calculation_ids uuid[])`,
  `SECURITY DEFINER`, read only, `service_role` only, at most 50 ids per call.
  For each id that is a SPEICHERGRENZE calculation of that user it returns the
  provenance status, the mismatched fields and whether the PV profile is stored.
  Foreign and unknown ids are left out of the answer. No payload is returned,
  no table or existing function changes.
- Used by the SPEICHERWERT start page (one call for the whole list) and by the
  check before the price form on `/berechnung/[calculationId]`.
- Rollout: apply **before** deploying the app version that calls it. Without the
  function that version reports „Prüfung gerade nicht möglich“ for every
  calculation and shows no price form.

```bash
supabase migration up --local
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/speicherwert_source_check_batch.sql
```

### `20261217120000_account_report_summaries.sql` (production since 2026-12-22)

Two read-only functions for the Hub account pages
(`docs/internal/speicherwert-model.md` §8f). No table, policy or existing
function is changed.

- `list_speicherwert_evaluations()`: `authenticated` only, scoped to
  `auth.uid()`. It returns one row per source calculation with at least one
  pricing on a completed job. Each row holds the newest pricing (source, job
  and pricing id, time, import and feed-in price in ct/kWh) and the number of
  pricings.
- `check_speicherwert_eligibility(p_user_id uuid, p_calculation_ids uuid[])`:
  `service_role` only, at most 50 ids per call. It gives the same verdict as
  `assessSourceCalculations` (`@speicherwert/store`): `usable`,
  `recalculation-required` (with reason) or `invalid`. Foreign and unknown ids
  are left out.
- Depends only on the four Speicherwert migrations already applied
  (`20261213120000` … `20261215130000`), not on `20261216120000`.
- Rollout: apply **before** setting `ACCOUNT_SPEICHERWERT_ENABLED=1` on the
  Hub (`docs/deploy.md`, "Account reports"). Without the function, a Hub with
  the flag set reports that saved evaluations could not be loaded
  („… konnten gerade nicht geladen werden“) and offers SPEICHERGRENZE reports
  only.

```bash
supabase migration up --local
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/account_report_summaries.sql
```

### `20270101120000_speicherwert_ev_first_baseline_v3.sql` (prepared; not applied to production)

Zero-storage baseline v3 for EV-first sources
(`docs/internal/speicherwert-model.md` §6).

- EV-first sources need `zero-storage-baseline/v3`; v2 and unmarked ones return
  `PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE` (recalculation required). EV-first
  jobs record v3, all other jobs still record v2, so their digests and the
  reuse of completed evaluations do not change.
- A v3 source must carry `speicherGrenz.averageLoadWithoutStorageKwhAnnual` as a
  finite number above 0. Missing, null, text, zero or negative values are
  `PVN_SPEICHERWERT_SOURCE_INVALID`.
- No row is rewritten. Completed v2 EV-first evaluations stay readable;
  `store_speicherwert_pricing` refuses new prices for them
  (`PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE`).
- The readiness marker stays `speicherwert-server/3`; the function lists the
  new migration. SPEICHERWERT names a missing migration as a limitation in its
  readiness log and refuses only new EV-first evaluations.
- Order, recovery and their limits: `docs/deploy.md`, "EV-first baseline v3".
  Migration first. The product form cannot create EV-first calculations.
- Rollback (prepared, never executed outside a local test database):
  `supabase/rollback/20270101120000_speicherwert_ev_first_baseline_v3.rollback.sql`.

```bash
docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres \
  -v ON_ERROR_STOP=1 < supabase/tests/speicherwert_jobs.sql
```

Rollback and re-migration over stored v2 and v3 evaluations, in one transaction
that is rolled back (expect two notices):

```bash
V=20270101120000_speicherwert_ev_first_baseline_v3
T=supabase/tests/ev_first_baseline_v3_recovery
cat $T/1_seed.sql supabase/rollback/$V.rollback.sql $T/2_after_rollback.sql \
    supabase/migrations/$V.sql $T/3_after_migration.sql |
  docker exec -i supabase_db_pvnavigator-local psql -U postgres -d postgres -q -v ON_ERROR_STOP=1
```

On a local database without the migration, the first migration over stored v2
data is checked with `1_seed.sql`, the migration and `3_after_migration.sql`.

### Speicherwert production rollout order (done 2026-12-15/16)

Each step needs separate approval; the calculation flow stays disabled until
the readiness check passes on the deployed app (`docs/deploy.md`, "B11
rollout order and runtime build-ID check"):

1. Apply in this order: `20261213120000_speicherwert_jobs.sql`,
   `20261214120000_calculation_provenance.sql`,
   `20261215120000_speicherwert_build_pin_and_block_lease.sql`,
   `20261215130000_speicherwert_completed_reuse_and_lease_fence.sql`.
   Verify with `select version from supabase_migrations.schema_migrations
   where version >= '20261213120000' order by version;` (these four rows).
2. `SUPABASE_SERVICE_ROLE_KEY` on the `speicher-physik` and `speicherwert`
   Vercel projects.
3. Deploy SPEICHERGRENZE (provenance writing), then `speicherwert`.
4. Readiness on the deployed `speicherwert` app: `ready: true`,
   `buildIdSource: "vercel"`.

## Local development: local Supabase stack

Local work never touches the hosted project. `config.toml` describes a local stack
(`supabase start`), `seed.sql` creates two test users, and both apps read
`apps/*/.env.development.local` (higher `next dev` precedence than `.env.local`), which
points at `http://127.0.0.1:54321`. `apps/*/.env.local` keep the production values and
stay untouched; they are only used when `.env.development.local` is absent.

Tooling (macOS, installed once with Homebrew; no admin rights needed):

```bash
brew install supabase/tap/supabase   # Supabase CLI
brew install colima docker           # Docker runtime without Docker Desktop
colima start --cpu 4 --memory 6      # once per login session (Docker Desktop / OrbStack work too)
```

Stack:

```bash
supabase start      # first run pulls images; applies migrations/, post-deploy/*.sql, seed.sql
supabase status     # URLs + the (public, well-known) local anon key
supabase db reset   # wipe + re-apply migrations, post-deploy and seed
supabase stop       # keep data; `supabase stop --no-backup` to discard it
```

- API `http://127.0.0.1:54321` · Studio `http://127.0.0.1:54323` · Mailpit `http://127.0.0.1:54324`
- Realtime, Storage, Edge Runtime and Analytics are disabled in `config.toml` (not used).
- The local stack gets **both** steps applied (`migrations/` and `post-deploy/`), i.e. the
  final state after the production rollout.

Apps — ports are fixed by `@pv-auth/session`: hub `http://localhost:3000`, SpeicherGrenze
`http://localhost:3001`. The auth cookie is host-only on `localhost`, so one hub login is
valid on both ports.

```bash
npm run dev:hub               # apps/pvnavigator-web on :3000
npm run dev:speicher-physik   # apps/speicher-physik on :3001 (also: npm run dev)
```

`apps/*/.env.development.local` (same content in both apps; create if missing):

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY from `supabase status`>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_HUB_URL=http://localhost:3000
NEXT_PUBLIC_SPEICHER_GRENZE_URL=http://localhost:3001
```

### Seeded test users (`seed.sql`, local only)

| E-Mail             | Passwort           | Zugang                                               |
| ------------------ | ------------------ | ---------------------------------------------------- |
| `test@example.com` | `TestNutzer-2026!` | kostenlos, beliebig viele Adressen                    |
| `abo@example.com`  | `TestNutzer-2026!` | ebenfalls kostenlos; der Testzeitraum schränkt den Zugang nicht ein |
| `admin@example.com` | `TestNutzer-2026!` | wie oben, zusätzlich Administrator (`/admin`)         |

E-mail confirmation is off locally, so additional users can also be created through
`/konto-erstellen`. Mail goes to Mailpit, never to a real inbox.

### Test data: grant a paid period

Run in the SQL editor (or with the service role), never from the app:

```sql
-- 30 paid days from now, 50 addresses, marked as test data
insert into public.subscription_periods (user_id, period_start, period_end, address_limit, source)
values ('<auth.users.id>', now(), now() + interval '30 days', 50, 'test');

-- Quota behaviour with a small limit
insert into public.subscription_periods (user_id, period_start, period_end, address_limit, source)
values ('<auth.users.id>', now(), now() + interval '30 days', 2, 'test');

-- Period boundary: an already expired period
insert into public.subscription_periods (user_id, period_start, period_end, source)
values ('<auth.users.id>', now() - interval '40 days', now() - interval '10 days', 'test');

-- Inspect
select * from public.free_addresses where user_id = '<auth.users.id>';
select * from public.subscription_period_addresses where user_id = '<auth.users.id>';
select id, created_at, access_tier, address_key, summary_address
  from public.calculations where user_id = '<auth.users.id>' order by created_at desc;
```

Deleting a test period does not touch saved calculations; their `access_tier`
is frozen at creation. A period inserted here no longer changes who may
calculate an address. Open access ignores it.

## Migration history alignment (2026-11-14)

The two VAT migrations were already applied to production with timestamps different
from their original local filenames. Their SQL was compared with the statements
stored in `supabase_migrations.schema_migrations` and matches after ignoring
comments and whitespace. Local filenames now use the recorded production versions:

- `20261106181518` → `20261106181748_accept_german_vat_gross_amounts.sql`
- `20261106202013` → `20261106202138_accept_eu_vat_on_paid_invoices.sql`

Only filenames were aligned; no production SQL or history rows were changed. Keep
these migrations as historical records, even while the platform is free. Do not
reapply them or create duplicate versions. `20261113203647_free_open_access.sql`
is also already recorded in production.
