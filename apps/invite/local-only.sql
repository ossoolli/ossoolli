-- Disposable pilot cluster only. Do not apply to shared staging or production.
begin;
create policy require_pilot_aal on public.preview_accounts as restrictive
for select to authenticated using ((select auth.jwt()->>'aal') = 'aal2');
create policy require_pilot_member_aal on ossoolli_preview.membership as restrictive
for select to authenticated using ((select auth.jwt()->>'aal') = 'aal2');
create policy require_pilot_lease_aal on ossoolli_preview.contracts as restrictive
for select to authenticated using ((select auth.jwt()->>'aal') = 'aal2');
commit;
