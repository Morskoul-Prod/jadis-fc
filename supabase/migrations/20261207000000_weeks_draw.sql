-- Semaines, tirage hebdomadaire, groupes et protégés (conception §3, §5, §6).
-- Le client lit (RLS) ; le tirage est calculé par le serveur (_shared/jobs) puis enregistré ici.

-- Un club est jouable quand son import ne signale aucun manque (scripts/import.ts).
alter table public.clubs add column playable boolean not null default false;

create function public.set_club_playable(club_slug text, value boolean)
returns void language sql security invoker set search_path = ''
as $$ update public.clubs set playable = value where slug = club_slug; $$;

create or replace function public.choose_club(target_league uuid, target_club uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  league public.leagues;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into league from public.leagues l where l.id = target_league for update;

  if not exists (select 1 from public.teams t where t.league_id = target_league and t.manager_id = me) then
    raise exception 'not_member';
  end if;
  if league.status <> 'lobby' then raise exception 'league_closed'; end if;
  if not exists (select 1 from public.clubs c where c.id = target_club) then
    raise exception 'club_not_found';
  end if;
  if not exists (select 1 from public.clubs c where c.id = target_club and c.playable) then
    raise exception 'club_not_playable';
  end if;
  update public.teams t set club_id = target_club
  where t.league_id = target_league and t.manager_id = me;
end;
$$;

create type public.line_type as enum ('goal', 'defence', 'midfield', 'attack');

create function public.line_of(pos public.player_position)
returns public.line_type language sql immutable set search_path = ''
as $$
  select case pos
    when 'GB' then 'goal'
    when 'DD' then 'defence' when 'DC' then 'defence' when 'DG' then 'defence'
    when 'MIL' then 'midfield'
    else 'attack'
  end::public.line_type;
$$;

create table public.weeks (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  number smallint not null,
  -- Total d'étoiles commun à toute la ligue ; connu une fois le tirage fait.
  star_total smallint,
  seed bigint,
  draw_at timestamptz not null,
  match_at timestamptz not null,
  drawn_at timestamptz,
  played_at timestamptz,
  constraint weeks_number_positive check (number >= 1),
  constraint weeks_unique unique (league_id, number)
);

create table public.team_weeks (
  week_id uuid not null references public.weeks (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  -- Semaine type tirée pour cette équipe (balanced, concrete, fire, midfield).
  profile text not null,
  primary key (week_id, team_id)
);

create table public.squad_cards (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.weeks (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  player_id uuid not null references public.players (id),
  is_protected boolean not null default false,
  -- Semaines de suite dans le groupe de cette équipe, celle-ci comprise (légendes acquises, §8).
  consecutive_weeks smallint not null default 1,
  constraint squad_cards_unique unique (week_id, team_id, player_id)
);

create index squad_cards_team_idx on public.squad_cards (team_id, week_id);

-- Choix pour le tirage suivant : semaine d'origine, ligne, joueur. Privé.
create table public.protections (
  team_id uuid not null references public.teams (id) on delete cascade,
  week_id uuid not null references public.weeks (id) on delete cascade,
  line public.line_type not null,
  player_id uuid not null references public.players (id),
  primary key (team_id, week_id, line)
);

create function public.is_team_manager(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams where id = target_team and manager_id = (select auth.uid())
  );
$$;

-- Le groupe est privé jusqu'au match de la semaine, puis visible de toute la ligue.
create function public.can_see_week_team(target_week uuid, target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_team_manager(target_team) or exists (
    select 1 from public.weeks w
    where w.id = target_week and w.played_at is not null and public.is_league_member(w.league_id)
  );
$$;

alter table public.weeks enable row level security;
alter table public.team_weeks enable row level security;
alter table public.squad_cards enable row level security;
alter table public.protections enable row level security;

revoke all on public.weeks, public.team_weeks, public.squad_cards, public.protections from anon, authenticated;
grant select on public.weeks, public.team_weeks, public.squad_cards, public.protections to authenticated;
grant all on public.weeks, public.team_weeks, public.squad_cards, public.protections to service_role;

create policy "weeks_select_member" on public.weeks
  for select to authenticated using (public.is_league_member(league_id));
create policy "team_weeks_select" on public.team_weeks
  for select to authenticated using (public.can_see_week_team(week_id, team_id));
create policy "squad_cards_select" on public.squad_cards
  for select to authenticated using (public.can_see_week_team(week_id, team_id));
create policy "protections_select_own" on public.protections
  for select to authenticated using (public.is_team_manager(team_id));

-- Classement : remplacé à l'étape du calendrier. rank 1 pour tous tant que rien n'est joué.
create function public.league_standings(target_league uuid)
returns table (team_id uuid, rank int, played int, points int, goals_for int, goals_against int)
language sql stable security definer set search_path = ''
as $$
  select t.id, 1, 0, 0, 0, 0 from public.teams t where t.league_id = target_league;
$$;

-- Calendrier : la semaine 1 est tirée tout de suite, son match est le prochain samedi 21 h ;
-- ensuite, tirage le lundi 8 h et match le samedi 21 h (Europe/Paris).
create function public.create_weeks(target_league uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  team_count int;
  local_now timestamp := now() at time zone 'Europe/Paris';
  first_match timestamp;
  k int;
begin
  select count(*) into team_count from public.teams t where t.league_id = target_league;

  first_match := date_trunc('day', local_now)
    + ((6 - extract(isodow from local_now)::int + 7) % 7) * interval '1 day'
    + interval '21 hours';
  if first_match <= local_now then first_match := first_match + interval '7 days'; end if;

  for k in 1 .. 2 * (team_count - 1) loop
    insert into public.weeks (league_id, number, draw_at, match_at)
    values (
      target_league,
      k,
      case when k = 1 then now()
        else (first_match + (k - 1) * interval '7 days' - interval '5 days 13 hours') at time zone 'Europe/Paris'
      end,
      (first_match + (k - 1) * interval '7 days') at time zone 'Europe/Paris'
    );
  end loop;
end;
$$;

-- start_season : même règles qu'avant, plus la création du calendrier.
create or replace function public.start_season(target_league uuid)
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

  delete from public.teams t
  where t.league_id = league.id and t.manager_id is null and not t.is_bot;

  select count(*) into humans from public.teams t where t.league_id = league.id;
  if humans < 5 then raise exception 'not_enough_managers'; end if;
  if exists (select 1 from public.teams t where t.league_id = league.id and t.club_id is null) then
    raise exception 'club_missing';
  end if;

  if humans % 2 = 1 then
    select * into bot_club from public.clubs c
    where c.playable
    order by exists (
      select 1 from public.teams t where t.league_id = league.id and t.club_id = c.id
    ), random()
    limit 1;

    if bot_club.id is null then raise exception 'no_playable_club'; end if;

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
  perform public.create_weeks(league.id);
end;
$$;

-- Dernière semaine tirée de la ligue, et la suivante (celle dont le tirage prendra les protégés).
create function public.current_week(target_league uuid)
returns public.weeks language sql stable security definer set search_path = ''
as $$
  select w.* from public.weeks w
  where w.league_id = target_league and w.drawn_at is not null
  order by w.number desc limit 1;
$$;

create function public.set_protection(target_league uuid, target_player uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  week public.weeks;
  next_drawn boolean;
  player public.players;
  protected_legends int;
begin
  if me is null then raise exception 'not_authenticated'; end if;

  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;

  week := public.current_week(target_league);
  if week.id is null then raise exception 'no_squad'; end if;
  -- Plus de tirage à venir : plus de protégé à choisir.
  select coalesce(bool_or(n.drawn_at is not null), false) into next_drawn
  from public.weeks n where n.league_id = target_league and n.number = week.number + 1;
  if next_drawn or not exists (select 1 from public.weeks n where n.league_id = target_league and n.number = week.number + 1)
  then raise exception 'protection_closed'; end if;

  select * into player from public.players p where p.id = target_player;
  if not found then raise exception 'player_not_found'; end if;
  if not exists (
    select 1 from public.squad_cards c
    where c.week_id = week.id and c.team_id = team.id and c.player_id = target_player
  ) and not public.is_recallable_legend(me, team.club_id, target_player) then
    raise exception 'player_not_in_squad';
  end if;

  delete from public.protections p
  where p.team_id = team.id and p.week_id = week.id and p.line = public.line_of(player.position);

  select count(*) into protected_legends
  from public.protections p
  join public.players pl on pl.id = p.player_id
  join public.club_ratings r on r.player_id = pl.id and r.club_id = team.club_id
  where p.team_id = team.id and p.week_id = week.id and r.stars >= 4;
  if protected_legends >= 2 and exists (
    select 1 from public.club_ratings r where r.player_id = target_player and r.club_id = team.club_id and r.stars >= 4
  ) then raise exception 'too_many_legends'; end if;

  insert into public.protections (team_id, week_id, line, player_id)
  values (team.id, week.id, public.line_of(player.position), target_player);
end;
$$;

create function public.clear_protection(target_league uuid, target_line public.line_type)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  week public.weeks;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;
  week := public.current_week(target_league);
  delete from public.protections p
  where p.team_id = team.id and p.week_id = week.id and p.line = target_line;
end;
$$;

-- Légendes acquises : remplacé à l'étape 9. Aucune pour l'instant.
create function public.is_recallable_legend(target_user uuid, target_club uuid, target_player uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select false; $$;

-- Groupe de la semaine de l'équipe du manager (la dernière tirée, ou la semaine demandée).
create function public.my_squad(target_league uuid, target_number int default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  week public.weeks;
  result jsonb;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;

  if target_number is null then
    week := public.current_week(target_league);
  else
    select * into week from public.weeks w
    where w.league_id = target_league and w.number = target_number and w.drawn_at is not null;
  end if;
  if week.id is null then return null; end if;

  select jsonb_build_object(
    'week', jsonb_build_object(
      'id', week.id, 'number', week.number, 'star_total', week.star_total,
      'match_at', week.match_at, 'draw_at', week.draw_at, 'played', week.played_at is not null
    ),
    'team_id', team.id,
    'profile', (select tw.profile from public.team_weeks tw where tw.week_id = week.id and tw.team_id = team.id),
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player_id', p.id,
        'name', p.name,
        'position', p.position,
        'secondary_positions', p.secondary_positions,
        'stars', r.stars,
        'trait', p.trait,
        'photo_url', p.photo_url,
        'photo_author', p.photo_author,
        'photo_license', p.photo_license,
        'is_protected', c.is_protected,
        'consecutive_weeks', c.consecutive_weeks,
        'years', (
          select min(s.start_year)::text || '–' || coalesce(max(s.end_year)::text, '')
          from public.club_stints s where s.player_id = p.id and s.club_id = team.club_id
        )
      ) order by public.line_of(p.position), p.position, r.stars desc, p.name)
      from public.squad_cards c
      join public.players p on p.id = c.player_id
      join public.club_ratings r on r.player_id = p.id and r.club_id = team.club_id
      where c.week_id = week.id and c.team_id = team.id
    ), '[]'::jsonb),
    'protections', coalesce((
      select jsonb_agg(jsonb_build_object('line', pr.line, 'player_id', pr.player_id))
      from public.protections pr where pr.team_id = team.id and pr.week_id = week.id
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

-- Entrées du tirage pour le serveur : joueurs éligibles par club, protégés demandés, classement.
create function public.draw_inputs(target_week uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  week public.weeks;
  this_year int := extract(year from now())::int;
  result jsonb;
begin
  select * into week from public.weeks w where w.id = target_week;
  if not found then raise exception 'week_not_found'; end if;

  select jsonb_build_object(
    'week', jsonb_build_object('id', week.id, 'number', week.number, 'league_id', week.league_id, 'drawn', week.drawn_at is not null),
    'pools', coalesce((
      select jsonb_object_agg(club_id, players) from (
        select r.club_id,
          jsonb_agg(jsonb_build_object('id', p.id, 'position', p.position, 'stars', r.stars)) as players
        from public.club_ratings r
        join public.players p on p.id = r.player_id
        where r.club_id in (select t.club_id from public.teams t where t.league_id = week.league_id)
          and exists (
            select 1 from public.club_stints s
            where s.player_id = p.id and s.club_id = r.club_id
              and (s.end_year is null or this_year - s.end_year <= 60)
          )
        group by r.club_id
      ) x
    ), '{}'::jsonb),
    'teams', (
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'club_id', t.club_id, 'is_bot', t.is_bot, 'name', t.name,
        'standing', (select s.rank from public.league_standings(week.league_id) s where s.team_id = t.id),
        'protections', coalesce((
          select jsonb_agg(jsonb_build_object('player_id', pr.player_id, 'line', pr.line))
          from public.protections pr
          join public.weeks pw on pw.id = pr.week_id
          where pr.team_id = t.id and pw.league_id = week.league_id and pw.number = week.number - 1
        ), '[]'::jsonb)
      ) order by t.name)
      from public.teams t where t.league_id = week.league_id
    ),
    'played_any', exists (select 1 from public.league_standings(week.league_id) s where s.played > 0)
  ) into result;
  return result;
end;
$$;

-- Enregistre le tirage d'une semaine. Idempotent : une semaine déjà tirée n'est jamais retirée.
create function public.apply_draw(target_week uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  week public.weeks;
  item jsonb;
  card jsonb;
  previous int;
begin
  select * into week from public.weeks w where w.id = target_week for update;
  if not found then raise exception 'week_not_found'; end if;
  if week.drawn_at is not null then return false; end if;

  for item in select value from jsonb_array_elements(payload -> 'teams') loop
    insert into public.team_weeks (week_id, team_id, profile)
    values (week.id, (item ->> 'team_id')::uuid, item ->> 'profile');

    for card in select value from jsonb_array_elements(item -> 'players') loop
      select c.consecutive_weeks into previous
      from public.squad_cards c join public.weeks pw on pw.id = c.week_id
      where pw.league_id = week.league_id and pw.number = week.number - 1
        and c.team_id = (item ->> 'team_id')::uuid and c.player_id = (card ->> 'player_id')::uuid;

      insert into public.squad_cards (week_id, team_id, player_id, is_protected, consecutive_weeks)
      values (
        week.id, (item ->> 'team_id')::uuid, (card ->> 'player_id')::uuid,
        coalesce((card ->> 'protected')::boolean, false), coalesce(previous, 0) + 1
      );
    end loop;
  end loop;

  update public.weeks w
  set star_total = (payload ->> 'star_total')::smallint, seed = (payload ->> 'seed')::bigint, drawn_at = now()
  where w.id = week.id;
  return true;
end;
$$;

-- Semaines dont le tirage est dû (ou, avec ahead, celles du calendrier de test).
create function public.due_draws(at timestamptz default now())
returns table (week_id uuid, league_id uuid, number int)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.league_id, w.number::int
  from public.weeks w join public.leagues l on l.id = w.league_id
  where l.status = 'season' and w.drawn_at is null and w.draw_at <= at
    and (w.number = 1 or exists (
      select 1 from public.weeks p where p.league_id = w.league_id and p.number = w.number - 1 and p.drawn_at is not null
    ))
  order by w.league_id, w.number;
$$;

-- Accès aux fonctions : le client n'appelle que les RPC de manager ; le reste est réservé au serveur.
revoke execute on function public.line_of(public.player_position), public.is_team_manager(uuid),
  public.can_see_week_team(uuid, uuid), public.set_protection(uuid, uuid),
  public.clear_protection(uuid, public.line_type), public.my_squad(uuid, int)
  from public, anon;
grant execute on function public.line_of(public.player_position), public.is_team_manager(uuid),
  public.can_see_week_team(uuid, uuid) to authenticated, service_role;
grant execute on function public.set_protection(uuid, uuid), public.clear_protection(uuid, public.line_type),
  public.my_squad(uuid, int) to authenticated;

revoke execute on function public.set_club_playable(text, boolean) from public, anon, authenticated;
grant execute on function public.set_club_playable(text, boolean) to service_role;

revoke execute on function public.league_standings(uuid), public.create_weeks(uuid), public.current_week(uuid),
  public.is_recallable_legend(uuid, uuid, uuid), public.draw_inputs(uuid), public.apply_draw(uuid, jsonb),
  public.due_draws(timestamptz) from public, anon, authenticated;
grant execute on function public.league_standings(uuid), public.create_weeks(uuid), public.current_week(uuid),
  public.is_recallable_legend(uuid, uuid, uuid), public.draw_inputs(uuid), public.apply_draw(uuid, jsonb),
  public.due_draws(timestamptz) to service_role;
