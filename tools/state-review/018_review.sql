-- LOCAL disposable database only. No hosted grants. One synthetic charge/invoice per fixture.
begin;
create schema sm;
set local search_path=sm,pg_catalog;
revoke all on schema sm from public;
create table cycle(
 id uuid primary key, contract_id uuid not null, version int not null,
 foreign key(contract_id,version) references ossoolli_preview.contract_versions,
 due_on date not null, due bigint not null check(due>0), paid bigint not null default 0,
 held bigint not null default 0, fee bigint not null check(fee>0), collected bigint not null default 0,
 mandate text not null default 'pending_bank', activation uuid unique, activated_at timestamptz,
 check(paid>=0 and held>=0 and held<=due-paid and paid<=due),
 check(collected between 0 and fee),
 allocation text generated always as (case when paid=0 then 'open' when paid=due then 'settled' else 'partial' end) stored);
create table default_cases(
 number bigint generated always as identity primary key, cycle_id uuid not null references cycle,
 contract_id uuid not null, stage text not null, closed_at timestamptz);
create unique index one_active on default_cases(contract_id) where closed_at is null;
create table attempts(ref uuid primary key, cycle_id uuid not null references cycle, requested bigint not null check(requested>0), confirmed bigint check(confirmed between 0 and requested));
create unique index one_pending on attempts(cycle_id) where confirmed is null;
create table audit_events(
 event uuid primary key, actor name not null, cycle_id uuid not null references cycle,
 op text not null, amount bigint not null, evidence uuid not null, case_no bigint references default_cases,
 happened timestamptz not null default clock_timestamp());
create unique index evidence_once on audit_events(evidence) where op not in ('reply','release','confirm','reverse');
do $$declare t text;begin
 foreach t in array array['cycle','default_cases','attempts','audit_events'] loop
 execute format('alter table sm.%I enable row level security',t);
 execute format('revoke all on sm.%I from public',t);
 end loop;
end$$;
-- Trusted test adapters only. Evidence references stand for prevalidated synthetic documents.
create function apply(k uuid,c uuid,action text,n bigint,ref uuid,cn bigint default null)
returns bigint language plpgsql security definer set search_path=pg_catalog,sm,pg_temp as $$
declare x cycle; a audit_events; d default_cases; need name; outstanding bigint; result bigint:=cn;
begin
 need:=case when action in ('activate','hold','release','confirm','reverse','reply') then 'mock_bank'
 when action in ('formal_notice','lawsuit_approved','settlement_accepted','revoke','credit') then 'mock_owner'
 when action in ('served','lawsuit_filed','expired','recovered','statement') then 'mock_legal'
 else 'mock_ops' end;
 if session_user<>need or n<0 or ref is null or (action not in ('hold','confirm','reverse','attempt','reply','release') and n<>0) then raise exception 'invalid actor or input';end if;
 select * into strict x from cycle where id=c for update;
 perform pg_advisory_xact_lock(hashtextextended(x.contract_id::text,18));
 select * into a from audit_events where event=k;
 if found then
 if row(a.actor,a.cycle_id,a.op,a.amount,a.evidence,case when action='late' then null else a.case_no end)
 is distinct from row(session_user,c,action,n,ref,cn) then raise exception 'key conflict';end if;
 return a.case_no;
 end if;
 if cn is not null then
 select * into strict d from default_cases where number=cn and cycle_id=c and closed_at is null for update;
 end if;
 outstanding:=x.due-x.paid-x.held;
 if cn is null then
 case
 when action='credit' and not exists(select from audit_events where cycle_id=c and op='credit') then null;
 when action='activate' and x.mandate='pending_bank' then
 update cycle set mandate='active',activation=ref,activated_at=clock_timestamp() where id=c;
 when action='revoke' and x.mandate<>'revoked' then update cycle set mandate='revoked' where id=c;
 when action='invoiced' and x.paid>=x.fee and not exists(select from audit_events where cycle_id=c and op='invoiced') then null;
 when action='attempt' and x.paid>=x.fee and exists(select from audit_events where cycle_id=c and op='invoiced') and x.mandate='active' and n between 1 and x.fee-x.collected then
 insert into attempts values(ref,c,n,null);
 when action='reply' then
 update attempts set confirmed=n where cycle_id=c and attempts.ref=apply.ref and confirmed is null;
 if not found then raise exception 'unknown/closed attempt';end if;
 update cycle set collected=collected+n where id=c;
 when action='hold' and n between 1 and outstanding then update cycle set held=held+n where id=c;
 when action in ('confirm','release') and n>0 and exists(select from audit_events where cycle_id=c and op='hold' and evidence=ref and amount=n)
 and not exists(select from audit_events where cycle_id=c and op in ('confirm','release') and evidence=ref) then
 update cycle set held=held-n,paid=paid+case when action='confirm' then n else 0 end where id=c;
 when action='reverse' and n>0 and n<=(select sum(case when op='confirm' then amount else -amount end) from audit_events where cycle_id=c and evidence=ref and op in ('confirm','reverse')) then
 update cycle set paid=paid-n where id=c;
 when action='late' and outstanding>0 and x.due_on<(clock_timestamp() at time zone 'Asia/Amman')::date
 and exists(select from audit_events where cycle_id=c and op='credit') then
 insert into default_cases(cycle_id,contract_id,stage) values(c,x.contract_id,'late') returning number into result;
 else raise exception 'blocked cycle command';end case;
 else
 case
 when action='current' and (d.stage<>'settlement_proposed' or exists(select from audit_events where case_no=cn and op='settlement_accepted')) and x.paid=x.due and d.stage in ('late','follow_up','settlement_proposed','formal_notice') then
 update default_cases set closed_at=clock_timestamp() where number=cn;
 when (action='settlement_accepted' and d.stage='settlement_proposed') or (action='expired' and d.stage='settlement_proposed') or (action='served' and d.stage='formal_notice') or (action='statement' and d.stage='lawsuit_filed' and x.paid=x.due) then null;
 when action='recovered' and d.stage='lawsuit_filed' and x.paid=x.due and exists(select from audit_events where case_no=cn and op='statement' and happened > (select max(happened) from audit_events where cycle_id=c and op in ('confirm','reverse'))) then
 update default_cases set stage=action,closed_at=clock_timestamp() where number=cn;
 when outstanding>0 and (
 (d.stage='late' and action='follow_up') or
 (d.stage='follow_up' and action='settlement_proposed') or
 (d.stage='settlement_proposed' and action='formal_notice' and exists(select from audit_events where case_no=cn and op='expired')) or
 (d.stage='formal_notice' and action='lawsuit_approved' and exists(select from audit_events where case_no=cn and op='served')) or
 (d.stage='lawsuit_approved' and action='lawsuit_filed' and not exists(select from audit_events where cycle_id=c and op in ('confirm','reverse','hold') and happened> (select happened from audit_events where case_no=cn and op='lawsuit_approved')))) then
 update default_cases set stage=action where number=cn;
 else raise exception 'blocked case command';end case;
 end if;
 insert into audit_events(event,actor,cycle_id,op,amount,evidence,case_no) values(k,session_user,c,action,n,ref,result);
 return result;
end$$;
revoke all on function apply from public;
commit;
