-- Walk to Princess Margaret: accounts, teams and steps.
-- Everything lives in the private "walk" schema, which the web API doesn't expose.
-- It doesn't use Supabase Auth, so walkers never become users of the auction in this project.
create schema if not exists walk;
revoke all on schema walk from public, anon, authenticated;

create table walk.settings(id boolean primary key default true check(id), start_date date not null, max_daily int not null default 100000);
create table walk.organizers(email text primary key check(email=lower(email)));
create table walk.teams(id uuid primary key default gen_random_uuid(), name text not null check(char_length(name) between 2 and 40), code text not null unique, created_at timestamptz not null default now());
create unique index teams_name on walk.teams(lower(name));
create table walk.accounts(id uuid primary key default gen_random_uuid(), email text not null unique check(email=lower(email)), name text not null check(char_length(name) between 1 and 40), team_id uuid references walk.teams on delete set null, created_at timestamptz not null default now());
create index on walk.accounts(team_id);
create table walk.links(hash text primary key, email text not null, name text not null, uses int not null default 0, expires_at timestamptz not null);
create table walk.sessions(hash text primary key, account_id uuid not null references walk.accounts on delete cascade, expires_at timestamptz not null);
create index on walk.sessions(account_id);
create table walk.entries(id uuid primary key default gen_random_uuid(), account_id uuid not null references walk.accounts on delete cascade, steps int not null check(steps>0), day date not null, created_at timestamptz not null default now());
create index on walk.entries(account_id, day);
create table walk.hits(key text not null, at timestamptz not null default now());
create index on walk.hits(key, at);
do $$ declare t text; begin foreach t in array array['settings','organizers','teams','accounts','links','sessions','entries','hits'] loop execute format('alter table walk.%I enable row level security',t); end loop; end $$;

create function walk.hash(t text) returns text language sql immutable set search_path='' as $$ select encode(sha256(convert_to(t,'UTF8')),'hex') $$;
create function walk.token() returns text language sql volatile set search_path='' as $$ select replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') $$;
create function walk.clean(t text) returns text language sql immutable set search_path='' as $$ select btrim(regexp_replace(regexp_replace(coalesce(t,''),'[[:cntrl:]]',' ','g'),'\s+',' ','g')) $$;
create function walk.today() returns date language sql stable set search_path='' as $$ select (now() at time zone 'America/Toronto')::date $$;
create function walk.who(p text) returns walk.accounts language plpgsql stable set search_path='' as $$
declare a walk.accounts; begin
  select x.* into a from walk.sessions s join walk.accounts x on x.id=s.account_id where s.hash=walk.hash(coalesce(p,'')) and s.expires_at>now();
  if a.id is null then raise exception 'SIGNED_OUT'; end if; return a; end $$;
create function walk.need_organizer(a walk.accounts) returns void language plpgsql stable set search_path='' as $$
begin if not exists(select 1 from walk.organizers where email=a.email) then raise exception 'Organizers only.'; end if; end $$;

-- Called only by the walk-signin function (service role).
create function public.walk_link_create(p_email text, p_name text, p_ip text) returns jsonb language plpgsql security definer set search_path='' as $$
declare e text:=lower(btrim(coalesce(p_email,''))); n text:=walk.clean(p_name); t text:=walk.token(); begin
  if e !~ '^[^@\s<>",;:]+@[^@\s<>",;:]+\.[^@\s<>",;:]+$' or length(e)>200 then return jsonb_build_object('ok',false,'message','Check the email address.'); end if;
  if char_length(n)>40 then return jsonb_build_object('ok',false,'message','Keep the name to 40 characters.'); end if;
  perform pg_advisory_xact_lock(hashtext('walk_link'));
  delete from walk.hits where at<now()-interval '1 day'; delete from walk.links where expires_at<now(); delete from walk.sessions where expires_at<now();
  if (select count(*) from walk.hits where key='e:'||e and at>now()-interval '1 hour')>=4
  or (select count(*) from walk.hits where key='i:'||coalesce(p_ip,'') and at>now()-interval '1 hour')>=40
  or (select count(*) from walk.hits where key='all')>=400 then return jsonb_build_object('ok',false,'message','Too many sign-in emails for now. Please try again later.'); end if;
  insert into walk.hits(key) values('e:'||e),('i:'||coalesce(p_ip,'')),('all');
  insert into walk.links values(walk.hash(t),e,coalesce(nullif(n,''),'Walker'),0,now()+interval '1 hour');
  return jsonb_build_object('ok',true,'token',t,'email',e); end $$;

