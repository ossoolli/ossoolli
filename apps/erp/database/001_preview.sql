-- Review only. Requires auth.uid(), authenticated and anon. No grants for mutations.
begin;
create schema ossoolli_preview;
revoke all on schema ossoolli_preview from public, anon;
grant usage on schema ossoolli_preview to authenticated;
create table ossoolli_preview.membership (
  user_id uuid not null,
  workspace_id uuid not null,
  kind text not null check(kind in ('manager','owner','tenant','finance','legal')),
  primary key(user_id, workspace_id)
);
create table ossoolli_preview.contracts (
  id uuid primary key,
  workspace_id uuid not null,
  owner_user uuid not null,
  tenant_user uuid not null,
  rent numeric(12,2) not null check(rent >= 0),
  check(owner_user <> tenant_user)
);
alter table ossoolli_preview.membership enable row level security;
alter table ossoolli_preview.membership force row level security;
alter table ossoolli_preview.contracts enable row level security;
alter table ossoolli_preview.contracts force row level security;
revoke all on all tables in schema ossoolli_preview from public, anon, authenticated;
grant select on ossoolli_preview.membership, ossoolli_preview.contracts to authenticated;
create policy self_only on ossoolli_preview.membership for select to authenticated
 using (user_id=(select auth.uid()));
create policy contract_scope on ossoolli_preview.contracts for select to authenticated
 using (exists (
   select 1 from ossoolli_preview.membership m
   where m.workspace_id=contracts.workspace_id and m.user_id=(select auth.uid())
     and (m.kind in ('manager','finance','legal')
          or (m.kind='owner' and contracts.owner_user=m.user_id)
          or (m.kind='tenant' and contracts.tenant_user=m.user_id))
 ));
commit;
