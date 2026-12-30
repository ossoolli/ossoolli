-- Supabase staging only. Provision users and membership separately as an administrator.
begin;
create table public.preview_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 kind text not null check(kind in ('admin','legal','finance','owner','tenant')),
 scope text,
 check(case when kind in ('owner','tenant') then scope is not null and scope in ('A','B') else scope is null end)
);
alter table public.preview_accounts enable row level security;
alter table public.preview_accounts force row level security;
revoke all on public.preview_accounts from public,anon,authenticated;
grant select on public.preview_accounts to authenticated;
create policy own_demo_account on public.preview_accounts for select to authenticated
 using (user_id=(select auth.uid()));
insert into storage.buckets(id,name,public)
 values ('ossoolli-preview','ossoolli-preview',false);
create policy read_preview_drafts on storage.objects for select to authenticated
 using (bucket_id='ossoolli-preview' and name='drafts.json' and exists
 (select 1 from public.preview_accounts where user_id=(select auth.uid()) and kind in ('admin','legal')));
commit;
