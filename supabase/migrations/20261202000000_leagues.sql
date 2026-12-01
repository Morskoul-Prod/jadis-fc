-- Clubs, ligues et équipes. Le client lit (RLS) et n'écrit que par RPC.

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  primary_color text not null,
  secondary_color text not null,
  constraint clubs_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint clubs_colors_format check (
    primary_color ~ '^#[0-9a-f]{6}$' and secondary_color ~ '^#[0-9a-f]{6}$'
  )
);

-- Couleurs génériques (charte sans rouge : orange à la place).
insert into public.clubs (slug, name, primary_color, secondary_color) values
  ('brest', 'Brest', '#f26b1d', '#ffffff'),
  ('auxerre', 'Auxerre', '#ffffff', '#1f5fbf'),
  ('bordeaux', 'Bordeaux', '#1b2a5e', '#ffffff'),
  ('lens', 'Lens', '#ffcc00', '#f26b1d'),
  ('lille', 'Lille', '#f26b1d', '#1b2a5e'),
  ('lyon', 'Lyon', '#ffffff', '#1f5fbf'),
  ('marseille', 'Marseille', '#ffffff', '#49b8e8'),
  ('metz', 'Metz', '#7a1f4b', '#ffffff'),
  ('monaco', 'Monaco', '#ffffff', '#f26b1d'),
  ('montpellier', 'Montpellier', '#1b2a5e', '#f26b1d'),
  ('nantes', 'Nantes', '#ffd800', '#12823b'),
  ('nice', 'Nice', '#111111', '#f26b1d'),
  ('paris', 'Paris', '#1b2a5e', '#ffffff'),
  ('rennes', 'Rennes', '#111111', '#f26b1d'),
  ('saint-etienne', 'Saint-Étienne', '#12823b', '#ffffff'),
  ('sochaux', 'Sochaux', '#ffd800', '#1f5fbf'),
  ('strasbourg', 'Strasbourg', '#1f5fbf', '#ffffff'),
  ('toulouse', 'Toulouse', '#6b3fa0', '#ffffff');

create type public.league_status as enum ('lobby', 'season', 'finished');

create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid references public.profiles (id) on delete set null,
  invite_code text not null unique,
  status public.league_status not null default 'lobby',
  created_at timestamptz not null default now(),
  constraint leagues_name_length check (name = btrim(name) and char_length(name) between 3 and 40)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  manager_id uuid references public.profiles (id) on delete set null,
  -- Choisi dans le salon ; obligatoire pour lancer la saison.
  club_id uuid references public.clubs (id),
  name text not null,
  is_bot boolean not null default false,
  created_at timestamptz not null default now(),
  constraint teams_name_length check (name = btrim(name) and char_length(name) between 3 and 30),
  constraint teams_bot_has_no_manager check (not is_bot or manager_id is null),
  constraint teams_manager_unique unique (league_id, manager_id),
  -- Un club ne peut être pris que par une équipe de la ligue.
  constraint teams_club_unique unique (league_id, club_id),
  -- Cible des futures clés étrangères composées (équipe et ligue cohérentes).
  unique (id, league_id)
);

create unique index teams_name_unique on public.teams (league_id, lower(name));
create index teams_manager_idx on public.teams (manager_id);

-- security definer : lisent teams sans repasser par la RLS (évite la récursion).
create function public.is_league_member(target_league uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams
    where league_id = target_league and manager_id = (select auth.uid())
  );
$$;

create function public.shares_league(other_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams mine
    join public.teams theirs on theirs.league_id = mine.league_id
    where mine.manager_id = (select auth.uid()) and theirs.manager_id = other_user
  );
$$;

alter table public.clubs enable row level security;
alter table public.leagues enable row level security;
alter table public.teams enable row level security;

revoke all on public.clubs, public.leagues, public.teams from anon, authenticated;
grant select on public.clubs, public.leagues, public.teams to authenticated;
grant all on public.clubs, public.leagues, public.teams to service_role;

create policy "clubs_select_all" on public.clubs
  for select to authenticated using (true);

create policy "leagues_select_member" on public.leagues
  for select to authenticated using (public.is_league_member(id));

create policy "teams_select_member" on public.teams
  for select to authenticated using (public.is_league_member(league_id));

drop policy "profiles_select_own" on public.profiles;
create policy "profiles_select_self_or_league" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_league(id));

-- Interne : code de 8 caractères sans 0/O ni 1/I (32 symboles, tirage uniforme).
create function public.generate_invite_code()
returns text language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := uuid_send(gen_random_uuid());
  code text := '';
  i int;
