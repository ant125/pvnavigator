# PVSHADOW geocoding guard (rate limiter)

`20261225190000_pvshadow_geocode_guard.sql` creates the database part of the
PVSHADOW address-lookup protection: a private schema `pvshadow_guard`, the roles
`pvshadow_guard_owner` (NOLOGIN, owns everything) and `pvshadow_guard_client`
(NOLOGIN until set up per environment), the function `admit_request(bytea)` and
an hourly `pg_cron` purge of records older than 24 hours.

**This folder is deliberately outside `supabase/migrations/`.** `supabase db push`
for the customer project never applies it. Where the guard runs (the customer
project or a separate Supabase project) is an owner decision; apply the file only
to the database chosen for that environment.

## Permission model

- Callers can execute only `pvshadow_guard.admit_request(p_client_hash bytea)`:
  SECURITY DEFINER, `search_path = ''`, owned by the NOLOGIN owner role. Limits
  (10/min, 40/h, 100/24 h per client; 250 per Berlin day in total) are constants
  in the function; callers cannot choose limits, budgets or environments.
- `anon`, `authenticated`, `service_role` and `authenticator` have no access to
  the schema, its tables or its functions. The tables have RLS enabled and no
  grants. `purge_expired()` is executable only by `postgres` (cron job owner).
- The client hash is an HMAC-SHA-256 of the client IP (IPv6 reduced to /64):
  pseudonymous personal data, kept for at most 24 hours.
- The client role has `CONNECTION LIMIT 20`, `statement_timeout 3s`,
  `lock_timeout 2s`, `idle_in_transaction_session_timeout 5s`.

## Apply

Single transaction, stop on the first error. A second run fails on
`schema "pvshadow_guard" already exists` and changes nothing.

Local stack (`supabase start`):

```bash
docker exec -i supabase_db_pvnavigator-local \
  psql -U postgres -d postgres -1 -v ON_ERROR_STOP=1 \
  < supabase/pvshadow-guard/20261225190000_pvshadow_geocode_guard.sql
```

Hosted project: the same file with `psql "<connection string of the postgres
user>" -1 -v ON_ERROR_STOP=1 -f ...`, only after owner approval for that project.

## Client login (per environment, out of band)

The file never sets a password. For each environment, as `postgres`:

```sql
alter role pvshadow_guard_client login password '<generated, at least 32 random characters>';
```

The application connects with `PVSHADOW_GUARD_DATABASE_URL`; only the user
`pvshadow_guard_client` (or `pvshadow_guard_client.<project-ref>` on the shared
pooler) is accepted. Non-local hosts also need `PVSHADOW_GUARD_DATABASE_CA` (the
CA certificate of the database server); the server certificate and host name are
then verified, otherwise the lookup fails closed.

To revoke access: `alter role pvshadow_guard_client nologin password null;`

## Remove

```sql
select cron.unschedule('pvshadow-guard-purge');
set role pvshadow_guard_owner;
drop schema pvshadow_guard cascade;
reset role;
drop role pvshadow_guard_client;
drop role pvshadow_guard_owner;
```

## Tests

`apps/pvshadow/src/lib/geocode/admission.db.test.ts` runs against the local stack
(`127.0.0.1:54322`) and needs this file applied locally. During the run it gives
`pvshadow_guard_client` a temporary random password and sets it back to NOLOGIN
without a password afterwards.
