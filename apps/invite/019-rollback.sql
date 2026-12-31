-- Empty pilot only. Do not restore weaker rules while invitations or sessions exist.
do $$ declare t regclass; begin
 if exists(select from auth.users) or exists(select from ossoolli_public.requests) or exists(select from ossoolli_public.desk_events) then raise exception 'nonempty pilot'; end if;
 for t in select polrelid::regclass from pg_policy where polname='pilot_strong_session' and polrelid in (select oid from pg_class where relnamespace in ('ossoolli_preview'::regnamespace,'public'::regnamespace))
 loop execute format('drop policy pilot_strong_session on %s',t); end loop;
end $$;
CREATE OR REPLACE FUNCTION ossoolli_preview.live_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select from auth.sessions s where s.user_id=auth.uid()
 and s.id::text=auth.jwt()->>'session_id'
 and (s.not_after is null or s.not_after>now()))
$function$
;
drop table ossoolli_preview.pilot_invites;
drop function public.desk_requests(uuid);
drop table ossoolli_public.desk_assignments,ossoolli_public.desk_events,ossoolli_public.desk_members,ossoolli_public.requests;
drop schema ossoolli_public;