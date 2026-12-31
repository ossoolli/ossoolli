do $$ begin if exists(select from auth.users) or exists(select from ossoolli_preview.membership) then raise exception 'expected empty staging';end if;end $$;
create schema ossoolli_public;
revoke all on schema ossoolli_public from public,anon,authenticated,service_role;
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
alter table ossoolli_public.requests enable row level security;
revoke all on ossoolli_public.requests from public,anon,authenticated,service_role;
create table ossoolli_public.desk_members (
 actor uuid primary key references auth.users(id), active boolean not null default false
);
create table ossoolli_public.desk_assignments (
 reference uuid primary key references ossoolli_public.requests(reference),
 actor uuid not null references ossoolli_public.desk_members(actor),
 expires_at timestamptz not null, revoked_at timestamptz
);
create table ossoolli_public.desk_events (
 event_id uuid primary key default gen_random_uuid(), actor uuid not null,
 reference uuid not null, revealed_at timestamptz not null default clock_timestamp()
);
create index on ossoolli_public.desk_events(actor,revealed_at);
create index on ossoolli_public.desk_assignments(actor,expires_at);
alter table ossoolli_public.desk_members enable row level security;
alter table ossoolli_public.desk_assignments enable row level security;
alter table ossoolli_public.desk_events enable row level security;
revoke all on ossoolli_public.desk_members,ossoolli_public.desk_assignments,ossoolli_public.desk_events
 from public,anon,authenticated,service_role;
-- Dedicated staff identities only. Do not add these users to preview_accounts.
create function public.desk_requests(p_reference uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null or not ossoolli_preview.live_session()
   or exists(select from public.preview_accounts where user_id=u)
   or not exists(select from ossoolli_public.desk_members where actor=u and active for share)
 then raise insufficient_privilege; end if;
 if p_reference is null then
   select coalesce(jsonb_agg(q),'[]'::jsonb) into result from (
    select a.reference,r.accepted_at from ossoolli_public.desk_assignments a
    join ossoolli_public.requests r using(reference)
    where a.actor=u and a.revoked_at is null and a.expires_at>clock_timestamp() and r.consent
    order by r.accepted_at desc limit 10
   ) q;
   return result;
 end if;
 perform pg_advisory_xact_lock(1710,hashtext(u::text));
 select jsonb_build_object('name',r.contact_name,'phone',r.phone) into result
 from ossoolli_public.desk_assignments a join ossoolli_public.requests r using(reference)
 where a.reference=p_reference and a.actor=u and a.revoked_at is null
 and a.expires_at>clock_timestamp() and r.consent for share of a;
 if result is null then raise insufficient_privilege; end if;
 if (select count(*) from ossoolli_public.desk_events where actor=u
     and revealed_at>clock_timestamp()-interval '60 seconds')>=3 then
   raise exception using errcode='PT429', message='review limit';
 end if;
 insert into ossoolli_public.desk_events(actor,reference) values(u,p_reference);
 return result;
end $$;
revoke all on function public.desk_requests(uuid) from public,anon,service_role;
grant execute on function public.desk_requests(uuid) to authenticated;


create table ossoolli_preview.pilot_invites(
 actor uuid primary key references auth.users(id) on delete cascade,
 factor uuid unique not null, role_name text not null check(role_name in ('owner','tenant','admin','legal','finance','desk')),
 workspace uuid, scope text, expires_at timestamptz not null,
 check((workspace is null)=(role_name='desk')),
 check(case when role_name in ('owner','tenant') then scope is not null and scope in ('A','B') else scope is null end)
);
alter table ossoolli_preview.pilot_invites enable row level security;
revoke all on ossoolli_preview.pilot_invites from public, anon, authenticated, service_role;
create or replace function ossoolli_preview.live_session() returns boolean
language sql stable security definer set search_path='' as $$
select exists (
 select from auth.sessions s join ossoolli_preview.pilot_invites i on i.actor=s.user_id and i.factor=s.factor_id
 join auth.mfa_factors f on f.user_id=s.user_id and f.id=i.factor
 where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
 and auth.jwt()->>'aal'='aal2' and s.aal::text='aal2' and s.oauth_client_id is null
 and f.factor_type::text='totp' and f.status::text='verified'
 and (s.not_after is null or s.not_after>now()) and i.expires_at>now()
 and s.created_at>now()-interval '10 minutes'
 and case when i.role_name='desk' then
   exists(select from ossoolli_public.desk_members d where d.actor=i.actor and d.active)
   and not exists(select from public.preview_accounts a where a.user_id=i.actor)
   and not exists(select from ossoolli_preview.membership m where m.user_id=i.actor)
 else exists(select from public.preview_accounts a join ossoolli_preview.membership m using(user_id)
   where a.user_id=i.actor and a.kind=i.role_name and a.scope is not distinct from i.scope
   and m.workspace_id=i.workspace and m.kind=case when i.role_name='admin' then 'manager' else i.role_name end)
   and not exists(select from ossoolli_preview.membership m where m.user_id=i.actor and m.workspace_id<>i.workspace)
 end
)
$$;
do $guard$
declare t regclass;
begin
 for t in select oid::regclass from pg_class where relnamespace='ossoolli_preview'::regnamespace and relkind='r' and relrowsecurity and relname<>'pilot_invites'
 loop
 execute format('create policy pilot_strong_session on %s as restrictive for all to authenticated using ((select ossoolli_preview.live_session())) with check ((select ossoolli_preview.live_session()))',t);
 end loop;
end $guard$;
create policy pilot_strong_session on public.preview_accounts as restrictive for all to authenticated using ((select ossoolli_preview.live_session())) with check ((select ossoolli_preview.live_session()));
