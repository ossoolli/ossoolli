-- Disposable cluster only. Intentionally excluded from all hosted migrations.
begin;
do $$begin
 if inet_server_addr()<>'127.0.0.1'::inet or inet_server_port()<>56431
 or inet_server_addr() is null or exists(select from auth.users where email is null or email not like '%@example.invalid')
 then raise exception 'LOCAL_FIXTURES_ONLY';end if;
end$$;
set local search_path=ossoolli_preview,pg_catalog;
create role case_lab nologin noinherit nobypassrls;
grant case_lab to current_user;
grant usage on schema ossoolli_preview,public to case_lab;
grant execute on function pilot_actor(),live_session(),selected_workspace() to case_lab;
grant select(actor,role_name,workspace) on pilot_invites to case_lab;
create policy lab_caller on pilot_invites for select to case_lab using(actor=pilot_actor());
grant select(id,owner_user,workspace_id) on contracts to case_lab;
create policy lab_contract on contracts for select to case_lab using(workspace_id=selected_workspace());
grant select(user_id,kind,workspace_id) on membership to case_lab;
create policy lab_roster on membership for select to case_lab using(workspace_id=selected_workspace());
-- Fixture issuer alone registers exact document digests and typed bank/accountant evidence.
create table lab_inputs(
 ref uuid primary key, contract_id uuid references contracts not null, case_id uuid references cases,
 purpose text not null check(purpose in ('overdue','assignment','lawsuit','expired','served','recovery','closing')),
 document_id uuid not null unique references documents, issuer uuid, lawyer uuid, amount bigint, held bigint,
 observed timestamptz not null default clock_timestamp(),valid_to timestamptz not null,
 digest bytea not null check(digest=sha256(convert_to('MOCK:'||document_id::text,'UTF8'))),
 check((purpose='overdue')=(case_id is null)),
 check(purpose not in ('assignment','lawsuit') or (issuer is not null and lawyer is not null and document_id is not null)),
 check(purpose not in ('overdue','recovery','closing') or (amount is not null and amount>0))
);
create table lab_history(seq bigint generated always as identity primary key,subject uuid references cases not null,
 actor uuid not null default pilot_actor(),op text not null,proof uuid references lab_inputs,stamp timestamptz not null default clock_timestamp(),
 unique(proof,op));
