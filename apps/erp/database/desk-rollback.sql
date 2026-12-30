-- Execute only within a disposable transaction after the review migrations.
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s uuid:=gen_random_uuid();
 t uuid:=gen_random_uuid(); x uuid; y uuid; k text;
begin
 insert into auth.users(id) values(a),(b);
 insert into auth.sessions(id,user_id,created_at,updated_at) values(s,a,now(),now()),(t,b,now(),now());
 insert into ossoolli_public.desk_members values(a,true),(b,true);
 x:=public.submit_public_lead(gen_random_uuid()::text,'اختبار أول','+962700000000',null,true,'public-v1');
 y:=public.submit_public_lead(gen_random_uuid()::text,'اختبار ثان','+962700000000',null,true,'public-v1');
 insert into ossoolli_public.desk_assignments values(x,a,now()+interval '1 hour',null),(y,b,now()+interval '1 hour',null);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',s)::text,true);
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 if public.desk_requests()->0->>'reference' is distinct from x::text or jsonb_array_length(public.desk_requests())<>1
    or public.desk_requests()::text like '%phone%' then raise exception 'list'; end if;
 begin perform public.desk_requests(y); raise exception 'cross A'; exception when insufficient_privilege then null; end;
 if public.desk_requests(x)->>'name' is distinct from 'اختبار أول' then raise exception 'reveal';end if;
 reset role;
 if (select count(*) from ossoolli_public.desk_events where actor=a and reference=x)<>1 then raise exception 'audit';end if;
 update ossoolli_public.desk_assignments set revoked_at=now() where reference=x;
 set local role authenticated;
 begin perform public.desk_requests(x);raise exception 'revocation';exception when insufficient_privilege then null;end;
 reset role;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'session_id',t)::text,true);
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 if public.desk_requests()->0->>'reference' is distinct from y::text then raise exception 'B';end if;
 begin perform public.desk_requests(x);raise exception 'cross B';exception when insufficient_privilege then null;end;
 reset role;
 foreach k in array array['finance','legal','owner','tenant','admin'] loop
   insert into public.preview_accounts(user_id,kind,scope) values(b,k,case when k in ('owner','tenant') then 'A' end)
   on conflict(user_id) do update set kind=excluded.kind,scope=excluded.scope;
   set local role authenticated;
   begin perform public.desk_requests(y);raise exception 'ERP access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
 update ossoolli_public.desk_members set active=false where actor=a;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',s)::text,true);
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 begin perform public.desk_requests();raise exception 'inactive';exception when insufficient_privilege then null;end;
 reset role;
 update ossoolli_public.desk_members set active=true where actor=a;
 update auth.sessions set not_after=now()-interval '1 minute' where id=s and user_id=a;
 set local role authenticated;
 begin perform public.desk_requests();raise exception 'expired';exception when insufficient_privilege then null;end;
 reset role;
end $$;
set constraints all immediate;
select count(*) as reveals from ossoolli_public.desk_events;
rollback;
