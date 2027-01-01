-- Lets a team's captain (or an organizer on that team) rename it.
create function public.walk_team_rename(p_session text, p_name text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); n text:=walk.clean(p_name); begin
  if a.team_id is null then raise exception 'Join a team first.'; end if;
  if walk.captain_of(a.team_id) is distinct from a.id and not exists(select 1 from walk.organizers where email=a.email) then raise exception 'Only the team captain can rename the team.'; end if;
  if char_length(n) not between 2 and 40 then raise exception 'Team names need 2 to 40 characters.'; end if;
  begin update walk.teams set name=n where id=a.team_id; exception when unique_violation then raise exception 'That team name is taken.'; end; end $$;
revoke all on function public.walk_team_rename(text,text) from public, anon, authenticated;
grant execute on function public.walk_team_rename(text,text) to anon, authenticated, service_role;