create table lab_assignments(consent uuid primary key references case_evidence, ended_at timestamptz);
alter table cases add column lab_origin uuid unique references lab_inputs;
alter table cases add column lab_version int not null default 0;
create unique index lab_one_live on cases(contract_id) where lab_origin is not null and stage not in ('current','recovered');
do $$declare t text;begin
 foreach t in array array['lab_inputs','lab_history','lab_assignments'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from public,anon,authenticated,service_role',t);
 execute format('create policy lab_only on %I to case_lab using(true) with check(true)',t);
 end loop;
end$$;
grant select on lab_inputs,lab_history,lab_assignments,cases,case_evidence,documents to case_lab;
grant insert on lab_history,lab_assignments,cases,case_evidence to case_lab;
grant update(ended_at) on lab_assignments to case_lab;
grant update(revoked_at) on case_evidence to case_lab;
grant update(stage,lab_version) on cases to case_lab;
create policy lab_fixture on cases to case_lab using(lab_origin is not null) with check(lab_origin is not null);
create policy lab_proof on case_evidence to case_lab using(true) with check(true);
create policy lab_doc on documents for select to case_lab using(category='case');
-- Existing 024 validation needs row locking on the case. No document mutation privilege.
create trigger immutable_case_log before update or delete or truncate on lab_history for each statement execute function immutable_record();
create trigger immutable_lab_input before update or delete or truncate on lab_inputs for each statement execute function immutable_record();
create function lab_role() returns text language sql stable security invoker set search_path='' as $$
 select role_name from ossoolli_preview.pilot_invites where actor=ossoolli_preview.pilot_actor()
 and workspace=ossoolli_preview.selected_workspace() and ossoolli_preview.live_session()
$$;
create function lab_link(k uuid,l uuid) returns boolean language sql stable security invoker set search_path=ossoolli_preview,pg_catalog as $$
 select exists(select from case_evidence e join lab_assignments a on a.consent=e.id
 join cases z on z.id=e.case_id join contracts c on c.id=z.contract_id and c.owner_user=e.owner_id
 join membership m on m.workspace_id=c.workspace_id and m.user_id=l and m.kind='legal'
 where z.id=k and e.lawyer_id=l and e.purpose='assignment' and e.contract_id=c.id and e.revoked_at is null
 and e.issued_at<=statement_timestamp() and e.valid_to>clock_timestamp() and a.ended_at is null
 and z.stage not in ('current','recovered'))
$$;
create function public.lab_queue() returns table(ticket uuid,phase text,revision int,assigned boolean)
 language sql stable security definer set search_path=ossoolli_preview,pg_catalog as $$
 select z.id,z.stage,z.lab_version,exists(select from case_evidence e where e.case_id=z.id and lab_link(z.id,e.lawyer_id))
 from cases z join contracts c on c.id=z.contract_id
 where lab_role()='admin' or (lab_role()='legal' and lab_link(z.id,pilot_actor()))
 order by z.id limit 25
$$;
create function lab_edge(src text,dst text) returns boolean language sql immutable set search_path='' as $$
 select (src,dst) in (('late','follow_up'),('follow_up','settlement_proposed'),('settlement_proposed','formal_notice'),
 ('formal_notice','lawsuit_approved'),('lawsuit_approved','lawsuit_filed'),('lawsuit_filed','recovered'))
$$;
-- Only the test role and matching full recovery + later accountant acceptance can close.
create or replace function final_case() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
begin
 if old.stage='recovered' then raise exception 'CASE_FINAL';end if;
 if new.stage='recovered' and not (current_user='case_lab' and tg_op='UPDATE' and old.stage='lawsuit_filed' and
 exists(select from lab_inputs origin join lab_history h on h.subject=old.id and h.op='recovery'
 join lab_inputs pay on pay.ref=h.proof join lab_history x on x.subject=old.id and x.op='closing'
 join lab_inputs report on report.ref=x.proof
 where origin.ref=old.lab_origin and origin.amount=pay.amount and pay.amount=report.amount
 and pay.valid_to>clock_timestamp() and report.observed>pay.observed and report.valid_to>clock_timestamp()))
 then raise exception 'ACCOUNTANT_SIGNOFF_UNAVAILABLE';end if;
 return new;
end$$;
create function public.lab_step(k uuid,op text,expected int,proof uuid default null) returns integer
 language plpgsql security definer set search_path=ossoolli_preview,pg_catalog as $$
declare z cases; p lab_inputs; e case_evidence; actor_id uuid:=pilot_actor(); r text:=lab_role(); c contracts; n int;
begin
 if r is null or r not in ('admin','owner','legal') then raise insufficient_privilege using message='CASE_DENIED';end if;
 select * into p from lab_inputs where ref=proof;
 if op='late' then
  if r<>'admin' or expected is distinct from 0 or p.purpose is distinct from 'overdue' or p.observed>=clock_timestamp()
  or p.held is null or p.held<0 or p.held>=p.amount or p.valid_to<=clock_timestamp()
  or not exists(select from contracts where id=p.contract_id) then raise exception 'LATE_BLOCKED';end if;
  if exists(select from cases prev join lab_history h on h.subject=prev.id and h.op in ('current','recovered')
    where prev.contract_id=p.contract_id and h.stamp>=p.observed) then raise exception 'STALE_DEFAULT';end if;
  insert into cases(id,contract_id,stage,lab_origin) values(k,p.contract_id,'late',proof);
  insert into lab_history(subject,op,proof) values(k,op,proof);
  return 0;
 end if;
 select * into z from cases where id=k for update;
 select id,owner_user,workspace_id into c.id,c.owner_user,c.workspace_id from contracts where id=z.contract_id;
 if c.id is null or (r='owner' and c.owner_user<>actor_id) or (r='legal' and not lab_link(k,actor_id)) then
 raise insufficient_privilege using message='CASE_DENIED';end if;
 if z.stage in ('current','recovered') then raise exception 'CASE_FINAL';end if;
 if expected is distinct from z.lab_version then raise exception 'STALE_CASE';end if;
 if proof is not null and (p.case_id is distinct from k or p.contract_id<>c.id or p.observed>clock_timestamp()
    or (op<>'revoke' and p.valid_to<=clock_timestamp())) then raise exception 'PROOF_SCOPE';end if;
 if proof is not null and lab_edge(z.stage,op) then raise exception 'UNEXPECTED_PROOF';end if;
 if op in ('assignment','lawsuit') then
  if r<>'owner' or p.purpose is distinct from op or p.issuer<>actor_id or
   not exists(select from membership m where m.workspace_id=c.workspace_id and m.user_id=p.lawyer and m.kind='legal')
   or not exists(select from documents d where d.id=p.document_id and d.contract_id=c.id and d.category='case')
   or (op='lawsuit' and (not lab_link(k,p.lawyer) or z.stage<>'formal_notice'))
   then raise exception 'CONSENT_DENIED';end if;
  insert into case_evidence values(proof,k,c.id,actor_id,p.lawyer,p.document_id,op,clock_timestamp(),p.valid_to,null);
 elsif op in ('assign','revoke') then
  select * into e from case_evidence where id=proof and case_id=k for update;
  if e.id is null or e.revoked_at is not null or e.owner_id<>c.owner_user or e.document_id<>p.document_id or e.lawyer_id<>p.lawyer
  then raise exception 'CONSENT_REQUIRED';end if;
  if op='assign' then
   if r<>'admin' or e.purpose<>'assignment' or e.valid_to<=clock_timestamp() or
     not exists(select from membership m where m.user_id=e.lawyer_id and m.workspace_id=c.workspace_id and m.kind='legal')
     or exists(select from case_evidence x where x.case_id=k and lab_link(k,x.lawyer_id))
     then raise exception 'ASSIGN_DENIED';end if;
   insert into lab_assignments(consent) values(proof);
  else
   if r<>'owner' then raise exception 'OWNER_REQUIRED';end if;
   update case_evidence set revoked_at=clock_timestamp() where id=proof;
   update lab_assignments set ended_at=clock_timestamp() where consent=proof and ended_at is null;
  end if;
 elsif op in ('expired','served','recovery','closing') then
  if r<>'admin' or p.purpose is distinct from op or p.observed<=(select max(h.stamp) from lab_history h where h.subject=k and h.op=z.stage) or not ((op='expired' and z.stage='settlement_proposed')
   or (op='served' and z.stage='formal_notice') or (op in ('recovery','closing') and z.stage='lawsuit_filed'))
   or (op='closing' and not exists(select from membership where user_id=p.issuer and workspace_id=c.workspace_id and kind='finance'))
   then raise exception 'PROOF_DENIED';end if;
 else
  if not lab_edge(z.stage,op) or op is null then raise exception 'INVALID_EDGE';end if;
  if op in ('lawsuit_approved','lawsuit_filed') then
   if r<>'legal' or not exists(select from lab_history where subject=k and lab_history.op='served')
    or not exists(select from case_evidence x join lab_assignments a on a.consent=x.id
     join case_evidence y on y.case_id=x.case_id and y.lawyer_id=x.lawyer_id and y.purpose='lawsuit'
     where x.case_id=k and x.lawyer_id=actor_id and a.ended_at is null and x.revoked_at is null and x.valid_to>clock_timestamp()
      and y.issued_at>=x.issued_at and y.revoked_at is null and y.valid_to>clock_timestamp())
    then raise exception 'LAWSUIT_CONSENT_REQUIRED';end if;
  elsif r<>'admin' then raise exception 'OPS_REQUIRED';end if;
  if op='formal_notice' and not exists(select from lab_history where subject=k and lab_history.op='expired') then raise exception 'EXPIRY_REQUIRED';end if;
  if op='recovered' then
   with ended as (update lab_assignments a set ended_at=clock_timestamp() from case_evidence x
     where x.case_id=k and a.consent=x.id and a.ended_at is null returning a.consent)
    insert into lab_history(subject,op,proof) select k,'assignment_ended',consent from ended;
  end if;
  z.stage:=op;
 end if;
 insert into lab_history(subject,op,proof) values(k,op,proof);
 update cases set stage=z.stage,lab_version=lab_version+1 where id=k returning lab_version into n;
 return n;
end$$;
-- Download is always re-authorized against the exact grant, never a bearer URL.
create function public.lab_file(grant_id uuid) returns text language sql stable security definer
 set search_path=ossoolli_preview,pg_catalog as $$
 select 'MOCK:'||d.id::text from case_evidence e join lab_assignments a on a.consent=e.id
 join lab_inputs i on i.ref=e.id and i.case_id=e.case_id and i.document_id=e.document_id
 join documents d on d.id=i.document_id and d.contract_id=e.contract_id and d.category='case'
 join contracts c on c.id=e.contract_id
 where e.id=grant_id and lab_role()='legal' and e.lawyer_id=pilot_actor()
 and a.ended_at is null and e.revoked_at is null and e.valid_to>clock_timestamp()
 and lab_link(e.case_id,e.lawyer_id)
$$;
grant create on schema public to case_lab;
alter function public.lab_file(uuid) owner to case_lab;
revoke all on function public.lab_file(uuid) from public,anon,authenticated,service_role;
grant execute on function public.lab_file(uuid) to authenticated;
alter function public.lab_queue() owner to case_lab;
alter function public.lab_step(uuid,text,int,uuid) owner to case_lab;
revoke create on schema public from case_lab;
revoke all on function public.lab_queue(),public.lab_step(uuid,text,int,uuid),lab_link(uuid,uuid),lab_role(),lab_edge(text,text) from public,anon,authenticated,service_role;
grant execute on function lab_role(),lab_link(uuid,uuid),lab_edge(text,text) to case_lab;
grant execute on function public.lab_queue(),public.lab_step(uuid,text,int,uuid) to authenticated;
commit;
