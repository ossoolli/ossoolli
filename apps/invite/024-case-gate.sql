-- A deny-only preflight. No grants, no legal execution, no link generation.
begin;
set local search_path=ossoolli_preview,pg_catalog;
create table case_evidence(
 id uuid primary key, case_id uuid not null references cases, contract_id uuid not null,
 owner_id uuid not null, lawyer_id uuid not null, document_id uuid not null references documents,
 purpose text not null check(purpose in ('assignment','lawsuit')), issued_at timestamptz not null,
 valid_to timestamptz not null,revoked_at timestamptz,check(valid_to>issued_at),
 foreign key(contract_id,owner_id) references contracts(id,owner_user),
 check(owner_id<>lawyer_id), unique(document_id)
);
alter table case_evidence enable row level security;
alter table case_evidence force row level security;
revoke all on case_evidence from public,anon,authenticated,service_role;
create function case_preflight(k uuid,l uuid,op text) returns text
language sql stable security invoker set search_path='' as $$
 with evidence as (
 select e.purpose from ossoolli_preview.case_evidence e
 join ossoolli_preview.cases z on z.id=e.case_id and z.contract_id=e.contract_id
 join ossoolli_preview.documents d on d.id=e.document_id and d.contract_id=z.contract_id and d.category='case'
 join ossoolli_preview.contracts c on c.id=z.contract_id and c.owner_user=e.owner_id
 join ossoolli_preview.membership m on m.user_id=l and m.workspace_id=c.workspace_id and m.kind='legal'
 join ossoolli_preview.membership o on o.user_id=c.owner_user and o.workspace_id=c.workspace_id and o.kind='owner'
 where e.case_id=k and e.lawyer_id=l and e.revoked_at is null and e.issued_at<=statement_timestamp()
 and statement_timestamp()<e.valid_to and z.stage<>'recovered'
 )
 select case
 when not exists(select from evidence where purpose='assignment') then 'NO_ACTIVE_ASSIGNMENT'
 when op='lawsuit' and not exists(select from evidence where purpose='lawsuit') then 'SEPARATE_CONSENT_REQUIRED'
 else 'SIGNATURE_REVIEW_REQUIRED' end
$$;
revoke all on function case_preflight(uuid,uuid,text) from public,anon,authenticated,service_role;
create function guard_case_evidence() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
 if old.revoked_at is not null or new.revoked_at is null or (to_jsonb(new)-'revoked_at')<>(to_jsonb(old)-'revoked_at')
 then raise exception 'IMMUTABLE_EVIDENCE';end if;
 return new;
 end if;
 perform 1 from ossoolli_preview.cases k join ossoolli_preview.documents d on d.contract_id=k.contract_id
 where k.id=new.case_id and k.contract_id=new.contract_id and k.stage<>'recovered'
 and d.id=new.document_id and d.category='case' for update of k;
 if not found then raise exception 'CASE_OR_DOCUMENT_INELIGIBLE';end if;
 return new;
end$$;
create trigger evidence_lock before insert or update on case_evidence for each row execute function guard_case_evidence();
create trigger evidence_no_delete before delete or truncate on case_evidence for each statement execute function immutable_record();
create function final_case() returns trigger language plpgsql set search_path='' as $$
begin
 if old.stage='recovered' then raise exception 'CASE_FINAL';end if;
 if new.stage='recovered' then raise exception 'ACCOUNTANT_SIGNOFF_UNAVAILABLE';end if;
 return new;
end$$;
create trigger terminal_case before insert or update on cases for each row execute function final_case();
create trigger case_no_delete before delete or truncate on cases for each statement execute function immutable_record();
revoke all on function final_case(),guard_case_evidence() from public;
commit;
