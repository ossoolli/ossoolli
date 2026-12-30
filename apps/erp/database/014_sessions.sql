begin;
-- Validate the session behind the verified JWT, including after local sign-out.
create function ossoolli_preview.live_session() returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select from auth.sessions s where s.user_id=auth.uid()
 and s.id::text=auth.jwt()->>'session_id'
 and (s.not_after is null or s.not_after>now()))
$$;
revoke all on function ossoolli_preview.live_session() from public,anon;
grant execute on function ossoolli_preview.live_session() to authenticated;
create policy active_account on public.preview_accounts as restrictive for select to authenticated
 using ((select ossoolli_preview.live_session()));
create policy active_member on ossoolli_preview.membership as restrictive for select to authenticated
 using ((select ossoolli_preview.live_session()));
create policy active_intake on ossoolli_preview.requests as restrictive for select to authenticated
 using ((select ossoolli_preview.live_session()));
create policy active_staff on ossoolli_preview.request_staff as restrictive for select to authenticated
 using ((select ossoolli_preview.live_session()));
-- Move definer bodies outside the API. Only expose wrappers with a live-session check.
alter function public.tenant_receipts(uuid) set schema ossoolli_preview;
alter function public.preview_request(uuid,text,text,text,boolean,text) set schema ossoolli_preview;
revoke all on function ossoolli_preview.tenant_receipts(uuid),ossoolli_preview.preview_request(uuid,text,text,text,boolean,text) from public,anon,authenticated;
create function public.tenant_receipts(p_contract uuid)
 returns table(receipt_id text,due_on date,amount_fils text,value_date date)
 language plpgsql stable security definer set search_path='' as $$
begin
 if not ossoolli_preview.live_session() then raise insufficient_privilege;end if;
 return query select * from ossoolli_preview.tenant_receipts(p_contract);
end $$;
create function public.preview_request(p_key uuid,p_name text,p_phone text,p_need text,p_consent boolean,p_notice text)
 returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not ossoolli_preview.live_session() then raise insufficient_privilege;end if;
 return ossoolli_preview.preview_request(p_key,p_name,p_phone,p_need,p_consent,p_notice);
end $$;
revoke all on function public.tenant_receipts(uuid),public.preview_request(uuid,text,text,text,boolean,text) from public,anon;
grant execute on function public.tenant_receipts(uuid),public.preview_request(uuid,text,text,text,boolean,text) to authenticated;
commit;
