-- Read-only sandbox. Enforce actor and workspace explicitly on each relation.
begin;
create table ossoolli_preview.invoices (
 id uuid primary key, contract_id uuid not null references ossoolli_preview.contracts,
 amount numeric(12,2) not null check(amount >= 0)
);
create table ossoolli_preview.cases (
 id uuid primary key, contract_id uuid not null references ossoolli_preview.contracts,
 stage text not null
);
create table ossoolli_preview.claims (
 id uuid primary key, case_id uuid not null references ossoolli_preview.cases,
 stage text not null
);
alter table ossoolli_preview.invoices enable row level security;
alter table ossoolli_preview.invoices force row level security;
alter table ossoolli_preview.cases enable row level security;
alter table ossoolli_preview.cases force row level security;
alter table ossoolli_preview.claims enable row level security;
alter table ossoolli_preview.claims force row level security;
revoke all on ossoolli_preview.invoices,ossoolli_preview.cases,ossoolli_preview.claims from public,authenticated,anon;
grant select on ossoolli_preview.invoices,ossoolli_preview.cases,ossoolli_preview.claims to authenticated;
create policy invoice_scope on ossoolli_preview.invoices for select to authenticated using (
 exists(select 1 from ossoolli_preview.contracts c join ossoolli_preview.membership m on m.workspace_id=c.workspace_id
 where c.id=invoices.contract_id and m.user_id=(select auth.uid()) and
 (m.kind in ('finance','manager') or (m.kind='owner' and c.owner_user=m.user_id)
 or (m.kind='tenant' and c.tenant_user=m.user_id)))
);
create policy legal_scope on ossoolli_preview.cases for select to authenticated using (
 exists(select 1 from ossoolli_preview.contracts c join ossoolli_preview.membership m on m.workspace_id=c.workspace_id
 where c.id=cases.contract_id and m.user_id=(select auth.uid()) and m.kind in ('legal','manager'))
);
create policy claim_scope on ossoolli_preview.claims for select to authenticated using (
 exists(select 1 from ossoolli_preview.cases k
 join ossoolli_preview.contracts c on c.id=k.contract_id
 join ossoolli_preview.membership m on m.workspace_id=c.workspace_id
 where k.id=claims.case_id and m.user_id=(select auth.uid()) and m.kind in ('legal','manager'))
);
commit;
