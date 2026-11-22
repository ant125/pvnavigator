-- Horizontal solar days for one SPEICHERGRENZE calculation.
--
-- Adds one private table and two public functions. Existing tables, rows,
-- grants, policies and functions stay as they are. A calculation without
-- this row remains a valid report.
--
-- The weather year has to match private.calculation_year_series for the
-- same calculation. That row is the representative year already stored for
-- the report. Older reports without a year series cannot receive solar
-- days, and their snapshots are not rewritten.
--
-- Measured artifact: 81228 gzip bytes, 424287 JSON bytes. The caps below
-- are the decoder limits already enforced in Node: 1048576 gzip bytes and
-- 2097152 JSON bytes.

create table private.calculation_solar_days (
  calculation_id uuid primary key
    references public.calculations (id) on delete cascade,
  format_version text not null,
  weather_year integer not null,
  payload bytea not null,
  sha256 text not null,
  uncompressed_bytes integer not null,
  compressed_bytes integer not null,
  created_at timestamptz not null default now(),
  constraint calculation_solar_days_format_version
    check (format_version = 'speicher-grenze-solar-days/v1'),
  constraint calculation_solar_days_weather_year
    check (weather_year between 1900 and 2100),
  constraint calculation_solar_days_payload_size
    check (octet_length(payload) between 1 and 1048576),
  constraint calculation_solar_days_gzip_header
    check (get_byte(payload, 0) = 31 and get_byte(payload, 1) = 139),
  constraint calculation_solar_days_sha256
    check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint calculation_solar_days_uncompressed_bytes
    check (uncompressed_bytes between 1 and 2097152),
  constraint calculation_solar_days_compressed_bytes
    check (compressed_bytes = octet_length(payload))
);

comment on table private.calculation_solar_days is
  'Gzip horizontal solar days for one calculation. Not exposed through the Data API. Removed with the calculation.';

comment on column private.calculation_solar_days.payload is
  'Gzip bytes of speicher-grenze-solar-days/v1. At most 1048576 bytes.';

comment on column private.calculation_solar_days.uncompressed_bytes is
  'Declared JSON size. The Node decoder refuses to expand beyond 2097152 bytes.';

comment on column private.calculation_solar_days.sha256 is
  'Lower-case hex SHA-256 of payload, recomputed by store_calculation_solar_days.';

comment on column private.calculation_solar_days.weather_year is
  'Must equal private.calculation_year_series.weather_year for this calculation.';

alter table private.calculation_solar_days enable row level security;

revoke all on table private.calculation_solar_days
  from public, anon, authenticated, service_role;

-- A replaced representative year drops the solar row. The year-series write
-- itself still succeeds, and reports without solar data are unchanged.
create function private.remove_solar_days_when_weather_year_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.weather_year is distinct from new.weather_year then
    delete from private.calculation_solar_days
     where calculation_id = new.calculation_id;
  end if;
  return new;
end;
$$;

revoke all on function private.remove_solar_days_when_weather_year_changes()
  from public, anon, authenticated, service_role;
grant execute on function private.remove_solar_days_when_weather_year_changes()
  to postgres;

create trigger calculation_year_series_drop_solar_days
  after update of weather_year on private.calculation_year_series
  for each row
  execute function private.remove_solar_days_when_weather_year_changes();

-- ---------------------------------------------------------------------------
-- Store. Ownership is auth.uid() matched to public.calculations.user_id.
-- A missing id and a foreign id raise the same error.
-- ---------------------------------------------------------------------------