create function public.walk_redeem(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare l walk.links; a uuid; t text:=walk.token(); begin
  update walk.links set uses=uses+1 where hash=walk.hash(coalesce(p_token,'')) and expires_at>now() and uses<3 returning * into l;
  if l.hash is null then raise exception 'That link has expired or was already used. Ask for a new one.'; end if;
  insert into walk.accounts(email,name) values(l.email,l.name) on conflict(email) do nothing;
  select id into a from walk.accounts where email=l.email;
  insert into walk.sessions values(walk.hash(t),a,now()+interval '180 days');
  return jsonb_build_object('session',t); end $$;

create function public.walk_board() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('start',(select start_date from walk.settings),'today',walk.today(),
   'walkers',(select count(*) from walk.accounts where team_id is not null),
   'teams',coalesce((select jsonb_agg(to_jsonb(x) order by x.steps desc,x.name) from(
     select t.id,t.name,(select count(*) from walk.accounts a where a.team_id=t.id) walkers,
       (select coalesce(sum(e.steps),0) from walk.entries e join walk.accounts a on a.id=e.account_id where a.team_id=t.id) steps from walk.teams t) x),'[]')) $$;

create function public.walk_me(p_session text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin
  return jsonb_build_object('name',a.name,'email',a.email,'organizer',exists(select 1 from walk.organizers where email=a.email),
   'steps',(select coalesce(sum(steps),0) from walk.entries where account_id=a.id),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'steps',steps,'day',day) order by day desc,created_at desc) from walk.entries where account_id=a.id),'[]'),
   'team',(select jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'members',(select jsonb_agg(jsonb_build_object('name',m.name,'me',m.id=a.id,'steps',(select coalesce(sum(steps),0) from walk.entries where account_id=m.id))) from walk.accounts m where m.team_id=t.id)) from walk.teams t where t.id=a.team_id)); end $$;

create function public.walk_log(p_session text, p_steps int, p_day date, p_id uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); s walk.settings; d date:=coalesce(p_day,walk.today()); begin
  select * into s from walk.settings;
  perform 1 from walk.accounts where id=a.id for update;
  if p_steps is null or p_steps<1 then raise exception 'Enter at least 1 step.'; end if;
  if d<s.start_date then raise exception 'The challenge started on %.',to_char(s.start_date,'FMMonth FMDD, YYYY'); end if;
  if d>walk.today() then raise exception 'That date is in the future.'; end if;
  if p_steps::bigint+(select coalesce(sum(steps),0) from walk.entries where account_id=a.id and day=d and id is distinct from p_id)>s.max_daily then raise exception 'The limit is % steps a day for each walker.',to_char(s.max_daily,'FM999,999'); end if;
  if p_id is not null then update walk.entries set steps=p_steps,day=d where id=p_id and account_id=a.id; if not found then raise exception 'That walk is no longer there.'; end if;
  else if (select count(*) from walk.entries where account_id=a.id and day=d)>=20 then raise exception 'That day already has 20 walks. Edit one instead.'; end if;
    insert into walk.entries(account_id,steps,day) values(a.id,p_steps,d); end if; end $$;

create function public.walk_delete_entry(p_session text, p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin delete from walk.entries where id=p_id and account_id=a.id; end $$;

create function public.walk_team_create(p_session text, p_name text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); n text:=walk.clean(p_name); t uuid; begin
  if char_length(n) not between 2 and 40 then raise exception 'Team names need 2 to 40 characters.'; end if;
  if a.team_id is not null then raise exception 'Leave your current team first.'; end if;
  if (select count(*) from walk.hits where key='t:'||a.id and at>now()-interval '1 day')>=3 then raise exception 'You can start up to 3 teams a day.'; end if;
  insert into walk.hits(key) values('t:'||a.id);
  begin insert into walk.teams(name,code) values(n,left(walk.token(),10)) returning id into t; exception when unique_violation then raise exception 'That team name is taken.'; end;
  update walk.accounts set team_id=t where id=a.id; end $$;

create function walk.tidy(p uuid) returns void language sql set search_path='' as $$ delete from walk.teams t where t.id=p and not exists(select 1 from walk.accounts where team_id=p) $$;

create function public.walk_team_info(p_code text) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('name',name) from walk.teams where code=lower(btrim(p_code)) $$;
create function public.walk_team_join(p_session text, p_code text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); t uuid; begin
  select id into t from walk.teams where code=lower(btrim(coalesce(p_code,'')));
  if t is null then raise exception 'That join link or code isn''t right.'; end if;
  update walk.accounts set team_id=t where id=a.id; if a.team_id is distinct from t then perform walk.tidy(a.team_id); end if; end $$;
create function public.walk_team_leave(p_session text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin update walk.accounts set team_id=null where id=a.id; perform walk.tidy(a.team_id); end $$;
create function public.walk_rename(p_session text, p_name text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); n text:=walk.clean(p_name); begin
  if char_length(n) not between 1 and 40 then raise exception 'Names need 1 to 40 characters.'; end if; update walk.accounts set name=n where id=a.id; end $$;
create function public.walk_signout(p_session text) returns void language sql security definer set search_path='' as $$ delete from walk.sessions where hash=walk.hash(coalesce(p_session,'')) $$;
create function public.walk_account_delete(p_session text) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin delete from walk.links where email=a.email; delete from walk.hits where key in('e:'||a.email,'t:'||a.id); delete from walk.accounts where id=a.id; perform walk.tidy(a.team_id); end $$;

create function public.walk_organizer_remove_team(p_session text, p_team uuid) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin perform walk.need_organizer(a); delete from walk.teams where id=p_team; end $$;

revoke all on all tables in schema walk from public, anon, authenticated;
revoke all on all functions in schema walk from public, anon, authenticated;
do $$ declare f record; begin
  for f in select oid::regprocedure::text s, proname from pg_proc where pronamespace='public'::regnamespace and proname like 'walk\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated',f.s);
    execute format('grant execute on function %s to %s',f.s,case when f.proname='walk_link_create' then 'service_role' else 'anon, authenticated, service_role' end);
  end loop; end $$;
insert into walk.settings(start_date) values('2027-01-01');
