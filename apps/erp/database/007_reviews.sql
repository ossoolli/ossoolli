begin;
set local search_path=ossoolli_preview,pg_catalog;
-- Internal mock only. No dispatch, scheduled escalation or insurer access.
create table case_steps (
 contract_id uuid, version integer, step smallint check(step between 1 and 7),
 primary key(contract_id,version,step),
 foreign key(contract_id,version) references contract_versions,
 state text generated always as ((array['late','follow_up','notice_review','proposal','lawsuit_approval','case_mock','recovery_review'])[step]) stored,
 recorded_at timestamptz not null default now(),
 approval uuid unique, purpose text not null default 'lawsuit' check(purpose='lawsuit'),
 check((step=5)=(approval is not null)),
 foreign key(approval,contract_id,version,purpose) references approvals(id,contract_id,version,purpose)
);
create table deduction_reviews (
 contract_id uuid, version integer, due_on date, primary key(contract_id,version,due_on),
 foreign key(contract_id,version) references bank_mandates,
 status text not null check(status in ('pending','partial','refused'))
);
alter table case_steps enable row level security;
alter table case_steps force row level security;
alter table deduction_reviews enable row level security;
alter table deduction_reviews force row level security;
revoke all on deduction_reviews,case_steps from public,authenticated,anon;
create trigger no_retry before update or delete or truncate on deduction_reviews for each statement execute function immutable_record();
create trigger preserve_steps before update or delete or truncate on case_steps for each statement execute function immutable_record();
create function validate_step() returns trigger language plpgsql set search_path=ossoolli_preview,pg_catalog as $$
begin
 perform 1 from contracts where id=new.contract_id for update;
 if new.step>1 and not exists(select from case_steps s where s.contract_id=new.contract_id and s.version=new.version and s.step=new.step-1)
 then raise exception 'invalid transition'; end if;
 if new.step=1 and not exists(select from owner_statement s where s.contract_id=new.contract_id and s.version=new.version
 and s.outstanding>0 and s.due_on<(now() at time zone 'Asia/Amman')::date)
 then raise exception 'no overdue rent'; end if;
 return new;
end $$;
create trigger next_step before insert on case_steps for each row execute function validate_step();
create view public.preview_statements with (security_invoker=true) as
 select s.contract_id,s.version,s.due_on,s.due::text as due_fils,s.paid::text as paid_fils,
 s.fee::text as fee_fils,s.expected_net::text as expected_net_fils,s.state
 from owner_statement s join public.preview_leases l on l.id=s.contract_id;
revoke all on public.preview_statements from public,anon,authenticated;
grant select on public.preview_statements to authenticated;
commit;
