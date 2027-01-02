-- Private goals. Only the signed-in owner can read or change them. They never appear on the board or in team data.
create table walk.goals(id uuid primary key default gen_random_uuid(), account_id uuid not null references walk.accounts on delete cascade,
  name text not null check(char_length(name) between 1 and 60), kind text not null check(kind in('daily','count')), target int not null check(target between 1 and 366),
  start_day date not null, until_day date, created_at timestamptz not null default now(), check((kind='count')=(until_day is not null)));
create index on walk.goals(account_id);
create table walk.goal_days(goal_id uuid not null references walk.goals on delete cascade, day date not null, met boolean not null, note text not null default '' check(char_length(note)<=300), primary key(goal_id,day));
alter table walk.goals enable row level security; alter table walk.goal_days enable row level security;
revoke all on walk.goals, walk.goal_days from public, anon, authenticated;

create function public.walk_goals(p_session text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'kind',g.kind,'target',g.target,'start',g.start_day,'until',g.until_day,
    'days',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'met',d.met,'note',d.note) order by d.day) from walk.goal_days d where d.goal_id=g.id),'[]')) order by g.created_at)
    from walk.goals g where g.account_id=a.id),'[]'); end $$;

create function public.walk_goal_save(p_session text, p_id uuid, p_name text, p_kind text, p_target int, p_start date, p_until date) returns uuid language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); n text:=walk.clean(p_name); s date:=coalesce(p_start,walk.today()); u date:=case when p_kind='count' then p_until end; r uuid; begin
  perform 1 from walk.accounts where id=a.id for update;
  if char_length(n) not between 1 and 60 then raise exception 'Goal names need 1 to 60 characters.'; end if;
  if p_kind is null or p_kind not in('daily','count') then raise exception 'Choose what kind of goal it is.'; end if;
  if p_target is null or p_target not between 1 and 366 then raise exception 'Choose between 1 and 366 days.'; end if;
  if p_id is null and s not between walk.today()-60 and walk.today()+90 then raise exception 'Start within the last 60 days or the next 90.'; end if;
  if p_kind='count' and u is null then raise exception 'Choose the date to finish by.'; end if;
  if u-s+1<p_target then raise exception 'There aren''t that many days before the finish date.'; end if;
  if u-s>730 then raise exception 'Choose a finish date within two years of the start.'; end if;
  if p_id is null then
    if (select count(*) from walk.goals where account_id=a.id)>=20 then raise exception 'You can keep 20 goals. Delete one first.'; end if;
    insert into walk.goals(account_id,name,kind,target,start_day,until_day) values(a.id,n,p_kind,p_target,s,u) returning id into r;
  else
    if exists(select 1 from walk.goal_days d join walk.goals g on g.id=d.goal_id where g.id=p_id and g.account_id=a.id and (d.day<s or d.day>u)) then raise exception 'You''ve already marked days outside those dates.'; end if;
    update walk.goals set name=n,kind=p_kind,target=p_target,start_day=s,until_day=u where id=p_id and account_id=a.id returning id into r;
    if r is null then raise exception 'That goal is no longer there.'; end if;
  end if; return r; end $$;

-- p_met null clears the day.
create function public.walk_goal_mark(p_session text, p_goal uuid, p_day date, p_met boolean, p_note text default null) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); g walk.goals; begin
  select * into g from walk.goals where id=p_goal and account_id=a.id for update;
  if g.id is null then raise exception 'That goal is no longer there.'; end if;
  if p_met is null then delete from walk.goal_days where goal_id=g.id and day=p_day; return; end if;
  if p_day is null or p_day<g.start_day or p_day>g.until_day then raise exception 'That day isn''t part of this goal.'; end if;
  if p_day>walk.today() then raise exception 'That day hasn''t happened yet.'; end if;
  if char_length(walk.clean(p_note))>300 then raise exception 'Keep the note to 300 characters.'; end if;
  insert into walk.goal_days values(g.id,p_day,p_met,walk.clean(p_note))
    on conflict(goal_id,day) do update set met=excluded.met,note=case when p_note is null then walk.goal_days.note else excluded.note end; end $$;

create function public.walk_goal_delete(p_session text, p_goal uuid) returns void language plpgsql security definer set search_path='' as $$
declare a walk.accounts:=walk.who(p_session); begin delete from walk.goals where id=p_goal and account_id=a.id; end $$;

do $$ declare f record; begin for f in select oid::regprocedure::text s from pg_proc where pronamespace='public'::regnamespace and proname like 'walk\_goal%' loop
  execute format('revoke all on function %s from public, anon, authenticated',f.s); execute format('grant execute on function %s to anon, authenticated, service_role',f.s); end loop; end $$;
