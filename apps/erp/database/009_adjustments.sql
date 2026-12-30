begin;
set local search_path=ossoolli_preview,pg_catalog;
create table adjustments(
 id bigint generated always as identity primary key,
 contract_id uuid not null, version integer not null, original_id bigint not null references ledger,
 origin_period date not null, settlement_period date not null,
 foreign key(contract_id,origin_period) references period_closures(contract_id,period),
 foreign key(contract_id,version) references contract_versions,
 source_ref text not null check(source_ref like 'MOCK-%'), unique(contract_id,source_ref),
 receipt_delta bigint not null check(receipt_delta<>0),
 fee_delta bigint not null, reason text not null check(reason in ('late_credit','correction')),
 received_at timestamptz not null, recorded_at timestamptz not null default now(),
 check(origin_period<settlement_period)
);
alter table adjustments enable row level security;
alter table adjustments force row level security;
revoke all on adjustments from public,anon,authenticated;
create trigger preserve_adjustments before update or delete or truncate on adjustments
 for each statement execute function immutable_record();
create function price_adjustment() returns trigger language plpgsql
 set search_path=ossoolli_preview,pg_catalog as $$
declare original ledger; existing adjustments; prior numeric; recognized numeric; rate integer;
begin
 select * into strict original from ledger where id=new.original_id and kind in ('charge','replacement');
 new.contract_id:=original.contract_id;
 new.version:=original.version;
 new.origin_period:=date_trunc('month',original.due_on::timestamp)::date;
 new.settlement_period:=date_trunc('month',now() at time zone 'Asia/Amman')::date;
 new.recorded_at:=now();
 perform 1 from contracts where id=new.contract_id for update;
 select * into existing from adjustments where contract_id=new.contract_id and source_ref=new.source_ref;
 if found then
  if (existing.original_id,existing.receipt_delta,existing.reason,existing.received_at)
    is not distinct from (new.original_id,new.receipt_delta,new.reason,new.received_at) then return null; end if;
  raise exception 'IDEMPOTENCY_CONFLICT';
 end if;
 if exists(select from period_closures where contract_id=new.contract_id and period=new.settlement_period)
 then raise exception 'PERIOD_CLOSED';end if;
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
create trigger adjustment_pricing before insert on adjustments for each row execute function price_adjustment();
-- No raw reason, bank reference or actor in the owner projection.
create policy own_adjustments on adjustments for select to authenticated using (
 exists(select from contracts c join membership m on m.workspace_id=c.workspace_id
 where c.id=adjustments.contract_id and m.user_id=(select auth.uid()) and m.kind in ('owner','manager','finance'))
);
grant select(contract_id,version,origin_period,settlement_period,receipt_delta,fee_delta) on adjustments to authenticated;
create view public.preview_adjustments with (security_invoker=true) as
 select a.contract_id,a.version,a.origin_period,a.settlement_period,
 sum(receipt_delta)::text receipt_delta_fils,sum(fee_delta)::text fee_delta_fils,
 (sum(receipt_delta)-sum(fee_delta))::text net_delta_fils
 from adjustments a join public.preview_leases l on l.id=a.contract_id
 group by a.contract_id,a.version,a.origin_period,a.settlement_period;
revoke all on public.preview_adjustments from public,anon,authenticated;
grant select on public.preview_adjustments to authenticated;
create view adjustment_postings with (security_invoker=true) as
 select id,contract_id,version,settlement_period,kind,
 case when amount>0 then side else 1-side end as debit,abs(amount::numeric) fils
 from adjustments cross join lateral (values ('receipt',receipt_delta),('commission',fee_delta)) v(kind,amount)
 cross join (values(0),(1)) d(side) where amount<>0;
revoke all on adjustment_postings from public,anon,authenticated;
commit;
