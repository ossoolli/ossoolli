-- Review only, requires 014 and 016. No changes to ERP roles or request_staff.
begin;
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
 from public,anon,authenticated,lead_submit,lead_writer,service_role;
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
revoke all on function public.desk_requests(uuid) from public,anon,service_role,lead_submit,lead_writer;
grant execute on function public.desk_requests(uuid) to authenticated;
commit;