begin
  -- Les octets 6 et 8 d'un UUID v4 contiennent des bits fixes : on les évite.
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    code := code || substr(alphabet, get_byte(bytes, i) % 32 + 1, 1);
  end loop;
  return code;
end;
$$;

create function public.create_league(league_name text, team_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_id uuid;
  code text;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  loop
    code := public.generate_invite_code();
    exit when not exists (select 1 from public.leagues l where l.invite_code = code);
  end loop;

  insert into public.leagues (name, owner_id, invite_code)
  values (btrim(league_name), me, code)
  returning id into new_id;

  insert into public.teams (league_id, manager_id, name)
  values (new_id, me, btrim(team_name));

  return new_id;
end;
$$;

create function public.join_league(code text, team_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  -- Le verrou sérialise les arrivées : la limite de 12 ne peut pas être dépassée.
  select * into league from public.leagues l
  where l.invite_code = upper(btrim(code))
  for update;

  if not found then raise exception 'league_not_found'; end if;
  if exists (select 1 from public.teams t where t.league_id = league.id and t.manager_id = me) then
    raise exception 'already_member';
  end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;
  if (select count(*) from public.teams t where t.league_id = league.id) >= 12 then
    raise exception 'league_full';
  end if;
  if exists (
    select 1 from public.teams t
    where t.league_id = league.id and lower(t.name) = lower(btrim(team_name))
  ) then
    raise exception 'team_name_taken';
  end if;

  insert into public.teams (league_id, manager_id, name)
  values (league.id, me, btrim(team_name));

  return league.id;
end;
$$;

create function public.choose_club(target_league uuid, target_club uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  -- Même réponse si la ligue n'existe pas : on ne révèle rien aux non-membres.
  if not exists (select 1 from public.teams t where t.league_id = target_league and t.manager_id = me) then
    raise exception 'not_member';
  end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;
  if not exists (select 1 from public.clubs c where c.id = target_club) then
    raise exception 'club_not_found';
  end if;
  if exists (
    select 1 from public.teams t
    where t.league_id = target_league and t.club_id = target_club and t.manager_id is distinct from me
  ) then
    raise exception 'club_taken';
  end if;

  update public.teams t set club_id = target_club
  where t.league_id = target_league and t.manager_id = me;
end;
$$;

create function public.start_season(target_league uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
  humans int;
  bot_club public.clubs;
  bot_name text;
  suffix int := 1;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  if league.owner_id is distinct from me then raise exception 'not_owner'; end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;

  -- Un compte supprimé avant le lancement ne laisse pas d'équipe fantôme.
  delete from public.teams t
  where t.league_id = league.id and t.manager_id is null and not t.is_bot;

  select count(*) into humans from public.teams t where t.league_id = league.id;
  if humans < 5 then raise exception 'not_enough_managers'; end if;
  if exists (select 1 from public.teams t where t.league_id = league.id and t.club_id is null) then
    raise exception 'club_missing';
  end if;

  -- Nombre pair : un bot complète, avec un club libre tiré au hasard.
  if humans % 2 = 1 then
    select * into bot_club from public.clubs c
    where not exists (
      select 1 from public.teams t where t.league_id = league.id and t.club_id = c.id
    )
    order by random()
    limit 1;

    if not found then raise exception 'no_free_club'; end if;

    bot_name := 'Robots ' || bot_club.name;
    while exists (
      select 1 from public.teams t
      where t.league_id = league.id and lower(t.name) = lower(bot_name)
    ) loop
      suffix := suffix + 1;
      bot_name := 'Robots ' || bot_club.name || ' ' || suffix;
    end loop;

    insert into public.teams (league_id, club_id, name, is_bot)
    values (league.id, bot_club.id, bot_name, true);
  end if;

  update public.leagues l set status = 'season' where l.id = league.id;
end;
$$;

revoke execute on function public.is_league_member(uuid) from public, anon;
revoke execute on function public.shares_league(uuid) from public, anon;
revoke execute on function public.generate_invite_code() from public, anon, authenticated;
revoke execute on function public.create_league(text, text) from public, anon;
revoke execute on function public.join_league(text, text) from public, anon;
revoke execute on function public.choose_club(uuid, uuid) from public, anon;
revoke execute on function public.start_season(uuid) from public, anon;
grant execute on function public.is_league_member(uuid) to authenticated, service_role;
grant execute on function public.shares_league(uuid) to authenticated, service_role;
grant execute on function public.create_league(text, text) to authenticated;
grant execute on function public.join_league(text, text) to authenticated;
grant execute on function public.choose_club(uuid, uuid) to authenticated;
grant execute on function public.start_season(uuid) to authenticated;
