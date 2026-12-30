begin;
set local search_path=ossoolli_preview,pg_catalog;
-- Staging only. No implicit backfill of signed dates or mandates.
alter table bank_mandates alter column cap_fils drop not null;
alter table bank_mandates add constraint no_new_cap check(cap_fils is null) not valid;
alter table contract_versions add column effective_on date;
create unique index one_version_start on contract_versions(contract_id,effective_on);
alter table ledger drop constraint ledger_source_ref_key;
alter table ledger add unique(contract_id,source_ref);
create table period_closures(
 contract_id uuid, version integer not null, period date check(extract(day from period)=1),
 primary key(contract_id,period), foreign key(contract_id,version) references contract_versions,
 closed_at timestamptz not null default now()
);
alter table period_closures enable row level security;
alter table period_closures force row level security;
revoke all on period_closures from public,anon,authenticated;
create trigger freeze_closure before update or delete or truncate on period_closures
 for each statement execute function immutable_record();
create trigger freeze_mandate before update or delete or truncate on bank_mandates
 for each statement execute function immutable_record();

create function check_period() returns trigger language plpgsql
 set search_path=ossoolli_preview,pg_catalog as $$
declare month_start date; active_version integer;
begin
 perform 1 from contracts where id=new.contract_id for update;
 if tg_table_name='contract_versions' then
   if new.effective_on is null or exists(select from ledger where contract_id=new.contract_id and due_on>=new.effective_on) or exists(select from period_closures where contract_id=new.contract_id
    and period>=date_trunc('month',new.effective_on::timestamp)::date) then raise exception 'INVALID_VERSION_START';end if;
   return new;
 elsif tg_table_name='period_closures' then
   month_start:=new.period;
   if not exists(select from owner_statement s where s.contract_id=new.contract_id and s.version=new.version
    and s.due_on>=month_start and s.due_on<month_start+interval '1 month' and s.fee is not null and s.due>0)
   then raise exception 'PERIOD_NOT_READY';end if;
 else
   month_start:=date_trunc('month',new.due_on::timestamp)::date;
   if exists(select from period_closures where contract_id=new.contract_id and period=month_start)
   then raise exception 'PERIOD_CLOSED';end if;
 end if;
 -- First partial month uses the first effective day. Subsequent months use day one.
 select version into active_version from contract_versions v where v.contract_id=new.contract_id
 and v.effective_on<month_start+interval '1 month'
 order by (v.effective_on<=month_start) desc,
 case when v.effective_on<=month_start then v.effective_on end desc, v.effective_on asc limit 1;
 if active_version is distinct from new.version then raise exception 'VERSION_MISMATCH';end if;
 if tg_table_name='ledger' then
   if new.due_on<(select effective_on from contract_versions where contract_id=new.contract_id and version=new.version)
   then raise exception 'BEFORE_START';end if;
 end if;
 return new;
end $$;
create trigger version_dates before insert on contract_versions for each row execute function check_period();
create trigger close_month before insert on period_closures for each row execute function check_period();
create trigger a_check_closed before insert on ledger for each row execute function check_period();
create or replace view public.preview_statements with (security_invoker=true) as
 select s.contract_id,s.version,s.due_on,s.due::text as due_fils,s.paid::text as paid_fils,
 s.fee::text as fee_fils,s.expected_net::text as expected_net_fils,s.state,
 s.confirmed_fee::text as mock_confirmed_fee_fils,s.confirmed_net::text as mock_confirmed_net_fils
 from owner_statement s join public.preview_leases l on l.id=s.contract_id;
create or replace function validate_credit() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
declare available numeric; outstanding numeric;
begin
 -- Serialize imports per contract, then per statement line.
 perform 1 from contracts where id=new.contract_id for update;
 if exists(select from ledger where contract_id=new.contract_id and source_ref=new.source_ref) then
   if exists(select from ledger where contract_id=new.contract_id and source_ref=new.source_ref and
     (contract_id,version,due_on,kind,fils,bank_ref,reverses) is not distinct from
     (new.contract_id,new.version,new.due_on,new.kind,new.fils,new.bank_ref,new.reverses)) then return null; end if;
   raise exception 'conflicting replay';
 end if;
 if new.kind='payment' then
  select fils into available from bank_lines where ref=new.bank_ref and contract_id=new.contract_id
    and version=new.version and direction='credit' for update;
  if not found then raise exception 'invalid bank credit'; end if;
  select available-coalesce(sum(e.fils),0) into available from ledger e where e.bank_ref=new.bank_ref
   and not exists(select from ledger r where r.reverses=e.id);
  select sum(case when e.kind='payment' then -e.fils::numeric else e.fils end) into outstanding
   from ledger e where e.contract_id=new.contract_id and e.version=new.version and e.due_on=new.due_on
   and e.kind in ('charge','replacement','payment') and not exists(select from ledger r where r.reverses=e.id);
  if new.fils>available or new.fils>coalesce(outstanding,0) then raise exception 'allocation exceeds balance'; end if;
 end if;
 return new;
end $$;
commit;
