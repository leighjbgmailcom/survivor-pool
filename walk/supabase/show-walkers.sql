-- A team's page can be shared. Outsiders see a walker's name and steps only if that walker agreed.
alter table walk.accounts add column shown boolean not null default false;

create function public.walk_show_me(p_session text, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin update walk.accounts set shown=coalesce(p_on,false) where id=a.id; end $$;
revoke all on function public.walk_show_me(text,boolean) from public, anon, authenticated;
grant execute on function public.walk_show_me(text,boolean) to anon, authenticated, service_role;

create or replace function public.walk_board() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('start',(select start_date from walk.settings),'today',walk.today(),
   'walkers',(select count(*) from walk.accounts where team_id is not null),
   'teams',coalesce((select jsonb_agg(to_jsonb(x) order by x.steps desc,x.name) from(
     select t.id,t.name,(select count(*) from walk.accounts a where a.team_id=t.id) walkers,
       (select coalesce(sum(c.steps),0) from walk.counted c join walk.accounts a on a.id=c.account_id where a.team_id=t.id) steps,
       (select url from walk.gives where team_id=t.id and ok) give,
       (select coalesce(jsonb_agg(jsonb_build_object('name',a.name,'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=a.id)) order by a.name),'[]') from walk.accounts a where a.team_id=t.id and a.shown) shown from walk.teams t) x),'[]')) $$;

create or replace function public.walk_me(p_session text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); boss boolean:=exists(select 1 from walk.organizers where email=a.email); begin
  return jsonb_build_object('name',a.name,'email',a.email,'organizer',boss,'shown',a.shown,
   'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=a.id),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'steps',steps,'day',day) order by day desc,created_at desc) from walk.entries where account_id=a.id),'[]'),
   'synced',coalesce((select jsonb_agg(jsonb_build_object('steps',steps,'day',day) order by day desc) from walk.synced where account_id=a.id and steps>0),'[]'),
   'google',(select jsonb_build_object('synced_at',synced_at,'problem',problem) from walk.google where account_id=a.id),
   'give',(select jsonb_build_object('url',url,'ok',ok) from walk.gives where account_id=a.id),
   'captain',a.team_id is not null and (boss or walk.captain_of(a.team_id)=a.id),
   'check',case when boss then coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'url',g.url,'who','Team '||t.name) order by g.created_at) from walk.gives g left join walk.teams t on t.id=g.team_id where not g.ok and g.team_id is not null),'[]') end,
   'team',(select jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'give',(select jsonb_build_object('url',url,'ok',ok) from walk.gives where team_id=t.id),'members',(select jsonb_agg(jsonb_build_object('name',m.name,'me',m.id=a.id,'shown',m.shown,'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=m.id))) from walk.accounts m where m.team_id=t.id)) from walk.teams t where t.id=a.team_id)); end $$;
