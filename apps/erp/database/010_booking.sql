begin;
set local search_path=ossoolli_preview,pg_catalog;
create table accounting_periods(
 contract_id uuid references contracts,period date check(extract(day from period)=1),
 primary key(contract_id,period)
);
alter table accounting_periods enable row level security;
alter table accounting_periods force row level security;
revoke all on accounting_periods from public,anon,authenticated;
create trigger fixed_period before update or delete or truncate on accounting_periods
 for each statement execute function immutable_record();
alter table period_closures add foreign key(contract_id,period) references accounting_periods;
alter table bank_lines add column value_date date not null;
alter table adjustments add column bank_ref text unique references bank_lines,
 add column reversal_of bigint unique references adjustments,
 add column value_date date not null,
 add foreign key(contract_id,settlement_period) references accounting_periods;
create or replace function price_adjustment() returns trigger language plpgsql
 set search_path=ossoolli_preview,pg_catalog as $$
declare original ledger; existing adjustments; prior numeric; recognized numeric; rate integer; line bank_lines; rev adjustments; candidate date;
begin
 select * into strict original from ledger where id=new.original_id and kind in ('charge','replacement');
 new.contract_id:=original.contract_id;
 new.version:=original.version;
 new.origin_period:=date_trunc('month',original.due_on::timestamp)::date;

 new.recorded_at:=now();
 perform 1 from contracts where id=new.contract_id for update;
 select * into existing from adjustments where contract_id=new.contract_id and source_ref=new.source_ref;
 if found then
  if (existing.original_id,existing.receipt_delta,existing.reason,existing.bank_ref,existing.reversal_of,existing.received_at)
    is not distinct from (new.original_id,new.receipt_delta,new.reason,new.bank_ref,new.reversal_of,case when new.receipt_delta>0 then existing.received_at else new.received_at end) then return null; end if;
  raise exception 'IDEMPOTENCY_CONFLICT';
 end if;
 if new.receipt_delta>0 then
  select * into strict line from bank_lines where ref=new.bank_ref and contract_id=new.contract_id and version=new.version and direction='credit' for update;
  if line.fils<>new.receipt_delta or exists(select from ledger where bank_ref=line.ref) or new.reversal_of is not null or new.reason<>'late_credit'
   then raise exception 'INVALID_CREDIT';end if;
  new.received_at:=line.booked_at;
  new.value_date:=line.value_date;
 else
  select * into strict rev from adjustments where id=new.reversal_of and original_id=new.original_id and receipt_delta>0 for update;
  if new.receipt_delta<>-rev.receipt_delta or new.bank_ref is not null or new.reason<>'correction' or new.received_at<rev.received_at
   then raise exception 'INVALID_REVERSAL';end if;
  new.value_date:=(new.received_at at time zone 'Asia/Amman')::date;
 end if;
 candidate:=greatest((new.origin_period+interval '1 month')::date,date_trunc('month',new.value_date::timestamp)::date);
 loop
  perform 1 from accounting_periods where contract_id=new.contract_id and period=candidate for update;
  if not found then raise exception 'MISSING_PERIOD';end if;
  exit when not exists(select from period_closures where contract_id=new.contract_id and period=candidate);
  candidate:=(candidate+interval '1 month')::date;
 end loop;
 new.settlement_period:=candidate;
 if exists(select from ledger where reverses=original.id) or new.received_at>now()
 then raise exception 'INVALID_ORIGINAL_OR_DATE';end if;
 select s.paid,s.fee,m.basis_points into strict prior,recognized,rate
 from owner_statement s join bank_mandates m using(contract_id,version)
 where s.contract_id=new.contract_id and s.version=new.version and s.due_on=original.due_on
 and s.fee is not null and m.cap_fils is null;
 select prior+coalesce(sum(receipt_delta),0),recognized+coalesce(sum(fee_delta),0)
 into prior,recognized from adjustments where original_id=new.original_id;
 if prior+new.receipt_delta not between 0 and original.fils then raise exception 'OUT_OF_RANGE';end if;
 new.fee_delta:=round((prior+new.receipt_delta)*rate/10000)-recognized;
 return new;
end $$;

-- Only full, single-charge imports in this path. No editing an allocation.
create function check_line_reuse() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
begin
 perform 1 from contracts where id=new.contract_id for update;
 if not exists(select from accounting_periods where contract_id=new.contract_id
 and period=date_trunc('month',new.due_on::timestamp)::date) then raise exception 'MISSING_PERIOD';end if;
 if new.bank_ref is not null and exists(select from adjustments where bank_ref=new.bank_ref)
 then raise exception 'CREDIT_ALREADY_APPLIED';end if;
 return new;
end $$;
create trigger aa_line_reuse before insert on ledger for each row execute function check_line_reuse();
-- Receipts are contract-scoped. Never expose bank references or fees to tenants.
create view public.preview_receipts with (security_invoker=true) as
 select l.contract_id,l.version,l.due_on,l.id::text as receipt_id,l.fils::text as amount_fils
 from ledger l join public.preview_leases p on p.id=l.contract_id
 where l.kind='payment' and not exists(select from ledger r where r.reverses=l.id);
revoke all on public.preview_receipts from public,anon,authenticated;
grant select on public.preview_receipts to authenticated;
commit;
