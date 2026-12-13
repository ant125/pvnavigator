-- Speicherwert jobs: persisted operating-year ledger and pricing (B9).
--
-- One Speicherwert job belongs to exactly one stored SPEICHERGRENZE
-- calculation (the source) and to the owner of that calculation. The job
-- holds everything needed to reproduce the physics ledger without the
-- source row changing underneath it:
--
--   * a frozen copy of the source input, the source household-load pipeline
--     token, the source model versions and a digest of the source snapshot,
--   * the canonical job input (Speicherwert parameters) and its SHA-256,
--     computed here from jsonb text,
--   * the pinned PV profile: v1 requires the PV weather document stored with
--     the source calculation (private.calculation_pv_weather); its SHA-256 is
--     pinned at creation. A source without stored PV is refused with
--     PVN_SPEICHERWERT_SOURCE_PV_MISSING (new SPEICHERGRENZE run required),
--   * the ledger header (simulation parameters and 0 kWh baseline) and one
--     ledger row per operating year,
--   * after finalization, a ledger SHA-256 over the header and all years.
--
-- Pricing rows reference the completed ledger by SHA-256. Repricing adds a
-- row; it never touches the ledger and never needs physics.
--
-- Source compatibility (policy speicherwert-source-reuse/v1, same rules as
-- assessSourceReuseV1 in packages/energy-simulation/src/sourceReusePolicy.ts):
--   * result_schema_version = 'speicher-grenze-result/v3',
--   * battery_model_version = '1.2.0' (pv-core BATTERY_MODEL_VERSION),
--   * EV-first PV-surplus rows need zero_storage_baseline_version
--     'zero-storage-baseline/v2'; an unknown marker, a marker on another EV
--     mode, or EV metadata contradicting the input are rejected as invalid.
-- A TS test keeps both implementations in agreement.
--
-- Trust boundary:
--   * Authoritative writes (create + PV pinning, ledger header, ledger years,
--     finalization, pricing) are server-only: EXECUTE is granted to
--     service_role alone and each function also requires auth.role() =
--     'service_role'. The trusted server verifies the signed-in user's
--     session and passes that user id as p_user_id; the function continues
--     only when p_user_id owns the job (and, on create, the source
--     calculation). Browser credentials (anon key, user JWT) cannot execute
--     them.
--   * Reads (job summary, ledger, pricings) stay owner-scoped for
--     authenticated users via auth.uid(); they take no user id.
--
-- Concurrency: every write locks the job row (FOR UPDATE), so chunk writes,
-- finalization and pricing are serialized per job. Writes are idempotent:
-- the same content (content SHA-256) is a no-op, different content for an
-- occupied slot raises PVN_SPEICHERWERT_CONFLICT.
--
-- Tables live in schema private with RLS enabled and no grants for client
-- roles. All functions are SECURITY DEFINER with an empty search_path.
--
-- Payloads are gzip bytes. sha256 is recomputed here over the gzip bytes.
-- content_sha256 is the SHA-256 of the uncompressed canonical JSON,
-- supplied and verified by the TS codec after gunzip; it is the identity
-- used for idempotency because gzip output may differ between zlib builds.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table private.speicherwert_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source_calculation_id uuid not null
    references public.calculations (id) on delete cascade,
  format_version text not null default 'speicherwert-job/v1',
  status text not null default 'pending',

  job_input jsonb not null,
  job_input_sha256 text not null,

  source_reuse_policy_id text not null,
  source_result_schema_version text not null,
  source_battery_model_version text not null,
  source_zero_storage_baseline_version text,
  source_ev_first boolean not null,
  source_input jsonb not null,
  source_household_load_pipeline text not null,
  source_snapshot_sha256 text not null,

  battery_model_version text not null,
  zero_storage_baseline_version text not null,
  capacity_curve_id text not null,
  capacity_sampling text not null,
  backup_reserve_kwh numeric not null,
  nominal_capacities_kwh numeric[] not null,
  operating_years integer[] not null,
  weather_years integer[] not null,
  chunk_operating_years integer not null,

  pv_source text not null default 'source-calculation',
  pv_format_version text not null default 'speicher-grenze-pv-weather/v1',
  pv_sha256 text not null,

  header_format_version text,
  header_payload bytea,
  header_sha256 text,
  header_content_sha256 text,
  header_uncompressed_bytes integer,

  ledger_sha256 text,
  validation jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,

  constraint speicherwert_jobs_format_version
    check (format_version = 'speicherwert-job/v1'),
  constraint speicherwert_jobs_status
    check (status in ('pending', 'complete')),
  constraint speicherwert_jobs_job_input_sha256
    check (job_input_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_jobs_source_policy
    check (source_reuse_policy_id = 'speicherwert-source-reuse/v1'),
  constraint speicherwert_jobs_source_schema
    check (source_result_schema_version = 'speicher-grenze-result/v3'),
  constraint speicherwert_jobs_source_battery_model
    check (source_battery_model_version = battery_model_version),
  constraint speicherwert_jobs_source_baseline
    check (
      (source_ev_first and source_zero_storage_baseline_version = 'zero-storage-baseline/v2')
      or (not source_ev_first and source_zero_storage_baseline_version is null)
    ),
  constraint speicherwert_jobs_source_snapshot_sha256
    check (source_snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_jobs_baseline_version
    check (zero_storage_baseline_version = 'zero-storage-baseline/v2'),
  constraint speicherwert_jobs_operating_years
    check (operating_years = array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]),
  constraint speicherwert_jobs_weather_years
    check (weather_years = array[2006,2007,2008,2009,2010,2011,2012,2013,2014,
                                 2015,2016,2017,2018,2019,2020]),
  constraint speicherwert_jobs_capacities
    check (cardinality(nominal_capacities_kwh) between 1 and 64),
  constraint speicherwert_jobs_reserve
    check (backup_reserve_kwh >= 0),
  constraint speicherwert_jobs_chunk
    check (chunk_operating_years between 1 and 15),
  constraint speicherwert_jobs_pv_source
    check (pv_source = 'source-calculation'),
  constraint speicherwert_jobs_pv_format
    check (pv_format_version = 'speicher-grenze-pv-weather/v1'),
  constraint speicherwert_jobs_pv_sha256
    check (pv_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_jobs_header_complete
    check (
      (header_payload is null and header_format_version is null
        and header_sha256 is null and header_content_sha256 is null
        and header_uncompressed_bytes is null)
      or
      (header_payload is not null
        and header_format_version = 'speicherwert-ledger-header/v1'
        and header_sha256 ~ '^[0-9a-f]{64}$'
        and header_content_sha256 ~ '^[0-9a-f]{64}$'
        and header_uncompressed_bytes between 1 and 1048576
        and octet_length(header_payload) between 1 and 262144)
    ),
  constraint speicherwert_jobs_completion
    check (
      (status = 'pending' and ledger_sha256 is null and completed_at is null
        and validation is null)
      or
      (status = 'complete' and ledger_sha256 ~ '^[0-9a-f]{64}$'
        and completed_at is not null and validation is not null
        and header_payload is not null)
    ),
  constraint speicherwert_jobs_idempotent_create
    unique (user_id, source_calculation_id, job_input_sha256)
);

create index speicherwert_jobs_source_idx
  on private.speicherwert_jobs (source_calculation_id);

comment on table private.speicherwert_jobs is
  'Speicherwert job per source SPEICHERGRENZE calculation: frozen source copy, job input, pinned source PV, ledger header and completion. Not exposed through the Data API. Removed with the calculation.';

create table private.speicherwert_ledger_years (
  job_id uuid not null
    references private.speicherwert_jobs (id) on delete cascade,
  operating_year integer not null,
  format_version text not null,
  payload bytea not null,
  sha256 text not null,
  content_sha256 text not null,
  uncompressed_bytes integer not null,
  compressed_bytes integer not null,
  header_content_sha256 text not null,
  pv_sha256 text not null,
  created_at timestamptz not null default now(),
  primary key (job_id, operating_year),
  constraint speicherwert_ledger_years_year
    check (operating_year between 1 and 15),
  constraint speicherwert_ledger_years_format
    check (format_version = 'speicherwert-ledger-year/v1'),
  constraint speicherwert_ledger_years_payload_size
    check (octet_length(payload) between 1 and 1000000),
  constraint speicherwert_ledger_years_gzip_header
    check (get_byte(payload, 0) = 31 and get_byte(payload, 1) = 139),
  constraint speicherwert_ledger_years_sha256
    check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_ledger_years_content_sha256
    check (content_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_ledger_years_uncompressed_bytes
    check (uncompressed_bytes between 1 and 4194304),
  constraint speicherwert_ledger_years_compressed_bytes
    check (compressed_bytes = octet_length(payload)),
  constraint speicherwert_ledger_years_header_sha256
    check (header_content_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_ledger_years_pv_sha256
    check (pv_sha256 ~ '^[0-9a-f]{64}$')
);

comment on table private.speicherwert_ledger_years is
  'Meter ledger of one operating year for all nominal capacities and weather years (gzip JSON). Insert-once per (job, year).';

create table private.speicherwert_pricings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null
    references private.speicherwert_jobs (id) on delete cascade,
  economics_version text not null,
  assumptions jsonb not null,
  assumptions_sha256 text not null,
  ledger_sha256 text not null,
  format_version text not null,
  payload bytea not null,
  sha256 text not null,
  content_sha256 text not null,
  uncompressed_bytes integer not null,
  compressed_bytes integer not null,
  created_at timestamptz not null default now(),
  constraint speicherwert_pricings_economics_version
    check (economics_version = 'speicherwert-economics/v1'),
  constraint speicherwert_pricings_assumptions
    check (jsonb_typeof(assumptions) = 'object'),
  constraint speicherwert_pricings_assumptions_sha256
    check (assumptions_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_pricings_ledger_sha256
    check (ledger_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_pricings_format
    check (format_version = 'speicherwert-pricing-result/v1'),
  constraint speicherwert_pricings_payload_size
    check (octet_length(payload) between 1 and 1000000),
  constraint speicherwert_pricings_gzip_header
    check (get_byte(payload, 0) = 31 and get_byte(payload, 1) = 139),
  constraint speicherwert_pricings_sha256
    check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_pricings_content_sha256
    check (content_sha256 ~ '^[0-9a-f]{64}$'),
  constraint speicherwert_pricings_uncompressed_bytes
    check (uncompressed_bytes between 1 and 4194304),
  constraint speicherwert_pricings_compressed_bytes
    check (compressed_bytes = octet_length(payload)),
  constraint speicherwert_pricings_idempotent
    unique (job_id, economics_version, assumptions_sha256)
);

comment on table private.speicherwert_pricings is
  'Pricing of a completed ledger: assumptions, economics version and benefit result. One row per distinct assumption set; repricing never changes the ledger.';

alter table private.speicherwert_jobs enable row level security;
alter table private.speicherwert_ledger_years enable row level security;
alter table private.speicherwert_pricings enable row level security;

revoke all on table private.speicherwert_jobs
  from public, anon, authenticated, service_role;
revoke all on table private.speicherwert_ledger_years
  from public, anon, authenticated, service_role;
revoke all on table private.speicherwert_pricings
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Private helpers (schema private is not in the Data API schema list)
-- ---------------------------------------------------------------------------

-- Decode base64 gzip, enforce the byte cap and the gzip magic, and verify
-- the SHA-256 of the gzip bytes.
create or replace function private.speicherwert_decode_payload(
  p_payload_base64 text,
  p_sha256 text,
  p_max_bytes integer
)
returns bytea
language plpgsql
set search_path = ''
as $$
declare
  v_sha text := lower(coalesce(p_sha256, ''));
  v_payload bytea;
begin
  if v_sha !~ '^[0-9a-f]{64}$' then
    raise exception 'PVN_SPEICHERWERT_CHECKSUM' using errcode = '22023';
  end if;
  if p_payload_base64 is null
     or char_length(p_payload_base64) < 4
     or char_length(p_payload_base64) > ((p_max_bytes + 2) / 3) * 4
     or char_length(p_payload_base64) % 4 <> 0
     or p_payload_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'PVN_SPEICHERWERT_PAYLOAD' using errcode = '22023';
  end if;
  begin
    v_payload := decode(p_payload_base64, 'base64');
  exception
    when others then
      raise exception 'PVN_SPEICHERWERT_PAYLOAD' using errcode = '22023';
  end;
  if octet_length(v_payload) < 2 or octet_length(v_payload) > p_max_bytes then
    raise exception 'PVN_SPEICHERWERT_SIZE' using errcode = '22023';
  end if;
  if get_byte(v_payload, 0) is distinct from 31
     or get_byte(v_payload, 1) is distinct from 139 then
    raise exception 'PVN_SPEICHERWERT_GZIP' using errcode = '22023';
  end if;
  if encode(extensions.digest(v_payload, 'sha256'), 'hex') is distinct from v_sha then
    raise exception 'PVN_SPEICHERWERT_CHECKSUM' using errcode = '22023';
  end if;
  return v_payload;
end;
$$;

revoke all on function private.speicherwert_decode_payload(text, text, integer)
  from public, anon, authenticated, service_role;

create or replace function private.speicherwert_check_content_sha(p_sha256 text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if lower(coalesce(p_sha256, '')) !~ '^[0-9a-f]{64}$' then
    raise exception 'PVN_SPEICHERWERT_CHECKSUM' using errcode = '22023';
  end if;
  return lower(p_sha256);
end;
$$;

revoke all on function private.speicherwert_check_content_sha(text)
  from public, anon, authenticated, service_role;

-- Source compatibility, policy speicherwert-source-reuse/v1. Mirrors
-- assessSourceReuseV1 (order of checks included). Returns the EV-first flag
-- and the baseline marker; raises otherwise.
create or replace function private.speicherwert_assess_source(
  p_input jsonb,
  p_snapshot jsonb,
  p_result_schema_version text,
  p_battery_model_version text
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ev jsonb;
  v_meta jsonb;
  v_ev_first boolean;
  v_marker text := null;
begin
  if p_result_schema_version is null or p_battery_model_version is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  if p_result_schema_version <> 'speicher-grenze-result/v3' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_SCHEMA' using errcode = '22023';
  end if;
  if p_battery_model_version <> '1.2.0' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_BATTERY_MODEL' using errcode = '22023';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object'
     or jsonb_typeof(p_snapshot) is distinct from 'object' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  if p_snapshot ? 'zero_storage_baseline_version' then
    if p_snapshot -> 'zero_storage_baseline_version'
       is distinct from '"zero-storage-baseline/v2"'::jsonb then
      raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
    end if;
    v_marker := 'zero-storage-baseline/v2';
  end if;

  v_ev := p_input -> 'ev';
  v_ev_first := coalesce(
    jsonb_typeof(v_ev) = 'object'
      and v_ev -> 'enabled' = 'true'::jsonb
      and v_ev -> 'chargingStrategy' = '"pv-surplus"'::jsonb
      and coalesce(v_ev -> 'phaseMode', 'null'::jsonb) = 'null'::jsonb,
    false
  );

  if not v_ev_first then
    if v_marker is not null then
      raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
    end if;
    return jsonb_build_object('ev_first', false, 'zero_storage_baseline_version', null);
  end if;

  v_meta := p_snapshot -> 'ev';
  if not coalesce(
       jsonb_typeof(v_meta) = 'object'
         and v_meta -> 'enabled' = 'true'::jsonb
         and coalesce(v_meta -> 'phaseMode', 'null'::jsonb) = 'null'::jsonb,
       false
     ) then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;
  if v_marker is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_LEGACY_BASELINE' using errcode = '22023';
  end if;
  return jsonb_build_object('ev_first', true, 'zero_storage_baseline_version', v_marker);
end;
$$;

revoke all on function private.speicherwert_assess_source(jsonb, jsonb, text, text)
  from public, anon, authenticated, service_role;

-- Read path: job owned by auth.uid(). Missing and foreign ids raise the same.
create or replace function private.speicherwert_owned_job(p_job_id uuid)
returns private.speicherwert_jobs
language plpgsql
stable
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_job private.speicherwert_jobs;
begin
  if v_user is null then
    raise exception 'PVN_SPEICHERWERT_UNAUTHENTICATED' using errcode = '42501';
  end if;
  select * into v_job from private.speicherwert_jobs
   where id = p_job_id and user_id = v_user;
  if not found then
    raise exception 'PVN_SPEICHERWERT_NOT_FOUND' using errcode = '42501';
  end if;
  return v_job;
end;
$$;

revoke all on function private.speicherwert_owned_job(uuid)
  from public, anon, authenticated, service_role;

-- Server write path: caller must be service_role; the server passes the user
-- id it verified from the session. Locks the job row. Missing and foreign
-- ids raise the same.
create or replace function private.speicherwert_require_server(p_user_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'PVN_SPEICHERWERT_SERVER_ONLY' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'PVN_SPEICHERWERT_UNAUTHENTICATED' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.speicherwert_require_server(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.speicherwert_server_job(
  p_user_id uuid,
  p_job_id uuid
)
returns private.speicherwert_jobs
language plpgsql
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
begin
  perform private.speicherwert_require_server(p_user_id);
  select * into v_job from private.speicherwert_jobs
   where id = p_job_id and user_id = p_user_id
   for update;
  if not found then
    raise exception 'PVN_SPEICHERWERT_NOT_FOUND' using errcode = '42501';
  end if;
  return v_job;
end;
$$;

revoke all on function private.speicherwert_server_job(uuid, uuid)
  from public, anon, authenticated, service_role;

-- Ledger manifest digest: header content SHA-256 and every year's content
-- SHA-256 in operating-year order. The TS finalizer computes the same value
-- from the rows it validated.
create or replace function private.speicherwert_ledger_manifest_sha(p_job_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select encode(extensions.digest(
    'speicherwert-ledger-manifest/v1' || E'\n'
      || 'header:' || job.header_content_sha256 || E'\n'
      || coalesce((
           select string_agg(
                    'year:' || ly.operating_year || ':' || ly.content_sha256,
                    E'\n' order by ly.operating_year)
             from private.speicherwert_ledger_years as ly
            where ly.job_id = job.id
         ), ''),
    'sha256'), 'hex')
  from private.speicherwert_jobs as job
  where job.id = p_job_id;
$$;

revoke all on function private.speicherwert_ledger_manifest_sha(uuid)
  from public, anon, authenticated, service_role;

-- Job summary returned by create/load/finalize.
create or replace function private.speicherwert_job_json(p_job private.speicherwert_jobs)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'job_id', p_job.id,
    'format_version', p_job.format_version,
    'status', p_job.status,
    'source_calculation_id', p_job.source_calculation_id,
    'job_input', p_job.job_input,
    'job_input_sha256', p_job.job_input_sha256,
    'source_reuse_policy_id', p_job.source_reuse_policy_id,
    'source_result_schema_version', p_job.source_result_schema_version,
    'source_battery_model_version', p_job.source_battery_model_version,
    'source_zero_storage_baseline_version', p_job.source_zero_storage_baseline_version,
    'source_ev_first', p_job.source_ev_first,
    'source_input', p_job.source_input,
    'source_household_load_pipeline', p_job.source_household_load_pipeline,
    'source_snapshot_sha256', p_job.source_snapshot_sha256,
    'battery_model_version', p_job.battery_model_version,
    'zero_storage_baseline_version', p_job.zero_storage_baseline_version,
    'pv_source', p_job.pv_source,
    'pv_format_version', p_job.pv_format_version,
    'pv_sha256', p_job.pv_sha256,
    'header_content_sha256', p_job.header_content_sha256,
    'ledger_years', coalesce((
      select jsonb_agg(ly.operating_year order by ly.operating_year)
        from private.speicherwert_ledger_years as ly
       where ly.job_id = p_job.id
    ), '[]'::jsonb),
    'ledger_sha256', p_job.ledger_sha256,
    'validation', p_job.validation,
    'created_at', p_job.created_at,
    'completed_at', p_job.completed_at
  );
$$;

revoke all on function private.speicherwert_job_json(private.speicherwert_jobs)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Create (idempotent). Validates ownership, source compatibility and the
-- job input; freezes the source copy; pins the source PV when it exists.
-- ---------------------------------------------------------------------------

create or replace function public.create_speicherwert_job(
  p_user_id uuid,
  p_source_calculation_id uuid,
  p_job_input jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := p_user_id;
  v_calc public.calculations;
  v_assess jsonb;
  v_sim jsonb;
  v_pv jsonb;
  v_pipeline jsonb;
  v_caps jsonb;
  v_cap numeric;
  v_prev numeric := null;
  v_caps_array numeric[] := '{}';
  v_reserve numeric;
  v_chunk integer;
  v_source_pv_sha text;
  v_pv_source text;
  v_job_sha text;
  v_job private.speicherwert_jobs;
  v_created boolean := false;
begin
  perform private.speicherwert_require_server(p_user_id);

  -- FOR SHARE: the source cannot change between the checks and the copy.
  select * into v_calc
    from public.calculations
   where id = p_source_calculation_id
     and user_id = v_user
   for share;
  if not found then
    raise exception 'PVN_SPEICHERWERT_NOT_FOUND' using errcode = '42501';
  end if;
  if v_calc.product_key <> 'speicher_grenze' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  v_assess := private.speicherwert_assess_source(
    v_calc.input, v_calc.result_snapshot,
    v_calc.result_schema_version, v_calc.battery_model_version
  );

  v_pipeline := v_calc.result_snapshot -> 'householdLoadPipeline';
  if jsonb_typeof(v_pipeline) is distinct from 'string' then
    raise exception 'PVN_SPEICHERWERT_SOURCE_INVALID' using errcode = '22023';
  end if;

  -- Job input shape. Semantics (scenario mapping, PV decoding) live in TS;
  -- here only identity, source equality and the fixed v1 axes are checked.
  if jsonb_typeof(p_job_input) is distinct from 'object'
     or octet_length(p_job_input::text) > 131072
     or p_job_input -> 'formatVersion' is distinct from '"speicherwert-job-input/v1"'::jsonb
     or p_job_input ->> 'sourceCalculationId' is distinct from p_source_calculation_id::text
     or p_job_input -> 'sourceReusePolicyId' is distinct from '"speicherwert-source-reuse/v1"'::jsonb
     or jsonb_typeof(p_job_input -> 'scenario') is distinct from 'object'
     or jsonb_typeof(p_job_input -> 'simulation') is distinct from 'object'
     or jsonb_typeof(p_job_input -> 'pv') is distinct from 'object' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  if p_job_input -> 'scenario' -> 'sourceInput' is distinct from v_calc.input
     or p_job_input -> 'scenario' -> 'householdLoadPipeline' is distinct from v_pipeline then
    raise exception 'PVN_SPEICHERWERT_SOURCE_CHANGED' using errcode = '22023';
  end if;

  v_sim := p_job_input -> 'simulation';
  if v_sim ->> 'batteryModelVersion' is distinct from v_calc.battery_model_version
     or v_sim -> 'zeroStorageBaselineVersion' is distinct from '"zero-storage-baseline/v2"'::jsonb
     or v_sim -> 'operatingYears' is distinct from '[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]'::jsonb
     or v_sim -> 'weatherYears' is distinct from
          '[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020]'::jsonb
     or jsonb_typeof(v_sim -> 'capacityCurveId') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'capacitySampling') is distinct from 'string'
     or jsonb_typeof(v_sim -> 'backupReserveKwh') is distinct from 'number'
     or jsonb_typeof(v_sim -> 'chunkOperatingYears') is distinct from 'number'
     or jsonb_typeof(v_sim -> 'nominalCapacitiesKwh') is distinct from 'array' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  v_reserve := (v_sim ->> 'backupReserveKwh')::numeric;
  if v_reserve < 0 then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;
  if (v_sim ->> 'chunkOperatingYears') !~ '^[0-9]+$' then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;
  v_chunk := (v_sim ->> 'chunkOperatingYears')::integer;
  if v_chunk < 1 or v_chunk > 15 then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  v_caps := v_sim -> 'nominalCapacitiesKwh';
  if jsonb_array_length(v_caps) < 1 or jsonb_array_length(v_caps) > 64 then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;
  for v_cap in
    select e.value::text::numeric
      from jsonb_array_elements(v_caps) with ordinality as e(value, n)
     where jsonb_typeof(e.value) = 'number'
     order by e.n
  loop
    if v_cap <= 0 or (v_prev is not null and v_cap <= v_prev) then
      raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
    end if;
    v_prev := v_cap;
    v_caps_array := v_caps_array || v_cap;
  end loop;
  if cardinality(v_caps_array) <> jsonb_array_length(v_caps) then
    raise exception 'PVN_SPEICHERWERT_JOB_INPUT' using errcode = '22023';
  end if;

  -- PV: v1 requires the profile stored with the source calculation.
  v_pv := p_job_input -> 'pv';
  v_pv_source := v_pv ->> 'source';
  select weather.sha256 into v_source_pv_sha
    from private.calculation_pv_weather as weather
   where weather.calculation_id = v_calc.id
     and weather.format_version = 'speicher-grenze-pv-weather/v1';
  if v_source_pv_sha is null then
    raise exception 'PVN_SPEICHERWERT_SOURCE_PV_MISSING' using errcode = '22023';
  end if;
  if v_pv_source is distinct from 'source-calculation'
     or v_pv ->> 'sha256' is distinct from v_source_pv_sha then
    raise exception 'PVN_SPEICHERWERT_PV_SOURCE' using errcode = '22023';
  end if;

  v_job_sha := encode(extensions.digest(p_job_input::text, 'sha256'), 'hex');

  insert into private.speicherwert_jobs (
    user_id, source_calculation_id, job_input, job_input_sha256,
    source_reuse_policy_id, source_result_schema_version,
    source_battery_model_version, source_zero_storage_baseline_version,
    source_ev_first, source_input, source_household_load_pipeline,
    source_snapshot_sha256,
    battery_model_version, zero_storage_baseline_version,
    capacity_curve_id, capacity_sampling, backup_reserve_kwh,
    nominal_capacities_kwh, operating_years, weather_years,
    chunk_operating_years, pv_source, pv_sha256
  )
  values (
    v_user, v_calc.id, p_job_input, v_job_sha,
    'speicherwert-source-reuse/v1', v_calc.result_schema_version,
    v_calc.battery_model_version, v_assess ->> 'zero_storage_baseline_version',
    (v_assess ->> 'ev_first')::boolean, v_calc.input, v_pipeline #>> '{}',
    encode(extensions.digest(v_calc.result_snapshot::text, 'sha256'), 'hex'),
    v_calc.battery_model_version, 'zero-storage-baseline/v2',
    v_sim ->> 'capacityCurveId', v_sim ->> 'capacitySampling', v_reserve,
    v_caps_array, array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],
    array[2006,2007,2008,2009,2010,2011,2012,2013,2014,2015,2016,2017,2018,2019,2020],
    v_chunk, v_pv_source, v_source_pv_sha
  )
  on conflict (user_id, source_calculation_id, job_input_sha256) do nothing
  returning * into v_job;

  if found then
    v_created := true;
  else
    select * into v_job
      from private.speicherwert_jobs
     where user_id = v_user
       and source_calculation_id = v_calc.id
       and job_input_sha256 = v_job_sha;
  end if;

  return private.speicherwert_job_json(v_job) || jsonb_build_object('created', v_created);
end;
$$;

comment on function public.create_speicherwert_job(uuid, uuid, jsonb) is
  'Server-only. Creates (or returns the identical existing) Speicherwert job for a source calculation owned by p_user_id (verified by the server). Enforces source reuse policy v1 and pins the stored source PV.';

-- ---------------------------------------------------------------------------
-- Load job summary
-- ---------------------------------------------------------------------------

create or replace function public.load_speicherwert_job(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return private.speicherwert_job_json(private.speicherwert_owned_job(p_job_id));
end;
$$;

comment on function public.load_speicherwert_job(uuid) is
  'Returns the job summary when auth.uid() owns it; raises PVN_SPEICHERWERT_NOT_FOUND otherwise.';

-- ---------------------------------------------------------------------------
-- Ledger header (simulation parameters + 0 kWh baseline). Set-once.
-- ---------------------------------------------------------------------------

create or replace function public.store_speicherwert_ledger_header(
  p_user_id uuid,
  p_job_id uuid,
  p_format_version text,
  p_payload_base64 text,
  p_sha256 text,
  p_content_sha256 text,
  p_uncompressed_bytes integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_payload bytea;
  v_content text;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  if p_format_version is distinct from 'speicherwert-ledger-header/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1 or p_uncompressed_bytes > 1048576 then
    raise exception 'PVN_SPEICHERWERT_HEADER' using errcode = '22023';
  end if;
  v_content := private.speicherwert_check_content_sha(p_content_sha256);
  v_payload := private.speicherwert_decode_payload(p_payload_base64, p_sha256, 262144);

  if v_job.header_content_sha256 is not null then
    if v_job.header_content_sha256 = v_content then
      return jsonb_build_object('job_id', v_job.id, 'content_sha256', v_content,
                                'status', 'unchanged');
    end if;
    raise exception 'PVN_SPEICHERWERT_CONFLICT' using errcode = '22023';
  end if;

  update private.speicherwert_jobs
     set header_format_version = p_format_version,
         header_payload = v_payload,
         header_sha256 = lower(p_sha256),
         header_content_sha256 = v_content,
         header_uncompressed_bytes = p_uncompressed_bytes
   where id = v_job.id;

  return jsonb_build_object('job_id', v_job.id, 'content_sha256', v_content,
                            'status', 'stored');
end;
$$;

comment on function public.store_speicherwert_ledger_header(uuid, uuid, text, text, text, text, integer) is
  'Server-only. Stores the ledger header once. Same content again: no-op. Different content: PVN_SPEICHERWERT_CONFLICT.';

-- ---------------------------------------------------------------------------
-- Ledger year. Insert-once per (job, operating year).
-- ---------------------------------------------------------------------------

create or replace function public.store_speicherwert_ledger_year(
  p_user_id uuid,
  p_job_id uuid,
  p_operating_year integer,
  p_format_version text,
  p_payload_base64 text,
  p_sha256 text,
  p_content_sha256 text,
  p_uncompressed_bytes integer,
  p_header_content_sha256 text,
  p_pv_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_payload bytea;
  v_content text;
  v_existing text;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  if lower(coalesce(p_pv_sha256, '')) is distinct from v_job.pv_sha256 then
    raise exception 'PVN_SPEICHERWERT_PV_MISMATCH' using errcode = '22023';
  end if;
  if v_job.header_content_sha256 is null then
    raise exception 'PVN_SPEICHERWERT_HEADER_MISSING' using errcode = '22023';
  end if;
  if lower(coalesce(p_header_content_sha256, '')) is distinct from v_job.header_content_sha256 then
    raise exception 'PVN_SPEICHERWERT_HEADER_MISMATCH' using errcode = '22023';
  end if;
  if p_operating_year is null or not (p_operating_year = any (v_job.operating_years)) then
    raise exception 'PVN_SPEICHERWERT_YEAR' using errcode = '22023';
  end if;
  if p_format_version is distinct from 'speicherwert-ledger-year/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1 or p_uncompressed_bytes > 4194304 then
    raise exception 'PVN_SPEICHERWERT_HEADER' using errcode = '22023';
  end if;
  v_content := private.speicherwert_check_content_sha(p_content_sha256);
  v_payload := private.speicherwert_decode_payload(p_payload_base64, p_sha256, 1000000);

  select ly.content_sha256 into v_existing
    from private.speicherwert_ledger_years as ly
   where ly.job_id = v_job.id and ly.operating_year = p_operating_year;
  if found then
    if v_existing = v_content then
      return jsonb_build_object('job_id', v_job.id, 'operating_year', p_operating_year,
                                'content_sha256', v_content, 'status', 'unchanged');
    end if;
    raise exception 'PVN_SPEICHERWERT_CONFLICT' using errcode = '22023';
  end if;
  if v_job.status <> 'pending' then
    -- Unreachable for a consistent job (complete implies all years exist).
    raise exception 'PVN_SPEICHERWERT_JOB_COMPLETE' using errcode = '22023';
  end if;

  insert into private.speicherwert_ledger_years (
    job_id, operating_year, format_version, payload, sha256, content_sha256,
    uncompressed_bytes, compressed_bytes, header_content_sha256, pv_sha256
  ) values (
    v_job.id, p_operating_year, p_format_version, v_payload, lower(p_sha256),
    v_content, p_uncompressed_bytes, octet_length(v_payload),
    v_job.header_content_sha256, v_job.pv_sha256
  );

  return jsonb_build_object('job_id', v_job.id, 'operating_year', p_operating_year,
                            'content_sha256', v_content, 'status', 'stored');
end;
$$;

comment on function public.store_speicherwert_ledger_year(uuid, uuid, integer, text, text, text, text, integer, text, text) is
  'Server-only. Stores one operating year of the ledger (requires pinned PV and header, both matched). Same content again: no-op. Different content: PVN_SPEICHERWERT_CONFLICT.';

-- ---------------------------------------------------------------------------
-- Load ledger (header + years). Works for pending jobs too; callers decide.
-- ---------------------------------------------------------------------------

create or replace function public.load_speicherwert_ledger(p_job_id uuid)
returns table (
  part text,
  operating_year integer,
  format_version text,
  payload_base64 text,
  sha256 text,
  content_sha256 text,
  uncompressed_bytes integer,
  compressed_bytes integer,
  header_content_sha256 text,
  pv_sha256 text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'PVN_SPEICHERWERT_UNAUTHENTICATED' using errcode = '42501';
  end if;
  return query
  select 'header'::text,
         null::integer,
         job.header_format_version,
         replace(encode(job.header_payload, 'base64'), E'\n', ''),
         job.header_sha256,
         job.header_content_sha256,
         job.header_uncompressed_bytes,
         octet_length(job.header_payload),
         job.header_content_sha256,
         job.pv_sha256
    from private.speicherwert_jobs as job
   where job.id = p_job_id
     and job.user_id = v_user
     and job.header_payload is not null
  union all
  select 'year'::text,
         ly.operating_year,
         ly.format_version,
         replace(encode(ly.payload, 'base64'), E'\n', ''),
         ly.sha256,
         ly.content_sha256,
         ly.uncompressed_bytes,
         ly.compressed_bytes,
         ly.header_content_sha256,
         ly.pv_sha256
    from private.speicherwert_ledger_years as ly
    join private.speicherwert_jobs as job on job.id = ly.job_id
   where ly.job_id = p_job_id
     and job.user_id = v_user
   order by 1, 2;
end;
$$;

comment on function public.load_speicherwert_ledger(uuid) is
  'Returns header and year rows of a job owned by auth.uid(). Otherwise no row.';

-- ---------------------------------------------------------------------------
-- Finalize. Complete only with every operating year, the header and the PV
-- pinned, and only when the caller-validated ledger digest matches.
-- ---------------------------------------------------------------------------

create or replace function public.finalize_speicherwert_job(
  p_user_id uuid,
  p_job_id uuid,
  p_ledger_sha256 text,
  p_validation jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_years integer[];
  v_manifest text;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);

  if v_job.status = 'complete' then
    if v_job.ledger_sha256 = lower(coalesce(p_ledger_sha256, '')) then
      return private.speicherwert_job_json(v_job) || jsonb_build_object('finalized', false);
    end if;
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;

  if v_job.header_content_sha256 is null then
    raise exception 'PVN_SPEICHERWERT_INCOMPLETE' using errcode = '22023';
  end if;
  select coalesce(array_agg(ly.operating_year order by ly.operating_year), '{}')
    into v_years
    from private.speicherwert_ledger_years as ly
   where ly.job_id = v_job.id;
  if v_years is distinct from v_job.operating_years then
    raise exception 'PVN_SPEICHERWERT_INCOMPLETE' using errcode = '22023';
  end if;
  if exists (
    select 1 from private.speicherwert_ledger_years as ly
     where ly.job_id = v_job.id
       and (ly.header_content_sha256 <> v_job.header_content_sha256
            or ly.pv_sha256 <> v_job.pv_sha256)
  ) then
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;

  if jsonb_typeof(p_validation) is distinct from 'object'
     or p_validation -> 'validator' is distinct from '"speicherwert-ledger-validation/v1"'::jsonb
     or p_validation -> 'status' is distinct from '"passed"'::jsonb then
    raise exception 'PVN_SPEICHERWERT_VALIDATION' using errcode = '22023';
  end if;

  v_manifest := private.speicherwert_ledger_manifest_sha(v_job.id);
  if v_manifest is distinct from lower(coalesce(p_ledger_sha256, '')) then
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;

  update private.speicherwert_jobs
     set status = 'complete',
         ledger_sha256 = v_manifest,
         validation = p_validation,
         completed_at = now()
   where id = v_job.id
  returning * into v_job;

  return private.speicherwert_job_json(v_job) || jsonb_build_object('finalized', true);
end;
$$;

comment on function public.finalize_speicherwert_job(uuid, uuid, text, jsonb) is
  'Server-only. Marks a job complete when all operating years 1-15, the header and the PV are present and the validated ledger digest matches. Idempotent.';

-- ---------------------------------------------------------------------------
-- Pricing (completed jobs only). One row per distinct assumption set.
-- ---------------------------------------------------------------------------

create or replace function public.store_speicherwert_pricing(
  p_user_id uuid,
  p_job_id uuid,
  p_economics_version text,
  p_assumptions jsonb,
  p_ledger_sha256 text,
  p_format_version text,
  p_payload_base64 text,
  p_sha256 text,
  p_content_sha256 text,
  p_uncompressed_bytes integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.speicherwert_jobs;
  v_payload bytea;
  v_content text;
  v_assumptions_sha text;
  v_existing private.speicherwert_pricings;
  v_id uuid;
begin
  v_job := private.speicherwert_server_job(p_user_id, p_job_id);
  if v_job.status <> 'complete' then
    raise exception 'PVN_SPEICHERWERT_NOT_COMPLETE' using errcode = '22023';
  end if;
  if lower(coalesce(p_ledger_sha256, '')) is distinct from v_job.ledger_sha256 then
    raise exception 'PVN_SPEICHERWERT_LEDGER_MISMATCH' using errcode = '22023';
  end if;
  if p_economics_version is distinct from 'speicherwert-economics/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if jsonb_typeof(p_assumptions) is distinct from 'object'
     or octet_length(p_assumptions::text) > 65536 then
    raise exception 'PVN_SPEICHERWERT_ASSUMPTIONS' using errcode = '22023';
  end if;
  if p_format_version is distinct from 'speicherwert-pricing-result/v1' then
    raise exception 'PVN_SPEICHERWERT_FORMAT' using errcode = '22023';
  end if;
  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1 or p_uncompressed_bytes > 4194304 then
    raise exception 'PVN_SPEICHERWERT_HEADER' using errcode = '22023';
  end if;
  v_content := private.speicherwert_check_content_sha(p_content_sha256);
  v_payload := private.speicherwert_decode_payload(p_payload_base64, p_sha256, 1000000);
  v_assumptions_sha := encode(extensions.digest(p_assumptions::text, 'sha256'), 'hex');

  select * into v_existing
    from private.speicherwert_pricings as pricing
   where pricing.job_id = v_job.id
     and pricing.economics_version = p_economics_version
     and pricing.assumptions_sha256 = v_assumptions_sha;
  if found then
    if v_existing.content_sha256 = v_content then
      return jsonb_build_object('pricing_id', v_existing.id, 'job_id', v_job.id,
                                'assumptions_sha256', v_assumptions_sha,
                                'status', 'unchanged');
    end if;
    raise exception 'PVN_SPEICHERWERT_CONFLICT' using errcode = '22023';
  end if;

  insert into private.speicherwert_pricings (
    job_id, economics_version, assumptions, assumptions_sha256, ledger_sha256,
    format_version, payload, sha256, content_sha256, uncompressed_bytes,
    compressed_bytes
  ) values (
    v_job.id, p_economics_version, p_assumptions, v_assumptions_sha,
    v_job.ledger_sha256, p_format_version, v_payload, lower(p_sha256), v_content,
    p_uncompressed_bytes, octet_length(v_payload)
  )
  returning id into v_id;

  return jsonb_build_object('pricing_id', v_id, 'job_id', v_job.id,
                            'assumptions_sha256', v_assumptions_sha,
                            'status', 'stored');
end;
$$;

comment on function public.store_speicherwert_pricing(uuid, uuid, text, jsonb, text, text, text, text, text, integer) is
  'Server-only. Stores a pricing of a completed ledger owned by p_user_id. Same assumptions and content: no-op. Same assumptions, different content: PVN_SPEICHERWERT_CONFLICT.';

create or replace function public.load_speicherwert_pricings(p_job_id uuid)
returns table (
  pricing_id uuid,
  economics_version text,
  assumptions jsonb,
  assumptions_sha256 text,
  ledger_sha256 text,
  format_version text,
  payload_base64 text,
  sha256 text,
  content_sha256 text,
  uncompressed_bytes integer,
  compressed_bytes integer,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'PVN_SPEICHERWERT_UNAUTHENTICATED' using errcode = '42501';
  end if;
  return query
  select pricing.id, pricing.economics_version, pricing.assumptions,
         pricing.assumptions_sha256, pricing.ledger_sha256, pricing.format_version,
         replace(encode(pricing.payload, 'base64'), E'\n', ''),
         pricing.sha256, pricing.content_sha256, pricing.uncompressed_bytes,
         pricing.compressed_bytes, pricing.created_at
    from private.speicherwert_pricings as pricing
    join private.speicherwert_jobs as job on job.id = pricing.job_id
   where pricing.job_id = p_job_id
     and job.user_id = v_user
   order by pricing.created_at, pricing.id;
end;
$$;

comment on function public.load_speicherwert_pricings(uuid) is
  'Returns all pricings of a job owned by auth.uid(). Otherwise no row.';

-- ---------------------------------------------------------------------------
-- Privileges: writes for service_role only, reads for authenticated only.
-- ---------------------------------------------------------------------------

revoke all on function public.create_speicherwert_job(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.create_speicherwert_job(uuid, uuid, jsonb) to service_role;

revoke all on function public.store_speicherwert_ledger_header(uuid, uuid, text, text, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.store_speicherwert_ledger_header(uuid, uuid, text, text, text, text, integer)
  to service_role;

revoke all on function public.store_speicherwert_ledger_year(uuid, uuid, integer, text, text, text, text, integer, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.store_speicherwert_ledger_year(uuid, uuid, integer, text, text, text, text, integer, text, text)
  to service_role;

revoke all on function public.finalize_speicherwert_job(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.finalize_speicherwert_job(uuid, uuid, text, jsonb) to service_role;

revoke all on function public.store_speicherwert_pricing(uuid, uuid, text, jsonb, text, text, text, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.store_speicherwert_pricing(uuid, uuid, text, jsonb, text, text, text, text, text, integer)
  to service_role;

revoke all on function public.load_speicherwert_job(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.load_speicherwert_job(uuid) to authenticated;

revoke all on function public.load_speicherwert_ledger(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.load_speicherwert_ledger(uuid) to authenticated;

revoke all on function public.load_speicherwert_pricings(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.load_speicherwert_pricings(uuid) to authenticated;
