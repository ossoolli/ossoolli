-- Public lead intake schema (staging/production candidate).
-- Do not run against the live marketing site until privacy notice and storage region are approved.
-- Synthetic data only during review.

begin;

create schema if not exists ossoolli_public;

-- Limited role: execute the submit function only. No direct table access.
do $$
begin
  if not exists (select from pg_roles where rolname = 'lead_submitter') then
    create role lead_submitter nologin;
  end if;
end $$;

create table if not exists ossoolli_public.leads (
  reference     uuid primary key default gen_random_uuid(),
  request_key   uuid not null,
  phone_e164    text not null,
  display_name  text not null,
  units         integer,
  location_text text,
  notes         text,
  need          text,
  consent       boolean not null,
  notice        text not null,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  agreed_at     timestamptz not null default clock_timestamp(),
  constraint leads_request_key_unique unique (request_key),
  constraint leads_phone_format check (phone_e164 ~ '^\+9627[0-9]{8}$'),
  constraint leads_name_len check (char_length(display_name) between 2 and 80),
  constraint leads_units_range check (units is null or (units >= 1 and units <= 9999)),
  constraint leads_location_len check (location_text is null or char_length(location_text) <= 120),
  constraint leads_notes_len check (notes is null or char_length(notes) <= 500),
  constraint leads_need_values check (
    need is null or need in ('apartment', 'building', 'commercial', 'call', 'other')
  ),
  constraint leads_consent_true check (consent is true),
  constraint leads_notice_nonempty check (char_length(notice) between 3 and 40)
);

create index if not exists leads_phone_agreed_idx
  on ossoolli_public.leads (phone_e164, agreed_at desc);

create table if not exists ossoolli_public.lead_audit (
  reference   uuid primary key references ossoolli_public.leads (reference),
  event       text not null default 'created',
  recorded_at timestamptz not null default clock_timestamp(),
  constraint lead_audit_event check (event = 'created')
);

alter table ossoolli_public.leads enable row level security;
alter table ossoolli_public.leads force row level security;
alter table ossoolli_public.lead_audit enable row level security;
alter table ossoolli_public.lead_audit force row level security;

revoke all on schema ossoolli_public from public, anon, authenticated;
revoke all on all tables in schema ossoolli_public from public, anon, authenticated;
grant usage on schema ossoolli_public to lead_submitter;
-- No SELECT/INSERT grants on tables for lead_submitter; only the definer function writes.

-- Normalize Jordan phone to E.164 (+9627XXXXXXXX). Returns null if invalid.
create or replace function ossoolli_public.normalize_jo_phone(raw text)
returns text
language sql
immutable
parallel safe
as $$
  select case
    when cleaned ~ '^07[0-9]{8}$' then '+962' || substr(cleaned, 2)
    when cleaned ~ '^\+9627[0-9]{8}$' then cleaned
    when cleaned ~ '^9627[0-9]{8}$' then '+' || cleaned
    else null
  end
  from (
    select regexp_replace(
      translate(coalesce(raw, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
      '[^0-9+]', '', 'g'
    ) as cleaned
  ) s;
$$;

revoke all on function ossoolli_public.normalize_jo_phone(text) from public, anon, authenticated;

-- Submit lead. Caller must be lead_submitter (or superuser in tests).
-- Does not reveal whether a phone already exists for another party.
create or replace function ossoolli_public.submit_public_lead(
  p_key          uuid,
  p_name         text,
  p_phone        text,
  p_units        integer,
  p_location     text,
  p_notes        text,
  p_need         text,
  p_consent      boolean,
  p_notice       text,
  p_utm_source   text,
  p_utm_medium   text,
  p_utm_campaign text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  phone_norm text;
  prior      ossoolli_public.leads%rowtype;
  receipt    uuid;
  recent_n   integer;
begin
  if p_key is null then
    raise exception 'REJECTED' using errcode = '22023';
  end if;
  if p_consent is not true then
    raise exception 'NO_CONSENT' using errcode = '22023';
  end if;
  if p_notice is null or char_length(btrim(p_notice)) < 3 then
    raise exception 'REJECTED' using errcode = '22023';
  end if;

  phone_norm := ossoolli_public.normalize_jo_phone(p_phone);
  if phone_norm is null then
    raise exception 'REJECTED' using errcode = '22023';
  end if;

  if p_name is null or char_length(btrim(p_name)) < 2 or char_length(p_name) > 80 then
    raise exception 'REJECTED' using errcode = '22023';
  end if;

  -- Lock on normalized phone so concurrent duplicate submits serialize.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(phone_norm, 0)
  );

  -- Idempotent same key + same payload → return existing reference.
  select * into prior
  from ossoolli_public.leads
  where request_key = p_key;

  if found then
    if (
      prior.phone_e164,
      prior.display_name,
      prior.units,
      prior.location_text,
      prior.notes,
      prior.need,
      prior.notice
    ) is distinct from (
      phone_norm,
      btrim(p_name),
      p_units,
      nullif(btrim(coalesce(p_location, '')), ''),
      nullif(btrim(coalesce(p_notes, '')), ''),
      nullif(btrim(coalesce(p_need, '')), ''),
      btrim(p_notice)
    ) then
      -- Same key, different data: reject without disclosing other records.
      raise exception 'KEY_CONFLICT' using errcode = '23505';
    end if;
    return prior.reference;
  end if;

  -- Rate limits on this phone (no cross-user disclosure beyond generic errors).
  select count(*) into recent_n
  from ossoolli_public.leads
  where phone_e164 = phone_norm
    and agreed_at > clock_timestamp() - interval '1 minute';
  if recent_n >= 2 then
    raise exception 'SLOW_DOWN' using errcode = '54000';
  end if;

  select count(*) into recent_n
  from ossoolli_public.leads
  where phone_e164 = phone_norm
    and agreed_at > clock_timestamp() - interval '1 hour';
  if recent_n >= 5 then
    raise exception 'SLOW_DOWN' using errcode = '54000';
  end if;

  -- Soft duplicate window: same phone within 10 minutes → generic conflict.
  if exists (
    select 1
    from ossoolli_public.leads
    where phone_e164 = phone_norm
      and agreed_at > clock_timestamp() - interval '10 minutes'
  ) then
    raise exception 'CONFLICT' using errcode = '23505';
  end if;

  insert into ossoolli_public.leads (
    request_key,
    phone_e164,
    display_name,
    units,
    location_text,
    notes,
    need,
    consent,
    notice,
    utm_source,
    utm_medium,
    utm_campaign
  ) values (
    p_key,
    phone_norm,
    btrim(p_name),
    p_units,
    nullif(btrim(coalesce(p_location, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    nullif(btrim(coalesce(p_need, '')), ''),
    true,
    btrim(p_notice),
    nullif(btrim(coalesce(p_utm_source, '')), ''),
    nullif(btrim(coalesce(p_utm_medium, '')), ''),
    nullif(btrim(coalesce(p_utm_campaign, '')), '')
  )
  returning reference into receipt;

  insert into ossoolli_public.lead_audit (reference) values (receipt);
  return receipt;
end;
$$;

revoke all on function ossoolli_public.submit_public_lead(
  uuid, text, text, integer, text, text, text, boolean, text, text, text, text
) from public, anon, authenticated;

grant execute on function ossoolli_public.submit_public_lead(
  uuid, text, text, integer, text, text, text, boolean, text, text, text, text
) to lead_submitter;

commit;
