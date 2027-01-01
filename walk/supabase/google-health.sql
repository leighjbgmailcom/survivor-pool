-- Automatic steps from Google Health. Adds to schema.sql; existing accounts, teams and walks are untouched.
-- Google tokens are encrypted by the walk-google function before they get here, and only the service role can use these functions.
create table walk.google(account_id uuid primary key references walk.accounts on delete cascade, token text not null, connected_at timestamptz not null default now(), synced_at timestamptz, problem text);
create table walk.google_states(hash text primary key, account_id uuid not null references walk.accounts on delete cascade, expires_at timestamptz not null);
create table walk.synced(account_id uuid not null references walk.accounts on delete cascade, day date not null, steps int not null check(steps>=0), primary key(account_id,day));
alter table walk.google enable row level security; alter table walk.google_states enable row level security; alter table walk.synced enable row level security;
alter table walk.settings add column cron_key text not null default walk.token();

-- One number per walker per day: the higher of typed walks and the synced total, so a walk is never counted twice.
create view walk.counted as
 select coalesce(e.account_id,s.account_id) account_id, coalesce(e.day,s.day) as day,
  least(greatest(coalesce(e.typed,0),coalesce(s.steps,0)),(select max_daily from walk.settings))::int steps
 from (select account_id,day,sum(steps) typed from walk.entries group by 1,2) e full join walk.synced s on s.account_id=e.account_id and s.day=e.day;

create or replace function public.walk_board() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('start',(select start_date from walk.settings),'today',walk.today(),
   'walkers',(select count(*) from walk.accounts where team_id is not null),
   'teams',coalesce((select jsonb_agg(to_jsonb(x) order by x.steps desc,x.name) from(
     select t.id,t.name,(select count(*) from walk.accounts a where a.team_id=t.id) walkers,
       (select coalesce(sum(c.steps),0) from walk.counted c join walk.accounts a on a.id=c.account_id where a.team_id=t.id) steps from walk.teams t) x),'[]')) $$;

create or replace function public.walk_me(p_session text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin
  return jsonb_build_object('name',a.name,'email',a.email,'organizer',exists(select 1 from walk.organizers where email=a.email),
   'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=a.id),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'steps',steps,'day',day) order by day desc,created_at desc) from walk.entries where account_id=a.id),'[]'),
   'synced',coalesce((select jsonb_agg(jsonb_build_object('steps',steps,'day',day) order by day desc) from walk.synced where account_id=a.id and steps>0),'[]'),
   'google',(select jsonb_build_object('synced_at',synced_at,'problem',problem) from walk.google where account_id=a.id),
   'team',(select jsonb_build_object('id',t.id,'name',t.name,'code',t.code,'members',(select jsonb_agg(jsonb_build_object('name',m.name,'me',m.id=a.id,'steps',(select coalesce(sum(steps),0) from walk.counted where account_id=m.id))) from walk.accounts m where m.team_id=t.id)) from walk.teams t where t.id=a.team_id)); end $$;

-- Connecting: a one-time code ties Google's answer to the walker who asked, in the same browser.
create function public.walkg_begin(p_session text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); t text:=walk.token(); begin
  delete from walk.google_states where expires_at<now() or account_id=a.id;
  if (select count(*) from walk.hits where key='g:'||a.id and at>now()-interval '1 hour')>=10 then raise exception 'Too many tries. Please wait an hour.'; end if;
  insert into walk.hits(key) values('g:'||a.id);
  insert into walk.google_states values(walk.hash(t),a.id,now()+interval '15 minutes'); return jsonb_build_object('state',t); end $$;
create function public.walkg_claim(p_session text, p_state text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin
  delete from walk.google_states where hash=walk.hash(coalesce(p_state,'')) and account_id=a.id and expires_at>now();
  if not found then raise exception 'That connection timed out. Please try connecting again.'; end if; return jsonb_build_object('id',a.id); end $$;
create function public.walkg_save(p_account uuid, p_token text) returns void language sql security definer set search_path='' as $$
  insert into walk.google(account_id,token) values(p_account,p_token) on conflict(account_id) do update set token=excluded.token,connected_at=now(),synced_at=null,problem=null $$;

-- Syncing. The first sync goes back to the start of the challenge, later ones cover the last week.
create function walk.google_job(g walk.google) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',g.account_id,'token',g.token,'to',walk.today()+1,'from',greatest((select start_date from walk.settings),walk.today()-case when g.synced_at is null then 85 else 6 end)) $$;
create function public.walkg_one(p_session text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); g walk.google; begin
  select * into g from walk.google where account_id=a.id; if g.account_id is null then raise exception 'Google Health isn''t connected.'; end if;
  if g.synced_at>now()-interval '1 minute' then raise exception 'Updated less than a minute ago. Try again shortly.'; end if; return walk.google_job(g); end $$;
create function public.walkg_due(p_key text) returns jsonb language plpgsql security definer set search_path='' as $$
begin if p_key is distinct from (select cron_key from walk.settings) then raise exception 'Not allowed.'; end if;
  return coalesce((select jsonb_agg(walk.google_job(g)) from walk.google g where g.problem is distinct from 'reconnect' and (g.synced_at is null or g.synced_at<now()-interval '30 minutes')),'[]'); end $$;
create function public.walkg_store(p_account uuid, p_token text, p_days jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  -- does nothing if the walker disconnected or reconnected meanwhile
  update walk.google set synced_at=now(),problem=null where account_id=p_account and token=p_token; if not found then return; end if;
  insert into walk.synced select p_account,(d->>'day')::date,least(greatest((d->>'steps')::bigint,0),1000000)::int from jsonb_array_elements(p_days) d
   where (d->>'day')::date between (select start_date from walk.settings) and walk.today()+1
   on conflict(account_id,day) do update set steps=excluded.steps; end $$;
create function public.walkg_problem(p_account uuid, p_token text, p_problem text) returns void language sql security definer set search_path='' as $$ update walk.google set problem=p_problem where account_id=p_account and token=p_token $$;
create function public.walkg_remove(p_session text, p_wipe boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); t text; begin delete from walk.google where account_id=a.id returning token into t;
  if p_wipe then delete from walk.synced where account_id=a.id; end if; return jsonb_build_object('token',t); end $$;

revoke all on all tables in schema walk from public, anon, authenticated;
revoke all on all functions in schema walk from public, anon, authenticated;
do $$ declare f text; begin
  for f in select oid::regprocedure::text from pg_proc where pronamespace='public'::regnamespace and proname like 'walkg\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated',f); execute format('grant execute on function %s to service_role',f); end loop;
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('walk-google-sync','23 * * * *',$c$select net.http_post(url:='https://itfmjwykuvvamjiqxfgz.supabase.co/functions/v1/walk-google',headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('action','all','key',(select cron_key from walk.settings))) where exists(select 1 from walk.google)$c$);
  end if; end $$;
