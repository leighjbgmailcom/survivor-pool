-- Donation links for teams and walkers. A team's link belongs to its captain, a walker's to the walker.
-- Links on trusted charity sites show right away. Any other site waits until an organizer approves it.
alter table walk.teams add column captain uuid references walk.accounts on delete set null;
create index on walk.teams(captain);
create table walk.gives(id uuid primary key default gen_random_uuid(), team_id uuid unique references walk.teams on delete cascade, account_id uuid unique references walk.accounts on delete cascade, url text not null, ok boolean not null, created_at timestamptz not null default now(), check(num_nonnulls(team_id,account_id)=1));
alter table walk.gives enable row level security;

-- The captain is whoever started the team, or its longest-standing walker if they've left.
create function walk.captain_of(p uuid) returns uuid language sql stable set search_path='' as $$
  select a.id from walk.accounts a join walk.teams t on t.id=a.team_id where t.id=p order by (a.id=t.captain) desc nulls last,a.created_at,a.id limit 1 $$;
create function walk.trusted(p_url text) returns boolean language sql immutable set search_path='' as $$
  select lower(substring(p_url from '^https://([^/?#]+)')) ~ '(^|\.)(thepmcf\.ca|canadahelps\.org|raceroster\.com)$' $$;

create or replace function public.walk_team_create(p_session text, p_name text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); n text:=walk.clean(p_name); t uuid; begin
  if char_length(n) not between 2 and 40 then raise exception 'Team names need 2 to 40 characters.'; end if;
  if a.team_id is not null then raise exception 'Leave your current team first.'; end if;
  if (select count(*) from walk.hits where key='t:'||a.id and at>now()-interval '1 day')>=3 then raise exception 'You can start up to 3 teams a day.'; end if;
  insert into walk.hits(key) values('t:'||a.id);
  begin insert into walk.teams(name,code,captain) values(n,left(walk.token(),10),a.id) returning id into t; exception when unique_violation then raise exception 'That team name is taken.'; end;
  update walk.accounts set team_id=t where id=a.id; end $$;

create function public.walk_give_set(p_session text, p_team boolean, p_url text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); u text:=btrim(coalesce(p_url,'')); boss boolean:=exists(select 1 from walk.organizers where email=a.email); good boolean; begin
  if p_team and a.team_id is null then raise exception 'Join a team first.'; end if;
  if p_team and not boss and walk.captain_of(a.team_id) is distinct from a.id then raise exception 'Only the team captain can change the team''s link.'; end if;
  if u='' then delete from walk.gives where case when p_team then team_id=a.team_id else account_id=a.id end; return jsonb_build_object('ok',null); end if;
  if length(u)>500 or u !~* '^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}([/?#][^\s<>"''\\]*)?$' then raise exception 'Use the full address of the donation page, starting with https://.'; end if;
  good:=boss or walk.trusted(u);
  if p_team then insert into walk.gives(team_id,url,ok) values(a.team_id,u,good) on conflict(team_id) do update set ok=excluded.ok or (walk.gives.ok and walk.gives.url=excluded.url),url=excluded.url returning ok into good;
  else insert into walk.gives(account_id,url,ok) values(a.id,u,good) on conflict(account_id) do update set ok=excluded.ok or (walk.gives.ok and walk.gives.url=excluded.url),url=excluded.url returning ok into good; end if;
  return jsonb_build_object('ok',good); end $$;

-- p_url must match what the organizer was looking at, so a link can't be swapped just before approval.
create function public.walk_organizer_link(p_session text, p_id uuid, p_url text, p_ok boolean) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin perform walk.need_organizer(a);
  if p_ok then update walk.gives set ok=true where id=p_id and url=p_url; if not found then raise exception 'That link has changed. Check it again.'; end if;
  else delete from walk.gives where id=p_id; end if; end $$;

create or replace function public.walk_board() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('start',(select start_date from walk.settings),'today',walk.today(),
   'walkers',(select count(*) from walk.accounts where team_id is not null),
   'teams',coalesce((select jsonb_agg(to_jsonb(x) order by x.steps desc,x.name) from(
     select t.id,t.name,(select count(*) from walk.accounts a where a.team_id=t.id) walkers,
       (select coalesce(sum(c.steps),0) from walk.counted c join walk.accounts a on a.id=c.account_id where a.team_id=t.id) steps,
       (select url from walk.gives where team_id=t.id and ok) give,
       (select jsonb_agg(jsonb_build_object('name',a.name,'url',g.url) order by a.name) from walk.gives g join walk.accounts a on a.id=g.account_id where a.team_id=t.id and g.ok) supporters from walk.teams t) x),'[]')) $$;

create or replace function public.walk_me(p_session text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); boss boolean:=exists(select 1 from walk.organizers where email=a.email); begin
  return jsonb_build_object('name',a.name,'email',a.email,'organizer',boss,
   'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=a.id),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'steps',steps,'day',day) order by day desc,created_at desc) from walk.entries where account_id=a.id),'[]'),
   'synced',coalesce((select jsonb_agg(jsonb_build_object('steps',steps,'day',day) order by day desc) from walk.synced where account_id=a.id and steps>0),'[]'),
   'google',(select jsonb_build_object('synced_at',synced_at,'problem',problem) from walk.google where account_id=a.id),
   'give',(select jsonb_build_object('url',url,'ok',ok) from walk.gives where account_id=a.id),
   'captain',a.team_id is not null and (boss or walk.captain_of(a.team_id)=a.id),
   'check',case when boss then coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'url',g.url,'who',coalesce('Team '||t.name,m.name||' ('||m.email||')')) order by g.created_at) from walk.gives g left join walk.teams t on t.id=g.team_id left join walk.accounts m on m.id=g.account_id where not g.ok),'[]') end,
   'team',(select jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'give',(select jsonb_build_object('url',url,'ok',ok) from walk.gives where team_id=t.id),'members',(select jsonb_agg(jsonb_build_object('name',m.name,'me',m.id=a.id,'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=m.id))) from walk.accounts m where m.team_id=t.id)) from walk.teams t where t.id=a.team_id)); end $$;

revoke all on all tables in schema walk from public, anon, authenticated;
revoke all on all functions in schema walk from public, anon, authenticated;
revoke all on function public.walk_give_set(text,boolean,text), public.walk_organizer_link(text,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.walk_give_set(text,boolean,text), public.walk_organizer_link(text,uuid,text,boolean) to anon, authenticated, service_role;
