begin;
set local search_path=ossoolli_preview,pg_catalog;
create or replace function check_period() returns trigger language plpgsql
 set search_path=ossoolli_preview,pg_catalog as $$
declare month_start date; active_version integer;
begin
 perform 1 from contracts where id=new.contract_id for update;
 if tg_table_name='contract_versions' then
   if new.effective_on is null or exists(select from ledger where contract_id=new.contract_id and due_on>=new.effective_on) or exists(select from period_closures where contract_id=new.contract_id
    and period>=date_trunc('month',new.effective_on::timestamp)::date) then raise exception 'INVALID_VERSION_START';end if;
   return new;
 elsif tg_table_name='period_closures' then
   month_start:=new.period;
   if exists(select from owner_statement s where s.contract_id=new.contract_id
    and s.due_on>=month_start and s.due_on<month_start+interval '1 month' and (s.version<>new.version or s.fee is null or s.due<=0))
   then raise exception 'PERIOD_NOT_READY';end if;
 else
   month_start:=date_trunc('month',new.due_on::timestamp)::date;
   if exists(select from period_closures where contract_id=new.contract_id and period=month_start)
   then raise exception 'PERIOD_CLOSED';end if;
 end if;
 -- First partial month uses the first effective day. Subsequent months use day one.
 select version into active_version from contract_versions v where v.contract_id=new.contract_id
 and v.effective_on<month_start+interval '1 month'
 order by (v.effective_on<=month_start) desc,
 case when v.effective_on<=month_start then v.effective_on end desc, v.effective_on asc limit 1;
 if active_version is distinct from new.version then raise exception 'VERSION_MISMATCH';end if;
 if tg_table_name='ledger' then
   if new.due_on<(select effective_on from contract_versions where contract_id=new.contract_id and version=new.version)
   then raise exception 'BEFORE_START';end if;
 end if;
 return new;
end $$;

create or replace function issue_statement() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
declare line owner_statement;
begin
 select * into line from owner_statement where contract_id=new.contract_id and version=new.version
 and due_on>=new.period and due_on<new.period+interval '1 month' and due>0;
 insert into issued_statements(contract_id,version,period,due,received,fee,receipt_change,fee_change)
 select new.contract_id,new.version,new.period,coalesce(line.due,0),coalesce(line.paid,0),coalesce(line.fee,0),
 coalesce(sum(receipt_delta),0),coalesce(sum(fee_delta),0)
 from adjustments where contract_id=new.contract_id and settlement_period=new.period;
 return new;
end $$;

-- Immutable decisions tied to the exact draft, caller and contract version.
create function approve_actor() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
begin
 if not exists(select from contracts c where c.id=new.contract_id and
  new.actor=case when new.purpose='credit' then c.tenant_user else c.owner_user end)
  or new.approved_at>clock_timestamp() then raise exception 'INVALID_APPROVER';end if;
 return new;
end $$;
create trigger approval_owner before insert on approvals for each row execute function approve_actor();
create table decision_log(
 id uuid primary key references approvals,
 actor uuid not null,contract_id uuid not null,version integer not null,
 purpose text not null check(purpose in ('credit','mandate')), notice text not null check(notice='sandbox-1'),
 agreed_at timestamptz not null, unique(contract_id,version,purpose),
 foreign key(id,contract_id,version,purpose) references approvals(id,contract_id,version,purpose)
);
alter table decision_log enable row level security;
alter table decision_log force row level security;
revoke all on decision_log from public,anon,authenticated;
create trigger freeze_decision before update or delete or truncate on decision_log for each statement execute function immutable_record();
create function public.preview_decision(p_contract uuid,p_version integer,p_purpose text,p_notice text,p_agree boolean)
 returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); ref uuid; stamp timestamptz:=clock_timestamp();
begin
 if not ossoolli_preview.live_session() or p_agree is not true or p_notice is distinct from 'sandbox-1'
 or not exists(select from ossoolli_preview.contracts c
 join ossoolli_preview.membership m on m.workspace_id=c.workspace_id
 join public.preview_accounts a on a.user_id=m.user_id and a.kind=m.kind
 join ossoolli_preview.contract_versions v on v.contract_id=c.id
 join ossoolli_preview.referrals f on f.property_id=c.property_id and f.requested_by=c.owner_user
 where c.id=p_contract and v.version=p_version and m.user_id=who and f.stage='pending_consent'
 and ((p_purpose='credit' and m.kind='tenant' and who=c.tenant_user)
 or (p_purpose='mandate' and m.kind='owner' and who=c.owner_user)))
 then raise insufficient_privilege; end if;
 perform 1 from ossoolli_preview.contracts where id=p_contract for update;
 select id into ref from ossoolli_preview.decision_log where contract_id=p_contract and version=p_version and purpose=p_purpose and actor=who;
 if found then return ref;end if;
 ref:=gen_random_uuid();
 insert into ossoolli_preview.approvals values(ref,p_contract,p_version,p_purpose,stamp,who);
 insert into ossoolli_preview.decision_log values(ref,who,p_contract,p_version,p_purpose,p_notice,stamp);
 return ref;
end $$;
revoke all on function public.preview_decision(uuid,integer,text,text,boolean) from public,anon;
grant execute on function public.preview_decision(uuid,integer,text,text,boolean) to authenticated;
commit;
