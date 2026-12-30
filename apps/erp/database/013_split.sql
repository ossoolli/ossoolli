begin;
set local search_path=ossoolli_preview,pg_catalog;
-- Only match within a single signed contract version. Serialise all writes by contract.
alter table adjustments drop constraint adjustments_bank_ref_key;
create index adjustments_by_bank on adjustments(bank_ref);
create index ledger_by_bank on ledger(bank_ref);
create function remaining_credit(bank_id text) returns numeric language sql volatile
 set search_path=ossoolli_preview,pg_catalog as $$
 select b.fils::numeric
 - coalesce((select sum(l.fils) from ledger l where l.bank_ref=b.ref
  and not exists(select from ledger r where r.reverses=l.id)),0)
 - coalesce((select sum(a.receipt_delta) from adjustments a where a.bank_ref=b.ref
  and not exists(select from adjustments rev where rev.reversal_of=a.id)),0)
 from bank_lines b where b.ref=bank_id and b.direction='credit'
$$;
revoke all on function remaining_credit(text) from public,anon,authenticated;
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
  if new.reversal_of is not null or new.reason<>'late_credit'
   then raise exception 'INVALID_CREDIT';end if;
  if new.receipt_delta>remaining_credit(line.ref) then raise exception 'ALLOCATION_EXCEEDS_TRANSACTION';end if;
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


create or replace function check_line_reuse() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
begin
 perform 1 from contracts where id=new.contract_id for update;
 if not exists(select from accounting_periods where contract_id=new.contract_id
 and period=date_trunc('month',new.due_on::timestamp)::date) then raise exception 'MISSING_PERIOD';end if;
 if new.bank_ref is not null and not exists(select from ledger where contract_id=new.contract_id and source_ref=new.source_ref)
 and new.fils>remaining_credit(new.bank_ref) then raise exception 'ALLOCATION_EXCEEDS_TRANSACTION';end if;
 return new;
end $$;
-- One atomic batch. Each target is an existing, unreversed rent charge.
create table allocation_batches(
 contract_id uuid references contracts, request_id uuid, bank_ref text not null references bank_lines,
 parts jsonb not null, primary key(contract_id,request_id)
);
alter table allocation_batches enable row level security;
alter table allocation_batches force row level security;
revoke all on allocation_batches from public,anon,authenticated;
create trigger fixed_batch before update or delete or truncate on allocation_batches
 for each statement execute function immutable_record();
create function allocate_mock(c uuid,credit text,k uuid,parts_json jsonb) returns uuid
 language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
declare b bank_lines; prev allocation_batches; item jsonb; charge ledger; n bigint; ref text; seen bigint[]:='{}';
begin
 if jsonb_typeof(parts_json) is distinct from 'array' or jsonb_array_length(parts_json) not between 1 and 100
 then raise exception 'INVALID_PARTS';end if;
 perform 1 from contracts where id=c for update;
 select * into prev from allocation_batches where contract_id=c and request_id=k;
 if found then
  if (prev.bank_ref,prev.parts) is distinct from (credit,parts_json) then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return k;
 end if;
 select * into strict b from bank_lines bl where bl.ref=credit and contract_id=c and direction='credit' for update;
 insert into allocation_batches values(c,k,credit,parts_json);
 for item in select value from jsonb_array_elements(parts_json) loop
  if jsonb_typeof(item)<>'object' or item-'charge'-'fils'<>'{}' or not (item ?& array['charge','fils'])
   or jsonb_typeof(item->'fils')<>'string' or jsonb_typeof(item->'charge')<>'string'
   or item->>'fils' !~ '^[1-9][0-9]{0,18}$' or item->>'charge' !~ '^[1-9][0-9]{0,18}$'
   then raise exception 'INVALID_PART';end if;
  n:=(item->>'fils')::bigint;
  select * into strict charge from ledger l where l.id=(item->>'charge')::bigint and l.contract_id=c and l.version=b.version
   and l.kind in ('charge','replacement') and not exists(select from ledger r where r.reverses=l.id);
  if charge.id=any(seen) then raise exception 'DUPLICATE_CHARGE';end if;
  seen:=array_append(seen,charge.id);
  ref:='MOCK-batch-'||k||'-'||charge.id;
  if n>remaining_credit(credit) then raise exception 'ALLOCATION_EXCEEDS_TRANSACTION';end if;
  if exists(select from period_closures where contract_id=c and period=date_trunc('month',charge.due_on::timestamp)::date) then
   insert into adjustments(original_id,source_ref,receipt_delta,reason,bank_ref) values(charge.id,ref,n,'late_credit',credit);
  else
   insert into ledger(contract_id,version,due_on,kind,fils,source_ref,bank_ref) values(c,b.version,charge.due_on,'payment',n,ref,credit);
  end if;
 end loop;
 return k;
end $$;
revoke all on function allocate_mock(uuid,text,uuid,jsonb) from public,anon,authenticated;
-- Read-only projection. Never returns bank references, actor IDs, fees or the owner balance.
create function public.tenant_receipts(p_contract uuid)
 returns table(receipt_id text,due_on date,amount_fils text,value_date date)
 language sql stable security definer set search_path='' as $$
 with permitted as (
  select c.id from ossoolli_preview.contracts c
  join ossoolli_preview.membership m on m.user_id=c.tenant_user and m.workspace_id=c.workspace_id
  join public.preview_accounts a on a.user_id=m.user_id
  where c.id=p_contract and c.tenant_user=auth.uid() and m.kind='tenant' and a.kind='tenant'
 )
 select 'P-'||e.id,e.due_on,e.fils::text,b.value_date from ossoolli_preview.ledger e
 join permitted p on p.id=e.contract_id join ossoolli_preview.bank_lines b on b.ref=e.bank_ref
 where e.kind='payment' and not exists(select from ossoolli_preview.ledger r where r.reverses=e.id)
 union all
 select 'A-'||a.id,e.due_on,a.receipt_delta::text,a.value_date from ossoolli_preview.adjustments a
 join permitted p on p.id=a.contract_id join ossoolli_preview.ledger e on e.id=a.original_id
 where a.receipt_delta>0 and not exists(select from ossoolli_preview.adjustments r where r.reversal_of=a.id)
 order by 2 desc,1
$$;
revoke all on function public.tenant_receipts(uuid) from public,anon,authenticated;
grant execute on function public.tenant_receipts(uuid) to authenticated;
commit;
