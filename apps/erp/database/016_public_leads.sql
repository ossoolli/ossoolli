-- Isolated review only. Provision a short-lived role credential separately.
begin;
create role lead_submit nologin noinherit nobypassrls;
grant lead_submit to authenticator;
create role lead_writer nologin noinherit nobypassrls;
grant lead_writer to current_user;
create schema ossoolli_public;
revoke all on schema ossoolli_public from public,anon,authenticated,lead_submit;
create table ossoolli_public.requests(
 request_key uuid primary key check(substr(request_key::text,15,1)='4' and substr(request_key::text,20,1) in ('8','9','a','b')),
 reference uuid unique not null default gen_random_uuid(),
 contact_name text not null check(length(contact_name) between 2 and 80 and contact_name=btrim(contact_name) and contact_name !~ '[[:cntrl:][:digit:]@<>]'),
 phone text not null check(phone ~ '^\+9627[0-9]{8}$'),
 need text check(need in ('apartment','building','commercial','call','other')),
 consent boolean not null check(consent),
 notice text not null check(notice='public-v1'),
 accepted_at timestamptz not null default clock_timestamp()
);
create table ossoolli_public.audit(
 reference uuid primary key references ossoolli_public.requests(reference),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table ossoolli_public.requests enable row level security;
alter table ossoolli_public.audit enable row level security;
revoke all on all tables in schema ossoolli_public from public,anon,authenticated,lead_submit;
grant usage on schema ossoolli_public to lead_writer;
grant select,insert on ossoolli_public.requests to lead_writer;
grant insert on ossoolli_public.audit to lead_writer;
create policy lookup_request on ossoolli_public.requests for select to lead_writer using (true);
create policy add_request on ossoolli_public.requests for insert to lead_writer with check (consent);
create policy record_request on ossoolli_public.audit for insert to lead_writer with check (true);
grant usage,create on schema public to lead_writer;
create function public.submit_public_lead(p_key text,p_name text,p_phone text,p_need text,p_consent boolean,p_notice text)
returns uuid language plpgsql security definer set search_path='' as $$
declare canonical uuid; old_row ossoolli_public.requests%rowtype; ref uuid;
begin
 if p_consent is distinct from true or p_notice is distinct from 'public-v1' then
   raise exception using errcode='22023',message='notice required';
 end if;
 if p_key is null or p_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_name is null or length(p_name) not between 2 and 80 or p_name<>btrim(p_name)
    or p_name collate "C" !~ '^[A-Za-zء-غف-يً-ْآأإؤئ ّ''’-]+$' or p_name collate "C" !~ '[A-Za-zء-غف-ي]'
    or p_phone is null or p_phone !~ '^\+9627[0-9]{8}$'
    or (p_need is not null and p_need not in ('apartment','building','commercial','call','other')) then
   raise exception using errcode='22023',message='invalid request';
 end if;
 canonical:=p_key::uuid;
 perform pg_advisory_xact_lock(1611,hashtext(canonical::text));
 perform pg_advisory_xact_lock(1612,hashtext(p_phone));
 select * into old_row from ossoolli_public.requests where request_key=canonical;
 if found then
   if (old_row.contact_name,old_row.phone,old_row.need) is distinct from (p_name,p_phone,p_need) then
     raise exception using errcode='PT409',message='request key conflict';
   end if;
   return old_row.reference;
 end if;
 insert into ossoolli_public.requests(request_key,contact_name,phone,need,consent,notice)
 values(canonical,p_name,p_phone,p_need,p_consent,p_notice) returning reference into ref;
 insert into ossoolli_public.audit(reference) values(ref);
 return ref;
end $$;
alter function public.submit_public_lead(text,text,text,text,boolean,text) owner to lead_writer;
revoke create on schema public from lead_writer;
revoke all on function public.submit_public_lead(text,text,text,text,boolean,text) from public,anon,authenticated,service_role;
grant usage on schema public to lead_submit;
grant execute on function public.submit_public_lead(text,text,text,text,boolean,text) to lead_submit;
commit;
