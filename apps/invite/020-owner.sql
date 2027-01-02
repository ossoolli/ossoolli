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
