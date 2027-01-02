begin;
create view public.owner_cards with (security_invoker=true) as
 select l.id,l.unit,coalesce(sum(s.due_fils::numeric),0)::text due,
 coalesce(sum(s.paid_fils::numeric),0)::text paid
 from (select distinct id,unit from public.preview_leases) l left join (select distinct contract_id,version,due_on,due_fils,paid_fils from public.preview_statements) s on s.contract_id=l.id
 where exists(select from public.preview_accounts a where a.user_id=auth.uid() and a.kind='owner')
 group by l.id,l.unit;
revoke all on public.owner_cards from public,anon;
grant select on public.owner_cards to authenticated;
create view public.owner_summary with (security_invoker=true) as
 select count(distinct unit) units,count(*) leases,coalesce(sum(due::numeric),0)::text due,coalesce(sum(paid::numeric),0)::text paid from public.owner_cards;
revoke all on public.owner_summary from public,anon;
grant select on public.owner_summary to authenticated;

-- Owner pilot only. No manager access to raw records and no legal assignment
-- until a per-case approval and lifecycle check exist. Restrictive AND existing RLS.
do $$
declare t regclass;
begin
 for t in select oid::regclass from pg_class where relnamespace='ossoolli_preview'::regnamespace
   and relkind='r' and relrowsecurity and relname not in ('membership','pilot_invites')
 loop
   execute format('create policy owner_pilot_limit on %s as restrictive for all to authenticated
      using (exists(select from public.preview_accounts where user_id=(select auth.uid())
      and kind in (''owner'',''tenant'',''finance'')))',t);
 end loop;
end $$;
revoke execute on function public.preview_decision(uuid,integer,text,text,boolean),
 public.preview_request(uuid,text,text,text,boolean,text) from public,anon,authenticated;
revoke insert(property_id) on public.preview_referrals,ossoolli_preview.referrals from authenticated;
create policy no_pilot_drafts on storage.objects as restrictive for select to authenticated
 using (bucket_id <> 'ossoolli-preview');
commit;
