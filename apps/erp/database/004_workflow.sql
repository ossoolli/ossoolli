begin;
set local search_path=ossoolli_preview,pg_catalog;
create table properties (
 id uuid primary key, workspace_id uuid not null, owner_user uuid not null,
 unique(id,workspace_id,owner_user)
);
alter table contracts add column property_id uuid,
 add foreign key(property_id,workspace_id,owner_user) references properties(id,workspace_id,owner_user);
create table collections (
 id uuid primary key, invoice_id uuid not null references invoices,
 proposed_amount numeric(12,2) not null check(proposed_amount between 0 and 9999999999.99),
 stage text not null default 'draft' check(stage='draft')
);
create table arrears (
 id uuid primary key, invoice_id uuid not null references invoices, review_date date not null
);
create table documents (
 id uuid primary key, contract_id uuid not null references contracts,
 category text not null check(category in ('contract','case','insurance'))
);
create table audit_events (
 id uuid primary key, workspace_id uuid not null, occurred_at timestamptz not null default now(),
 event_type text not null check(event_type in ('preview','review'))
);
alter table properties enable row level security;
alter table properties force row level security;
alter table collections enable row level security;
alter table collections force row level security;
alter table arrears enable row level security;
alter table arrears force row level security;
alter table documents enable row level security;
alter table documents force row level security;
alter table audit_events enable row level security;
alter table audit_events force row level security;
create policy property_scope on properties for select to authenticated using (
 exists(select from membership m where m.workspace_id=properties.workspace_id
 and m.user_id=(select auth.uid()) and (m.kind='manager' or
 (m.kind='owner' and m.user_id=properties.owner_user)))
);
-- Inherit invoice RLS.
create policy collection_scope on collections for select to authenticated using
 (exists(select from invoices i where i.id=collections.invoice_id));
create policy arrears_scope on arrears for select to authenticated using
 (exists(select from invoices i where i.id=arrears.invoice_id));
create policy document_scope on documents for select to authenticated using (
 exists(select from contracts c join membership m on m.workspace_id=c.workspace_id
 where c.id=documents.contract_id and m.user_id=(select auth.uid())
 and (m.kind in ('manager','legal') or documents.category='contract'))
);
create policy audit_scope on audit_events for select to authenticated using (
 exists(select from membership m where m.workspace_id=audit_events.workspace_id
 and m.user_id=(select auth.uid()) and m.kind='manager')
);
create view parties with (security_invoker=true) as
 select workspace_id,user_id,kind from membership where kind in ('owner','tenant');
create view invoice_report with (security_invoker=true) as
 select c.workspace_id,count(*) as invoice_count,sum(i.amount) as invoiced
 from invoices i join contracts c on c.id=i.contract_id group by c.workspace_id;
revoke all on properties,collections,arrears,documents,audit_events,parties,invoice_report from public,anon,authenticated;
grant select on properties,collections,arrears,documents,audit_events,parties,invoice_report to authenticated;
commit;