create or replace function public.store_calculation_solar_days(
  p_calculation_id uuid,
  p_format_version text,
  p_weather_year integer,
  p_payload_base64 text,
  p_sha256 text,
  p_uncompressed_bytes integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_sha text := lower(coalesce(p_sha256, ''));
  v_payload bytea;
  v_digest text;
  v_series_year integer;
begin
  if v_user is null then
    raise exception 'PVN_SOLAR_DAYS_UNAUTHENTICATED' using errcode = '42501';
  end if;

  if not exists (
    select 1
      from public.calculations
     where id = p_calculation_id
       and user_id = v_user
  ) then
    raise exception 'PVN_SOLAR_DAYS_NOT_FOUND' using errcode = '42501';
  end if;

  if p_format_version is distinct from 'speicher-grenze-solar-days/v1' then
    raise exception 'PVN_SOLAR_DAYS_FORMAT' using errcode = '22023';
  end if;

  select series.weather_year
    into v_series_year
    from private.calculation_year_series as series
   where series.calculation_id = p_calculation_id;

  if v_series_year is null or v_series_year is distinct from p_weather_year then
    raise exception 'PVN_SOLAR_DAYS_WEATHER_YEAR' using errcode = '22023';
  end if;

  if p_weather_year is null or p_weather_year < 1900 or p_weather_year > 2100 then
    raise exception 'PVN_SOLAR_DAYS_HEADER' using errcode = '22023';
  end if;

  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1
     or p_uncompressed_bytes > 2097152 then
    raise exception 'PVN_SOLAR_DAYS_HEADER' using errcode = '22023';
  end if;

  if v_sha !~ '^[0-9a-f]{64}$' then
    raise exception 'PVN_SOLAR_DAYS_CHECKSUM' using errcode = '22023';
  end if;

  -- 1398104 chars is the base64 length of 1048576, 1048577 and 1048578 bytes.
  -- Longer input is refused before decode. The exact byte cap is checked
  -- on the decoded bytea.
  if p_payload_base64 is null
     or char_length(p_payload_base64) < 4
     or char_length(p_payload_base64) > 1398104
     or char_length(p_payload_base64) % 4 <> 0
     or p_payload_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'PVN_SOLAR_DAYS_PAYLOAD' using errcode = '22023';
  end if;

  begin
    v_payload := decode(p_payload_base64, 'base64');
  exception
    when others then
      raise exception 'PVN_SOLAR_DAYS_PAYLOAD' using errcode = '22023';
  end;

  if octet_length(v_payload) < 1 or octet_length(v_payload) > 1048576 then
    raise exception 'PVN_SOLAR_DAYS_SIZE' using errcode = '22023';
  end if;

  if get_byte(v_payload, 0) is distinct from 31
     or get_byte(v_payload, 1) is distinct from 139 then
    raise exception 'PVN_SOLAR_DAYS_GZIP' using errcode = '22023';
  end if;

  v_digest := encode(extensions.digest(v_payload, 'sha256'), 'hex');
  if v_digest is distinct from v_sha then
    raise exception 'PVN_SOLAR_DAYS_CHECKSUM' using errcode = '22023';
  end if;

  insert into private.calculation_solar_days (
    calculation_id,
    format_version,
    weather_year,
    payload,
    sha256,
    uncompressed_bytes,
    compressed_bytes
  )
  values (
    p_calculation_id,
    p_format_version,
    p_weather_year,
    v_payload,
    v_digest,
    p_uncompressed_bytes,
    octet_length(v_payload)
  )
  on conflict (calculation_id) do update
    set format_version = excluded.format_version,
        weather_year = excluded.weather_year,
        payload = excluded.payload,
        sha256 = excluded.sha256,
        uncompressed_bytes = excluded.uncompressed_bytes,
        compressed_bytes = excluded.compressed_bytes;

  return jsonb_build_object(
    'calculation_id', p_calculation_id,
    'sha256', v_digest,
    'compressed_bytes', octet_length(v_payload)
  );
end;
$$;

comment on function public.store_calculation_solar_days(uuid, text, integer, text, text, integer) is
  'Stores the gzip solar days for a calculation owned by auth.uid(). The weather year must match the stored year series. No client user id.';

revoke all on function public.store_calculation_solar_days(uuid, text, integer, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.store_calculation_solar_days(uuid, text, integer, text, text, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Load. Same ownership check. Foreign and missing ids return no row.
-- ---------------------------------------------------------------------------

create or replace function public.load_calculation_solar_days(
  p_calculation_id uuid
)
returns table (
  format_version text,
  weather_year integer,
  payload_base64 text,
  sha256 text,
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
    raise exception 'PVN_SOLAR_DAYS_UNAUTHENTICATED' using errcode = '42501';
  end if;

  return query
  select
    solar.format_version,
    solar.weather_year,
    replace(encode(solar.payload, 'base64'), E'\n', ''),
    solar.sha256,
    solar.uncompressed_bytes,
    solar.compressed_bytes,
    solar.created_at
  from private.calculation_solar_days as solar
  join public.calculations as calculation
    on calculation.id = solar.calculation_id
  where solar.calculation_id = p_calculation_id
    and calculation.user_id = v_user;
end;
$$;

comment on function public.load_calculation_solar_days(uuid) is
  'Returns the gzip solar days when auth.uid() owns the calculation. Otherwise no row.';

revoke all on function public.load_calculation_solar_days(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.load_calculation_solar_days(uuid)
  to authenticated;
