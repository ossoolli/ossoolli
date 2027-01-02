-- Disposable pilot only. Invites pin ONE selected workspace even when other grants exist.
begin;
create role pilot_gate nologin noinherit nobypassrls;
grant pilot_gate to current_user;
grant usage on schema public,ossoolli_preview to pilot_gate;

grant select(actor,workspace,role_name) on ossoolli_preview.pilot_invites to pilot_gate;
grant select(id,workspace_id,tenant_user) on ossoolli_preview.contracts to pilot_gate;
grant select(user_id,workspace_id,kind),insert(user_id,workspace_id,kind) on ossoolli_preview.membership to pilot_gate;
grant select(contract_id,kind,fils,id,reverses) on ossoolli_preview.ledger to pilot_gate;
grant execute on function ossoolli_preview.live_session() to pilot_gate;
set local search_path=ossoolli_preview,pg_catalog;
-- No access to auth schema for pilot_gate. No relation reads, arguments or arbitrary claims.
create function pilot_actor() returns uuid language sql stable security definer set search_path='' as $$select auth.uid()$$;
create function pilot_sid() returns text language sql stable security definer set search_path='' as $$select auth.jwt()->>'session_id'$$;
revoke all on function pilot_actor(),pilot_sid() from public,anon,authenticated,service_role;
grant execute on function pilot_actor(),pilot_sid() to pilot_gate;
create policy gate_invite on pilot_invites for select to pilot_gate using(actor=ossoolli_preview.pilot_actor());
create policy gate_contract on contracts for select to pilot_gate using(tenant_user=ossoolli_preview.pilot_actor());
create policy gate_members on membership for select to pilot_gate using(true);
create policy gate_add on membership for insert to pilot_gate with check(kind='tenant');
create policy gate_rent on ledger for select to pilot_gate using(kind in ('charge','replacement','reversal') and exists(select from contracts c where c.id=contract_id and c.tenant_user=ossoolli_preview.pilot_actor()));
create table registered_sessions(actor uuid not null,sid uuid primary key);
create table session_cutoffs(actor uuid primary key, exception_sid uuid not null,cutoff timestamptz not null);
grant select,insert on registered_sessions to pilot_gate;
grant select,insert,update on session_cutoffs to pilot_gate;
create table session_blocks(sid uuid primary key, blocked_at timestamptz not null default clock_timestamp());
create table applications(
 id uuid primary key, holder uuid not null, workspace uuid not null, requested_by uuid not null,
 kind text not null check(kind='tenant'), state text not null default 'pending'
 check(state in ('pending','active','suspended','revoked')), reviewer uuid,
 check(holder=requested_by),check(reviewer is null or reviewer<>holder),
 check(state='pending' or reviewer is not null)
);
create unique index single_grant on applications(holder,workspace) where state in ('pending','active');
create table access_events(id uuid primary key default gen_random_uuid(), actor uuid not null default ossoolli_preview.pilot_actor(),
 action text not null, resource uuid, occurred_at timestamptz default clock_timestamp() not null);
do $$declare t text;begin
 foreach t in array array['registered_sessions','session_cutoffs','session_blocks','applications','access_events'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from public,anon,authenticated,service_role',t);
 execute format('create policy gate_control on %I to pilot_gate using(true) with check(true)',t);
 end loop;
end$$;
grant insert on access_events to pilot_gate;
grant select,insert on session_blocks to pilot_gate;
grant select,insert,update(state,reviewer) on applications to pilot_gate;
create trigger events_fixed before update or delete or truncate on access_events for each statement execute function immutable_record();
create function transition_only() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.id,new.holder,new.workspace,new.kind,new.requested_by) is distinct from
 (old.id,old.holder,old.workspace,old.kind,old.requested_by)
 or not ((old.state='pending' and new.state in ('active','revoked')) or
 (old.state='active' and new.state in ('suspended','revoked') and new.reviewer=old.reviewer))
 then raise exception 'INVALID_TRANSITION';end if;
 return new;
end$$;
create trigger fixed_request before update on applications for each row execute function transition_only();
revoke all on function transition_only() from public;
create or replace function ossoolli_preview.live_session() returns boolean
language sql stable security definer set search_path='' as $$
select exists (
 select from auth.sessions s join ossoolli_preview.pilot_invites i on i.actor=s.user_id and i.factor=s.factor_id
 join auth.mfa_factors f on f.user_id=s.user_id and f.id=i.factor
 where not exists(select from ossoolli_preview.session_blocks b where b.sid=s.id)
 and not exists(select from ossoolli_preview.session_cutoffs x where x.actor=s.user_id and x.exception_sid<>s.id and s.created_at<=x.cutoff)
 and s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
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
   and (not exists(select from ossoolli_preview.applications a where a.holder=i.actor and a.workspace=i.workspace)
        or exists(select from ossoolli_preview.applications a where a.holder=i.actor and a.workspace=i.workspace and a.state='active'))
 end
)
$$;
create function selected_workspace() returns uuid language sql stable security definer set search_path='' as $$
 select workspace from ossoolli_preview.pilot_invites where actor=ossoolli_preview.pilot_actor() and ossoolli_preview.live_session()
$$;
create policy selected_only on membership as restrictive to authenticated using(workspace_id=(select ossoolli_preview.selected_workspace()));
create function public.register_review_denial() returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not ossoolli_preview.live_session() then raise insufficient_privilege using message='SESSION_REQUIRED';end if;
 insert into ossoolli_preview.access_events(action) values('reported_review_failure');
 return true;
