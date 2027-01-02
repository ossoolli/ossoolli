-- Disposable review DB. No delegate is provisioned by this migration.
begin;
set local search_path=ossoolli_preview,pg_catalog;
create role pilot_security nologin noinherit nobypassrls;
grant usage on schema ossoolli_preview to pilot_security;
create table revocation_delegates(
 actor uuid, workspace uuid, valid_to timestamptz not null, revoked_at timestamptz,
 primary key(actor,workspace),foreign key(actor,workspace) references membership(user_id,workspace_id) on delete cascade);
create table session_decisions(
 event_id uuid primary key default gen_random_uuid(),actor uuid not null default ossoolli_preview.pilot_actor(),
 target_digest bytea not null, allowed boolean not null, recorded_at timestamptz not null default clock_timestamp());
create table private_payloads(event_id uuid primary key references session_decisions,body jsonb not null);
alter table private_payloads enable row level security;
alter table private_payloads force row level security;
alter table revocation_delegates enable row level security;
alter table session_decisions enable row level security;
revoke all on private_payloads,revocation_delegates,session_decisions from public,authenticated,anon,service_role,pilot_security;
revoke select on requests,audit_events from authenticated;
grant select(id,event_type,occurred_at) on audit_events to authenticated;
grant select(event_id,allowed,recorded_at) on session_decisions to pilot_security;
create policy redacted_events on session_decisions for select to pilot_security using(true);
create policy report_attempt on session_decisions for insert to pilot_gate with check(actor=ossoolli_preview.pilot_actor());
grant insert(target_digest,allowed) on session_decisions to pilot_gate;
create trigger decisions_append_only before update or delete or truncate on session_decisions for each statement execute function immutable_record();
grant select on revocation_delegates to pilot_gate;
create policy delegated_only on revocation_delegates for select to pilot_gate using(actor=ossoolli_preview.pilot_actor());
-- Bind each registered session to the invitation workspace at registration, not lookup time.
alter table registered_sessions add column bound_workspace uuid;
create or replace function public.register_pilot() returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(ossoolli_preview.pilot_actor()::text,23));
 if not ossoolli_preview.live_session() then raise insufficient_privilege using message='SESSION_REQUIRED';end if;
 insert into ossoolli_preview.registered_sessions(actor,sid,bound_workspace)
 values(ossoolli_preview.pilot_actor(),(ossoolli_preview.pilot_sid())::uuid,ossoolli_preview.selected_workspace()) on conflict do nothing;
 return true;
end$$;
create function public.block_pilot_session(target uuid) returns boolean
 language plpgsql security definer set search_path='' as $$
declare n integer:=0;
begin
 if ossoolli_preview.pilot_actor() is null then raise insufficient_privilege using message='AUTH_REQUIRED';end if;
 if ossoolli_preview.live_session() and target is not null and exists(
  select from ossoolli_preview.revocation_delegates d
  join ossoolli_preview.pilot_invites i on d.actor=i.actor and d.workspace=i.workspace
  where d.actor=ossoolli_preview.pilot_actor() and i.role_name='admin' and d.revoked_at is null and d.valid_to>clock_timestamp()
 ) then
  insert into ossoolli_preview.session_blocks(sid)
  select s.sid from ossoolli_preview.registered_sessions s
   where s.actor<>ossoolli_preview.pilot_actor() and s.sid=target and s.bound_workspace=ossoolli_preview.selected_workspace()
  on conflict do nothing;
  get diagnostics n=row_count;
 end if;
 -- Returning false rather than raising commits a rejected PostgREST request.
 insert into ossoolli_preview.session_decisions(target_digest,allowed)
 values(sha256(convert_to(coalesce(target::text,'invalid'),'UTF8')),n=1);
 return n=1;
end$$;
grant create on schema public to pilot_gate;
alter function public.block_pilot_session(uuid) owner to pilot_gate;
revoke create on schema public from pilot_gate;
revoke all on function public.block_pilot_session(uuid) from public,anon,service_role;
grant execute on function public.block_pilot_session(uuid) to authenticated;
commit;
