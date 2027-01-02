-- Review only. Existing aa_line_reuse locks the contract, allocation_guard
-- handles replay, and ledger_guard checks the target before this trigger.
begin;
create function ossoolli_preview.guard_allocated_reversal() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if exists(select from ossoolli_preview.ledger original
    where original.id=new.reverses and original.kind in ('charge','replacement'))
 and exists(select from ossoolli_preview.ledger p
    where (p.contract_id,p.version,p.due_on)=(new.contract_id,new.version,new.due_on)
    and p.kind='payment'
    and not exists(select from ossoolli_preview.ledger r where r.reverses=p.id))
 then raise exception 'REVERSE_ALLOCATIONS_FIRST'; end if;
 return new;
end $$;
revoke all on function ossoolli_preview.guard_allocated_reversal() from public,anon,authenticated;
create trigger z_guard_allocated before insert on ossoolli_preview.ledger
 for each row when (new.kind='reversal') execute function ossoolli_preview.guard_allocated_reversal();
commit;
