begin;
set local search_path=ossoolli_preview,pg_catalog;
create table units(id uuid primary key,property_id uuid not null references properties,unique(id,property_id));
alter table contracts add unique(id,property_id);
create table contract_versions (
 contract_id uuid references contracts, version integer check(version>0),
 unit_id uuid not null, property_id uuid not null,
 foreign key(contract_id,property_id) references contracts(id,property_id),
 foreign key(unit_id,property_id) references units(id,property_id),
 primary key(contract_id,version)
);
create table approvals (
 id uuid primary key, contract_id uuid, version integer,
 purpose text not null check(purpose in ('mandate','credit','lawsuit','claim')),
 approved_at timestamptz not null, actor uuid not null,
 check(contract_id is not null and version is not null),
 foreign key(contract_id,version) references contract_versions,
 unique(id,contract_id,version,purpose)
);
create table bank_mandates (
 contract_id uuid, version integer, approval uuid not null,
 purpose text not null default 'mandate' check(purpose='mandate'),
 basis_points integer not null check(basis_points between 0 and 10000),
 cap_fils bigint not null check(cap_fils>=0),
 valid_from date not null, valid_until date not null check(valid_until>=valid_from),
 status text not null check(status in ('mock_active','revoked')),
 primary key(contract_id,version),
 foreign key(approval,contract_id,version,purpose) references approvals(id,contract_id,version,purpose)
);
-- Positive amounts. A reversal cancels the exact referenced event, never a second reversal.
create table ledger (
 id bigint generated always as identity primary key,
 contract_id uuid not null, version integer not null,
 foreign key(contract_id,version) references contract_versions,
 due_on date not null, recorded_at timestamptz not null default now(),
 kind text not null check(kind in ('charge','replacement','payment','bank_fee','bank_net','reversal')),
 fils bigint not null check(fils>0),
 source_ref text not null unique check(source_ref like 'MOCK-%'),
 reverses bigint unique references ledger,
 check((kind='reversal')=(reverses is not null))
);
create unique index monthly_charge on ledger(contract_id,date_trunc('month',due_on::timestamp)) where kind='charge';
create function guard_entry() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
begin
 if tg_op<>'INSERT' then raise exception 'append only'; end if;
 if new.kind='replacement' then
  perform 1 from contracts where id=new.contract_id for update;
  if not exists(select from ledger e join ledger r on r.reverses=e.id where e.kind='charge' and e.contract_id=new.contract_id and e.due_on=new.due_on)
   or exists(select from ledger e where e.kind='replacement' and e.contract_id=new.contract_id and e.due_on=new.due_on and not exists(select from ledger r where r.reverses=e.id))
   then raise exception 'reverse prior charge first';end if;
 end if;
 if new.kind='reversal' and not exists(select from ledger e where e.id=new.reverses
 and (e.contract_id,e.version,e.due_on,e.fils)=(new.contract_id,new.version,new.due_on,new.fils)
 and e.kind<>'reversal') then raise exception 'invalid reversal'; end if;
 return new;
end $$;
create trigger ledger_guard before insert or update or delete on ledger for each row execute function guard_entry();
create trigger ledger_truncate before truncate on ledger for each statement execute function guard_entry();
create view owner_statement with (security_invoker=true) as
 with totals as (
 select e.contract_id,e.version,e.due_on,
 sum(case when kind in ('charge','replacement') then fils else 0 end) as due,
 sum(case when kind='payment' then fils else 0 end) as paid,
 sum(case when kind='bank_fee' then fils else 0 end) as confirmed_fee,
 sum(case when kind='bank_net' then fils else 0 end) as confirmed_net
 from ledger e where kind<>'reversal' and not exists(select from ledger r where r.reverses=e.id)
 group by 1,2,3
 ), priced as (
 select t.*,case when status='mock_active' and due_on between valid_from and valid_until
 then least(cap_fils,round(least(paid,due)*basis_points/10000)) end as fee
 from totals t left join bank_mandates using(contract_id,version)
 )
 select *,paid-fee as expected_net,due-paid as outstanding,
 case when paid<>due or fee is null then 'review'
 when confirmed_fee=fee and confirmed_net=paid-fee then 'matched_mock'
 else 'awaiting_bank' end as state from priced;
