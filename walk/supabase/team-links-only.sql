-- Donation links are for teams only. Personal links are no longer shown or accepted.
create or replace function public.walk_board() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('start',(select start_date from walk.settings),'today',walk.today(),
   'walkers',(select count(*) from walk.accounts where team_id is not null),
   'teams',coalesce((select jsonb_agg(to_jsonb(x) order by x.steps desc,x.name) from(
     select t.id,t.name,(select count(*) from walk.accounts a where a.team_id=t.id) walkers,
       (select coalesce(sum(c.steps),0) from walk.counted c join walk.accounts a on a.id=c.account_id where a.team_id=t.id) steps,
       (select url from walk.gives where team_id=t.id and ok) give from walk.teams t) x),'[]')) $$;

create or replace function public.walk_give_set(p_session text, p_team boolean, p_url text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); u text:=btrim(coalesce(p_url,'')); boss boolean:=exists(select 1 from walk.organizers where email=a.email); good boolean; begin
  if not p_team and u<>'' then raise exception 'Donation links are for teams only.'; end if;
  if p_team and a.team_id is null then raise exception 'Join a team first.'; end if;
  if p_team and not boss and walk.captain_of(a.team_id) is distinct from a.id then raise exception 'Only the team captain can change the team''s link.'; end if;
  if u='' then delete from walk.gives where case when p_team then team_id=a.team_id else account_id=a.id end; return jsonb_build_object('ok',null); end if;
  if length(u)>500 or u !~* '^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}([/?#][^\s<>"''\\]*)?$' then raise exception 'Use the full address of the donation page, starting with https://.'; end if;
  good:=boss or walk.trusted(u);
  if p_team then insert into walk.gives(team_id,url,ok) values(a.team_id,u,good) on conflict(team_id) do update set ok=excluded.ok or (walk.gives.ok and walk.gives.url=excluded.url),url=excluded.url returning ok into good;
  else insert into walk.gives(account_id,url,ok) values(a.id,u,good) on conflict(account_id) do update set ok=excluded.ok or (walk.gives.ok and walk.gives.url=excluded.url),url=excluded.url returning ok into good; end if;
  return jsonb_build_object('ok',good); end $$;

create or replace function public.walk_me(p_session text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); boss boolean:=exists(select 1 from walk.organizers where email=a.email); begin
  return jsonb_build_object('name',a.name,'email',a.email,'organizer',boss,
   'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=a.id),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'steps',steps,'day',day) order by day desc,created_at desc) from walk.entries where account_id=a.id),'[]'),
   'synced',coalesce((select jsonb_agg(jsonb_build_object('steps',steps,'day',day) order by day desc) from walk.synced where account_id=a.id and steps>0),'[]'),
   'google',(select jsonb_build_object('synced_at',synced_at,'problem',problem) from walk.google where account_id=a.id),
   'give',(select jsonb_build_object('url',url,'ok',ok) from walk.gives where account_id=a.id),
   'captain',a.team_id is not null and (boss or walk.captain_of(a.team_id)=a.id),
   'check',case when boss then coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'url',g.url,'who','Team '||t.name) order by g.created_at) from walk.gives g left join walk.teams t on t.id=g.team_id where not g.ok and g.team_id is not null),'[]') end,
   'team',(select jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'give',(select jsonb_build_object('url',url,'ok',ok) from walk.gives where team_id=t.id),'members',(select jsonb_agg(jsonb_build_object('name',m.name,'me',m.id=a.id,'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=m.id))) from walk.accounts m where m.team_id=t.id)) from walk.teams t where t.id=a.team_id)); end $$;
