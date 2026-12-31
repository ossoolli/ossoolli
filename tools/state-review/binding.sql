-- Local integration gate. No API grants for changing cases or money.
begin;
create function sm.recorded(p_contract uuid,p_version int,p_kind text,p_ref uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
 select from ossoolli_preview.contracts c
 join ossoolli_preview.contract_versions v on v.contract_id=c.id and v.version=p_version
 join ossoolli_preview.approvals a on (a.contract_id,a.version)=(c.id,v.version)
 join ossoolli_preview.decision_log d on (d.id,d.actor,d.contract_id,d.version,d.purpose,d.agreed_at)
 = (a.id,a.actor,a.contract_id,a.version,a.purpose,a.approved_at)
 join ossoolli_preview.membership m on m.user_id=a.actor and m.workspace_id=c.workspace_id
 join public.preview_accounts u on u.user_id=m.user_id and u.kind=m.kind
 join ossoolli_preview.referrals f on f.property_id=c.property_id and f.requested_by=c.owner_user
 where c.id=p_contract and a.id=p_ref and a.purpose=p_kind and d.notice='sandbox-1'
 and f.stage='pending_consent' and a.approved_at<=now()
 and ((p_kind='credit' and m.kind='tenant' and a.actor=c.tenant_user)
 or (p_kind='mandate' and m.kind='owner' and a.actor=c.owner_user)))
$$;
revoke all on function sm.recorded from public;
create function sm.my_decision(p_contract uuid,p_version int,p_kind text,p_ref uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select ossoolli_preview.live_session() and exists(
 select from ossoolli_preview.approvals where id=p_ref and actor=auth.uid())
 and sm.recorded(p_contract,p_version,p_kind,p_ref)
$$;
revoke all on function sm.my_decision from public;
grant usage on schema sm to authenticated;
grant execute on function sm.my_decision to authenticated;
-- Deny transitions needing evidence not modeled by 001-017. Runs before audit insert;
-- any rejected command rolls back its entire statement, including stage updates.
create function sm.check_source() returns trigger language plpgsql set search_path='' as $$
declare x sm.cycle;
begin
 select * into strict x from sm.cycle where id=new.cycle_id;
 if new.op='credit' and sm.recorded(x.contract_id,x.version,'credit',new.evidence) then return new; end if;
 raise insufficient_privilege using message='No verified source adapter';
end$$;
revoke all on function sm.check_source from public;
create trigger require_source before insert on sm.audit_events for each row execute function sm.check_source();
commit;