end$$;
create function public.register_pilot() returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(ossoolli_preview.pilot_actor()::text,23));
 if not ossoolli_preview.live_session() then raise insufficient_privilege using message='SESSION_REQUIRED';end if;
 insert into ossoolli_preview.registered_sessions values(ossoolli_preview.pilot_actor(),(ossoolli_preview.pilot_sid())::uuid) on conflict do nothing;
 return true;
end$$;
create function public.end_other_sessions() returns integer language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if not ossoolli_preview.live_session() then raise insufficient_privilege using message='SESSION_REQUIRED';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(ossoolli_preview.pilot_actor()::text,23));
 if not ossoolli_preview.live_session() then raise insufficient_privilege using message='SESSION_REQUIRED';end if;
 insert into ossoolli_preview.session_cutoffs values(ossoolli_preview.pilot_actor(),(ossoolli_preview.pilot_sid())::uuid,clock_timestamp())
 on conflict(actor) do update set exception_sid=excluded.exception_sid,cutoff=excluded.cutoff;
 insert into ossoolli_preview.session_blocks(sid)
 select sid from ossoolli_preview.registered_sessions where actor=ossoolli_preview.pilot_actor() and sid::text<>ossoolli_preview.pilot_sid() on conflict do nothing;
 get diagnostics n=row_count;
 insert into ossoolli_preview.access_events(action) values('block_others');
 return n;
end$$;
create function public.request_tenant_access(contract uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid; k uuid:=gen_random_uuid();
begin
 if not ossoolli_preview.live_session() or not exists(select from ossoolli_preview.pilot_invites where actor=ossoolli_preview.pilot_actor() and role_name='tenant') then
 raise insufficient_privilege using message='TENANT_REQUIRED';end if;
 select workspace_id into w from ossoolli_preview.contracts where id=contract and tenant_user=ossoolli_preview.pilot_actor();
 if w is null or exists(select from ossoolli_preview.membership where user_id=ossoolli_preview.pilot_actor() and workspace_id=w)
 and not exists(select from ossoolli_preview.applications where holder=ossoolli_preview.pilot_actor() and workspace=w and state in ('suspended','revoked'))
 then raise insufficient_privilege using message='INELIGIBLE_SCOPE';end if;
 insert into ossoolli_preview.applications(id,holder,workspace,requested_by,kind) values(k,ossoolli_preview.pilot_actor(),w,ossoolli_preview.pilot_actor(),'tenant');
 insert into ossoolli_preview.access_events(action,resource) values('pending',k);
 return k;
end$$;
create function public.review_tenant_access(ticket uuid,decision text,expected text default 'pending') returns text language plpgsql security definer set search_path='' as $$
declare a ossoolli_preview.applications;
begin
 if not ossoolli_preview.live_session() then raise insufficient_privilege using message='SESSION_REQUIRED';end if;
 if not exists(select from ossoolli_preview.pilot_invites i where i.actor=ossoolli_preview.pilot_actor() and i.role_name='admin') then
 raise insufficient_privilege using message='REVIEWER_REQUIRED';end if;
 select * into a from ossoolli_preview.applications where id=ticket and workspace=ossoolli_preview.selected_workspace() for update;
 if not found or a.holder=ossoolli_preview.pilot_actor() then raise insufficient_privilege using message='REVIEW_DENIED';end if;
 if a.state is distinct from expected then raise exception 'STALE_DECISION';end if;
 if decision='active' and a.state='pending' then
 insert into ossoolli_preview.membership(user_id,workspace_id,kind) values(a.holder,a.workspace,'tenant') on conflict do nothing;
 if not exists(select from ossoolli_preview.membership where user_id=a.holder and workspace_id=a.workspace and kind='tenant') then raise exception 'ROLE_CONFLICT';end if;
 end if;
 update ossoolli_preview.applications set state=decision,reviewer=coalesce(reviewer,ossoolli_preview.pilot_actor()) where id=ticket;
 insert into ossoolli_preview.access_events(action,resource) values(decision,ticket);
 return decision;
end$$;
create function public.tenant_due(target uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce(sum(l.fils),0)::text from ossoolli_preview.contracts c
 left join ossoolli_preview.ledger l on l.contract_id=c.id and l.kind in ('charge','replacement')
 and not exists(select from ossoolli_preview.ledger rev where rev.reverses=l.id)
 where c.id=target and c.tenant_user=ossoolli_preview.pilot_actor() and c.workspace_id=ossoolli_preview.selected_workspace()
 and exists(select from ossoolli_preview.pilot_invites where actor=ossoolli_preview.pilot_actor() and role_name='tenant') group by c.id
$$;
-- Restrict the pre-existing receipt definer to the selected workspace as well.
alter function public.tenant_receipts(uuid) rename to prior_receipts;
revoke execute on function public.prior_receipts(uuid) from public,anon,authenticated;
grant execute on function public.prior_receipts(uuid) to pilot_gate;
create function public.tenant_receipts(p_contract uuid) returns table(receipt_id text,due_on date,amount_fils text,value_date date)
 language plpgsql stable security definer set search_path='' as $$
begin
 if public.tenant_due(p_contract) is null then return;end if;
 return query select * from public.prior_receipts(p_contract);
end$$;
grant create on schema ossoolli_preview,public to pilot_gate;
do $$declare f regprocedure;begin
 foreach f in array array['ossoolli_preview.selected_workspace()'::regprocedure,'public.register_review_denial()','public.register_pilot()','public.end_other_sessions()',
 'public.request_tenant_access(uuid)','public.review_tenant_access(uuid,text,text)','public.tenant_due(uuid)','public.tenant_receipts(uuid)'] loop
 execute format('alter function %s owner to pilot_gate',f);
 execute format('revoke all on function %s from public,anon,service_role',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end$$;
revoke create on schema ossoolli_preview,public from pilot_gate;
commit;
