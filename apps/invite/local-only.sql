create table ossoolli_preview.pilot_invites(
 actor uuid primary key references auth.users(id) on delete cascade,
 factor uuid unique not null, role_name text not null check(role_name in ('owner','tenant','admin','legal','finance','desk')),
 workspace uuid, scope text, expires_at timestamptz not null,
 check((workspace is null)=(role_name='desk')),
 check(case when role_name in ('owner','tenant') then scope is not null and scope in ('A','B') else scope is null end)
);
alter table ossoolli_preview.pilot_invites enable row level security;
revoke all on ossoolli_preview.pilot_invites from public, anon, authenticated, service_role;
create or replace function ossoolli_preview.live_session() returns boolean
language sql stable security definer set search_path='' as $$
select exists (
 select from auth.sessions s join ossoolli_preview.pilot_invites i on i.actor=s.user_id and i.factor=s.factor_id
 join auth.mfa_factors f on f.user_id=s.user_id and f.id=i.factor
 where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
 and auth.jwt()->>'aal'='aal2' and s.aal::text='aal2' and s.oauth_client_id is null
 and f.factor_type::text='totp' and f.status::text='verified'
 and (s.not_after is null or s.not_after>now()) and i.expires_at>now()
 and s.created_at>now()-interval '10 minutes'
 and case when i.role_name='desk' then
   exists(select from ossoolli_public.desk_members d where d.actor=i.actor and d.active)
   and not exists(select from public.preview_accounts a where a.user_id=i.actor)
   and not exists(select from ossoolli_preview.membership m where m.user_id=i.actor)
 else exists(select from public.preview_accounts a join ossoolli_preview.membership m using(user_id)
   where a.user_id=i.actor and a.kind=i.role_name and a.scope is not distinct from i.scope
   and m.workspace_id=i.workspace and m.kind=case when i.role_name='admin' then 'manager' else i.role_name end)
   and not exists(select from ossoolli_preview.membership m where m.user_id=i.actor and m.workspace_id<>i.workspace)
 end
)
$$;
do $guard$
declare t regclass;
begin
 for t in select oid::regclass from pg_class where relnamespace='ossoolli_preview'::regnamespace and relkind='r' and relrowsecurity and relname<>'pilot_invites'
 loop
 execute format('create policy pilot_strong_session on %s as restrictive for all to authenticated using ((select ossoolli_preview.live_session())) with check ((select ossoolli_preview.live_session()))',t);
 end loop;
end $guard$;
create policy pilot_strong_session on public.preview_accounts as restrictive for all to authenticated using ((select ossoolli_preview.live_session())) with check ((select ossoolli_preview.live_session()));
