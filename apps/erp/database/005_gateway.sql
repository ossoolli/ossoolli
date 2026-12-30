begin;
-- No PII or credit decision. Only a synthetic owner can request a review.
create table ossoolli_preview.referrals(
 property_id uuid primary key references ossoolli_preview.properties,
 requested_by uuid not null default auth.uid(),
 requested_at timestamptz not null default now(),
 stage text not null default 'pending_consent' check(stage in ('pending_consent','review','closed'))
);
alter table ossoolli_preview.referrals enable row level security;
alter table ossoolli_preview.referrals force row level security;
revoke all on ossoolli_preview.referrals from public,anon,authenticated;
grant select,insert(property_id) on ossoolli_preview.referrals to authenticated;
create policy referral_read on ossoolli_preview.referrals for select to authenticated using (
 exists(select from ossoolli_preview.properties p where p.id=property_id)
);
create policy referral_create on ossoolli_preview.referrals for insert to authenticated with check (
 requested_by=(select auth.uid()) and exists(
 select from ossoolli_preview.properties p join public.preview_accounts a on a.user_id=p.owner_user
 where p.id=property_id and a.kind='owner' and a.user_id=(select auth.uid()))
);
create view public.preview_leases with (security_invoker=true) as
 select c.id,c.property_id as unit,c.rent,r.stage as referral
 from ossoolli_preview.contracts c
 join ossoolli_preview.membership m on m.workspace_id=c.workspace_id
 join public.preview_accounts a on a.user_id=m.user_id
 left join ossoolli_preview.referrals r on r.property_id=c.property_id
 where m.user_id=(select auth.uid()) and c.property_id is not null
 and m.kind=case a.kind when 'admin' then 'manager' else a.kind end;
create view public.preview_referrals with (security_invoker=true) as
 select property_id from ossoolli_preview.referrals;
revoke all on public.preview_leases,public.preview_referrals from public,anon,authenticated;
grant select on public.preview_leases to authenticated;
grant insert(property_id) on public.preview_referrals to authenticated;
commit;