alter table units enable row level security;
alter table units force row level security;
revoke all on units from public,anon,authenticated;
alter table contract_versions enable row level security;
alter table contract_versions force row level security;
revoke all on contract_versions from public,anon,authenticated;
alter table approvals enable row level security;
alter table approvals force row level security;
revoke all on approvals from public,anon,authenticated;
alter table bank_mandates enable row level security;
alter table bank_mandates force row level security;
revoke all on bank_mandates from public,anon,authenticated;
alter table ledger enable row level security;
alter table ledger force row level security;
revoke all on ledger from public,anon,authenticated;
-- Tenant must not see owner commissions. Internal tables have no client grants.
create policy bank_mandates_reader on bank_mandates for select to authenticated using (
 exists(select from contracts c join membership m on m.workspace_id=c.workspace_id
 where c.id=bank_mandates.contract_id and m.user_id=(select auth.uid()) and m.kind in ('manager','finance','owner'))
);
create policy ledger_reader on ledger for select to authenticated using (
 exists(select from contracts c join membership m on m.workspace_id=c.workspace_id
 where c.id=ledger.contract_id and m.user_id=(select auth.uid()) and m.kind in ('manager','finance','owner'))
);
revoke all on owner_statement from public,anon,authenticated;
grant select on bank_mandates,ledger,owner_statement to authenticated;
-- Synthetic bank credits only. No identifiers from an actual bank.
alter table contracts add unique(id,owner_user);
alter table bank_mandates add column owner_user uuid not null,
 add foreign key(contract_id,owner_user) references contracts(id,owner_user);
create table bank_lines(
 ref text primary key check(ref like 'MOCK-%'), contract_id uuid not null,
 version integer not null, owner_user uuid not null, direction text not null check(direction in ('credit','debit')),
 fils bigint not null check(fils>0), booked_at timestamptz not null,
 foreign key(contract_id,version) references contract_versions,
 foreign key(contract_id,owner_user) references contracts(id,owner_user)
);
alter table bank_lines enable row level security;
alter table bank_lines force row level security;
revoke all on bank_lines from public,anon,authenticated;
alter table ledger add column bank_ref text references bank_lines,
 add check((kind='payment')=(bank_ref is not null));
create function validate_credit() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
declare available numeric; outstanding numeric;
begin
 -- Serialize imports per contract, then per statement line.
 perform 1 from contracts where id=new.contract_id for update;
 if exists(select from ledger where source_ref=new.source_ref) then
   if exists(select from ledger where source_ref=new.source_ref and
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
create trigger allocation_guard before insert on ledger for each row execute function validate_credit();
-- Each event projects exactly two equal postings, including inverse corrections.
create view postings with (security_invoker=true) as
 select e.id, e.contract_id,e.version, s.side, e.fils,
 case when (s.side='debit')=(e.kind<>'reversal') then
   case coalesce(orig.kind,e.kind) when 'payment' then 'matched_credit' when 'bank_fee' then 'owner_fee'
    when 'bank_net' then 'owner_deposit' else 'rent_due' end
 else case coalesce(orig.kind,e.kind) when 'payment' then 'rent_due' when 'bank_fee' then 'matched_credit'
    when 'bank_net' then 'matched_credit' else 'rent_schedule' end end as account
 from ledger e left join ledger orig on orig.id=e.reverses cross join (values ('debit'),('credit')) s(side);
revoke all on postings from public,anon;
grant select on postings to authenticated;
create function immutable_record() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'append only';end $$;
create trigger immutable_audit_events before update or delete or truncate on audit_events for each statement execute function immutable_record();
create trigger immutable_bank_lines before update or delete or truncate on bank_lines for each statement execute function immutable_record();
create trigger immutable_approvals before update or delete or truncate on approvals for each statement execute function immutable_record();
create trigger immutable_contract_versions before update or delete or truncate on contract_versions for each statement execute function immutable_record();
commit;
