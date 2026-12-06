-- Combined PV weather for one SPEICHERGRENZE calculation.
--
-- One private table and two public functions. Existing tables, rows,
-- grants, policies and functions stay as they are.
--
-- The series is the summed 15-minute PV already used by the physical
-- kernel, not one object per roof and not a copy inside result_snapshot.
-- result_snapshot is rewritten by every robustness batch; this row is not.
--
-- Supabase Storage is not used. The year series and the solar days already
-- live in private bytea, with the calculation as the owner key and
-- ON DELETE CASCADE as the lifetime. A bucket would need a second
-- authorization path and a separate delete. This table follows the
-- existing path: private is not in the Data API schema list, the table
-- has no policies and no grants for client roles, and the only read and
-- write path is the two functions below.
--
-- Both functions run as the function owner, so they can reach the private
-- table, and both continue only when auth.uid() owns the calculation.
-- They take no user id. search_path is empty.
--
-- Default privileges on schema public grant EXECUTE to anon, authenticated
-- and service_role. Those grants are revoked immediately after CREATE.
-- Digest is extensions.digest (pgcrypto in the extensions schema).

create table private.calculation_pv_weather (
  calculation_id uuid primary key
    references public.calculations (id) on delete cascade,
  format_version text not null,
  payload bytea not null,
  sha256 text not null,
  uncompressed_bytes integer not null,
  compressed_bytes integer not null,
  created_at timestamptz not null default now(),
  constraint calculation_pv_weather_format_version
    check (format_version = 'speicher-grenze-pv-weather/v1'),
  constraint calculation_pv_weather_payload_size
    check (octet_length(payload) between 1 and 5000000),
  constraint calculation_pv_weather_gzip_header
    check (get_byte(payload, 0) = 31 and get_byte(payload, 1) = 139),
  constraint calculation_pv_weather_sha256
    check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint calculation_pv_weather_uncompressed_bytes
    check (uncompressed_bytes between 1 and 6291456),
  constraint calculation_pv_weather_compressed_bytes
    check (compressed_bytes = octet_length(payload))
);

comment on table private.calculation_pv_weather is
  'Gzip combined 15-minute PV for one calculation. Not exposed through the Data API. Removed with the calculation.';

comment on column private.calculation_pv_weather.payload is
  'Gzip bytes of speicher-grenze-pv-weather/v1. At most 5000000 bytes.';

comment on column private.calculation_pv_weather.uncompressed_bytes is
  'Declared plaintext size. The Node decoder refuses to expand beyond 6291456 bytes.';

comment on column private.calculation_pv_weather.sha256 is
  'Lower-case hex SHA-256 of payload, recomputed by store_calculation_pv_weather.';

alter table private.calculation_pv_weather enable row level security;

revoke all on table private.calculation_pv_weather
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Store. Ownership is auth.uid() matched to public.calculations.user_id.
-- A missing id and a foreign id raise the same error.
-- ---------------------------------------------------------------------------

create or replace function public.store_calculation_pv_weather(
  p_calculation_id uuid,
  p_format_version text,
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
begin
  if v_user is null then
    raise exception 'PVN_PV_WEATHER_UNAUTHENTICATED' using errcode = '42501';
  end if;

  if not exists (
    select 1
      from public.calculations
     where id = p_calculation_id
       and user_id = v_user
  ) then
    raise exception 'PVN_PV_WEATHER_NOT_FOUND' using errcode = '42501';
  end if;

  if p_format_version is distinct from 'speicher-grenze-pv-weather/v1' then
    raise exception 'PVN_PV_WEATHER_FORMAT' using errcode = '22023';
  end if;

  if p_uncompressed_bytes is null
     or p_uncompressed_bytes < 1
     or p_uncompressed_bytes > 6291456 then
    raise exception 'PVN_PV_WEATHER_HEADER' using errcode = '22023';
  end if;

  if v_sha !~ '^[0-9a-f]{64}$' then
    raise exception 'PVN_PV_WEATHER_CHECKSUM' using errcode = '22023';
  end if;

  -- 6666668 chars is the base64 length of both 5000000 and 5000001 bytes.
  -- Longer input is refused before decode. The exact byte cap is checked
  -- on the decoded bytea.
  if p_payload_base64 is null
     or char_length(p_payload_base64) < 4
     or char_length(p_payload_base64) > 6666668
     or char_length(p_payload_base64) % 4 <> 0
     or p_payload_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'PVN_PV_WEATHER_PAYLOAD' using errcode = '22023';
  end if;

  begin
    v_payload := decode(p_payload_base64, 'base64');
  exception
    when others then
      raise exception 'PVN_PV_WEATHER_PAYLOAD' using errcode = '22023';
  end;

  if octet_length(v_payload) < 1 or octet_length(v_payload) > 5000000 then
    raise exception 'PVN_PV_WEATHER_SIZE' using errcode = '22023';
  end if;

  if get_byte(v_payload, 0) is distinct from 31
     or get_byte(v_payload, 1) is distinct from 139 then
    raise exception 'PVN_PV_WEATHER_GZIP' using errcode = '22023';
  end if;

  v_digest := encode(extensions.digest(v_payload, 'sha256'), 'hex');
  if v_digest is distinct from v_sha then
    raise exception 'PVN_PV_WEATHER_CHECKSUM' using errcode = '22023';
  end if;

  insert into private.calculation_pv_weather (
    calculation_id,
    format_version,
    payload,
    sha256,
    uncompressed_bytes,
    compressed_bytes
  )
  values (
    p_calculation_id,
    p_format_version,
    v_payload,
    v_digest,
    p_uncompressed_bytes,
    octet_length(v_payload)
  )
  on conflict (calculation_id) do update
    set format_version = excluded.format_version,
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

comment on function public.store_calculation_pv_weather(uuid, text, text, text, integer) is
  'Stores the gzip PV weather for a calculation owned by auth.uid(). Replaces an existing row of that same calculation. No client user id.';

revoke all on function public.store_calculation_pv_weather(uuid, text, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.store_calculation_pv_weather(uuid, text, text, text, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Load. Same ownership check. Foreign and missing ids return no row.
-- ---------------------------------------------------------------------------

create or replace function public.load_calculation_pv_weather(
  p_calculation_id uuid
)
returns table (
  format_version text,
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
    raise exception 'PVN_PV_WEATHER_UNAUTHENTICATED' using errcode = '42501';
  end if;

  return query
  select
    weather.format_version,
    replace(encode(weather.payload, 'base64'), E'\n', ''),
    weather.sha256,
    weather.uncompressed_bytes,
    weather.compressed_bytes,
    weather.created_at
  from private.calculation_pv_weather as weather
  join public.calculations as calculation
    on calculation.id = weather.calculation_id
  where weather.calculation_id = p_calculation_id
    and calculation.user_id = v_user;
end;
$$;

comment on function public.load_calculation_pv_weather(uuid) is
  'Returns the gzip PV weather when auth.uid() owns the calculation. Otherwise no row.';

revoke all on function public.load_calculation_pv_weather(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.load_calculation_pv_weather(uuid)
  to authenticated;
