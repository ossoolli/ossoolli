begin;
set local search_path=ossoolli_preview,pg_catalog;
-- One frozen statement per closed contract-month, with separately booked differences.
create table issued_statements(
 id uuid primary key default gen_random_uuid(), contract_id uuid not null, version integer not null,
 period date not null,issued_at timestamptz not null default now(),
 unique(contract_id,period),foreign key(contract_id,period) references period_closures,
 foreign key(contract_id,version) references contract_versions,
 due numeric(30,0) not null, received numeric(30,0) not null, fee numeric(30,0) not null,
 receipt_change numeric(30,0) not null, fee_change numeric(30,0) not null,
 expected_net numeric(30,0) generated always as (received+receipt_change-fee-fee_change) stored
);
alter table issued_statements enable row level security;
alter table issued_statements force row level security;
revoke all on issued_statements from public,anon,authenticated;
grant select on issued_statements to authenticated;
create policy own_issued on issued_statements for select to authenticated using(
 exists(select from contracts c join membership m on m.workspace_id=c.workspace_id
 where c.id=issued_statements.contract_id and m.user_id=(select auth.uid()) and m.kind in ('owner','manager','finance'))
);
create trigger immutable_issued before update or delete or truncate on issued_statements
 for each statement execute function immutable_record();
create function issue_statement() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
declare line owner_statement;
begin
 select * into strict line from owner_statement where contract_id=new.contract_id and version=new.version
 and due_on>=new.period and due_on<new.period+interval '1 month' and due>0;
 insert into issued_statements(contract_id,version,period,due,received,fee,receipt_change,fee_change)
 select new.contract_id,new.version,new.period,line.due,line.paid,line.fee,
 coalesce(sum(receipt_delta),0),coalesce(sum(fee_delta),0)
 from adjustments where contract_id=new.contract_id and settlement_period=new.period;
 return new;
end $$;
create trigger issue_on_close after insert on period_closures for each row execute function issue_statement();
create view public.preview_issued with (security_invoker=true) as
 select s.id,s.contract_id,s.version,s.period,s.issued_at,s.due::text due_fils,s.received::text received_fils,
 s.fee::text fee_fils,s.receipt_change::text receipt_change_fils,s.fee_change::text fee_change_fils,
 s.expected_net::text expected_net_fils
 from issued_statements s join public.preview_leases p on p.id=s.contract_id;
revoke all on public.preview_issued from public,anon,authenticated;
grant select on public.preview_issued to authenticated;
commit;
