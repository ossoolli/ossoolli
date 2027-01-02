begin;
-- A record of an authorized read request, never proof of delivery.
create table ossoolli_preview.owner_reads(
 event_id uuid primary key default gen_random_uuid(),
 actor uuid not null default auth.uid(),
 contract_id uuid,
 requested_at timestamptz not null default clock_timestamp()
);
alter table ossoolli_preview.owner_reads enable row level security;
alter table ossoolli_preview.owner_reads force row level security;
revoke all on ossoolli_preview.owner_reads from public,anon,authenticated,service_role;
grant insert(contract_id) on ossoolli_preview.owner_reads to authenticated;
create policy read_request on ossoolli_preview.owner_reads for insert to authenticated
with check(actor=auth.uid() and ossoolli_preview.live_session()
 and exists(select from public.preview_accounts a where a.user_id=auth.uid() and a.kind='owner')
 and (contract_id is null or exists(select from public.owner_cards c where c.id=contract_id)));
create trigger immutable_reads before update or delete or truncate on ossoolli_preview.owner_reads
 for each statement execute function ossoolli_preview.immutable_record();
create function public.owner_read_request(target uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 insert into ossoolli_preview.owner_reads(contract_id) values(target);
 return true;
end $$;
revoke all on function public.owner_read_request(uuid) from public,anon,service_role;
grant execute on function public.owner_read_request(uuid) to authenticated;
commit;
