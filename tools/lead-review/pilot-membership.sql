-- Local overlay on 001-017. Lock out orphaned portal accounts including admin/HQ.
begin;
create policy pilot_membership on public.preview_accounts as restrictive for select to authenticated
using (exists (
 select from ossoolli_preview.membership m
 where m.user_id=preview_accounts.user_id
 and m.kind=case preview_accounts.kind when 'admin' then 'manager' else preview_accounts.kind end
));
commit;
