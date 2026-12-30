begin;
set local search_path=ossoolli_preview,pg_catalog;
-- Private staging exercise. No public intake and no real contact details.
create table request_staff(user_id uuid primary key references auth.users on delete cascade);
create table requests(
 reference uuid primary key default gen_random_uuid(), actor uuid not null default auth.uid(),
 request_key uuid not null, unique(actor,request_key),
 display_name text not null check(display_name ~ '^TEST-[A-Z]{1,12}$'),
 phone text not null check(phone ~ '^0000[0-9]{6}$'),
 need text check(need in ('apartment','building','commercial')),
 consent boolean not null check(consent), notice text not null check(notice='preview-v2'),
 agreed_at timestamptz not null default clock_timestamp()
);
create table request_audit(
 reference uuid primary key, event text not null default 'created' check(event='created'),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table requests enable row level security;
alter table requests force row level security;
revoke all on requests from public,anon,authenticated;
alter table request_staff enable row level security;
alter table request_staff force row level security;
revoke all on request_staff from public,anon,authenticated;
alter table request_audit enable row level security;
alter table request_audit force row level security;
revoke all on request_audit from public,anon,authenticated;
grant select on request_staff,requests,request_audit to authenticated;
create policy staff_self on request_staff for select to authenticated using(user_id=(select auth.uid()));
create policy own_or_assigned on requests for select to authenticated using (
 actor=(select auth.uid()) or exists(select from request_staff where user_id=(select auth.uid()))
);
create policy staff_audit on request_audit for select to authenticated using (
 exists(select from request_staff where user_id=(select auth.uid()))
);
create trigger immutable_request_audit before update or delete or truncate on request_audit
 for each statement execute function immutable_record();
-- RPC never accepts actor, timestamp, staff status or a caller-selected reference.
create function public.preview_request(p_key uuid,p_name text,p_phone text,p_need text,p_consent boolean,p_notice text)
returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); previous ossoolli_preview.requests; receipt uuid;
begin
 if who is null or not exists(select from public.preview_accounts where user_id=who) then raise exception 'DENIED' using errcode='42501'; end if;
 if p_consent is not true or p_notice is distinct from 'preview-v2' or p_key is null then raise exception 'NO_CONSENT'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who::text,0));
 select * into previous from ossoolli_preview.requests where actor=who and request_key=p_key;
 if found then
  if (previous.display_name,previous.phone,previous.need) is distinct from (p_name,p_phone,p_need) then raise exception 'KEY_CONFLICT';end if;
  return previous.reference;
 end if;
 select reference into receipt from ossoolli_preview.requests where actor=who and display_name=p_name and phone=p_phone
 and need is not distinct from p_need and agreed_at>clock_timestamp()-interval '10 minutes' limit 1;
 if found then raise exception 'DUPLICATE_REQUEST';end if;
 if (select count(*) from ossoolli_preview.requests where actor=who and agreed_at>clock_timestamp()-interval '1 minute')>=3 then raise exception 'SLOW_DOWN';end if;
 insert into ossoolli_preview.requests(actor,request_key,display_name,phone,need,consent,notice)
 values(who,p_key,p_name,p_phone,p_need,p_consent,p_notice) returning reference into receipt;
 insert into ossoolli_preview.request_audit(reference) values(receipt);
 return receipt;
end $$;
revoke all on function public.preview_request(uuid,text,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.preview_request(uuid,text,text,text,boolean,text) to authenticated;
commit;
