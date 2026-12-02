-- Matchs, calendrier aller-retour, classement et traitement d'une semaine (conception §2, §3, §10).

-- Mode test : le créateur peut faire avancer le jeu sans attendre le calendrier réel.
alter table public.leagues add column test_mode boolean not null default false;

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  week_id uuid not null references public.weeks (id) on delete cascade,
  home_team_id uuid not null references public.teams (id) on delete cascade,
  away_team_id uuid not null references public.teams (id) on delete cascade,
  home_goals smallint,
  away_goals smallint,
  seed bigint,
  played_at timestamptz,
  stats jsonb,
  events jsonb,
  commentary jsonb,
  constraint matches_distinct_teams check (home_team_id <> away_team_id),
  constraint matches_home_unique unique (week_id, home_team_id),
  constraint matches_away_unique unique (week_id, away_team_id)
);

create index matches_league_idx on public.matches (league_id, week_id);

alter table public.matches enable row level security;
revoke all on public.matches from anon, authenticated;
grant select on public.matches to authenticated;
grant all on public.matches to service_role;
-- Le calendrier est public dans la ligue ; le détail n'existe qu'une fois le match joué.
create policy "matches_select_member" on public.matches
  for select to authenticated using (public.is_league_member(league_id));

-- Calendrier : méthode du cercle, aller puis retour avec domicile et extérieur inversés.
create or replace function public.create_weeks(target_league uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  ids uuid[];
  n int;
  local_now timestamp := now() at time zone 'Europe/Paris';
  first_match timestamp;
  k int;
  r int;
  j int;
  week_id uuid;
  a uuid;
  b uuid;
  rotated uuid[];
  flip boolean;
begin
  select array_agg(t.id order by random()) into ids from public.teams t where t.league_id = target_league;
  n := cardinality(ids);

  first_match := date_trunc('day', local_now)
    + ((6 - extract(isodow from local_now)::int + 7) % 7) * interval '1 day'
    + interval '21 hours';
  if first_match <= local_now then first_match := first_match + interval '7 days'; end if;

  for k in 1 .. 2 * (n - 1) loop
    insert into public.weeks (league_id, number, draw_at, match_at)
    values (
      target_league,
      k,
      case when k = 1 then now()
        else (first_match + (k - 1) * interval '7 days' - interval '5 days 13 hours') at time zone 'Europe/Paris'
      end,
      (first_match + (k - 1) * interval '7 days') at time zone 'Europe/Paris'
    ) returning id into week_id;

    r := (k - 1) % (n - 1);
    flip := k > n - 1;
    rotated := '{}';
    for j in 0 .. n - 2 loop
      rotated := rotated || ids[2 + ((j + r) % (n - 1))];
    end loop;

    for j in 0 .. n / 2 - 1 loop
      if j = 0 then
        a := ids[1];
        b := rotated[1];
      else
        a := rotated[1 + j];
        b := rotated[n - j];
      end if;
      -- Alternance du domicile selon la ronde ; le retour inverse tout.
      if ((r + j) % 2 = 0) = flip then
        insert into public.matches (league_id, week_id, home_team_id, away_team_id) values (target_league, week_id, b, a);
      else
        insert into public.matches (league_id, week_id, home_team_id, away_team_id) values (target_league, week_id, a, b);
      end if;
    end loop;
  end loop;
end;
$$;

-- Classement : victoire 3, nul 1 ; départage différence de buts, buts marqués, nom.
drop function public.league_standings(uuid);
create function public.league_standings(target_league uuid)
returns table (
  team_id uuid, rank int, played int, won int, drawn int, lost int,
  goals_for int, goals_against int, points int
)
language sql stable security definer set search_path = ''
as $$
  with results as (
    select m.home_team_id as team, m.home_goals as gf, m.away_goals as ga
    from public.matches m where m.league_id = target_league and m.played_at is not null
    union all
    select m.away_team_id, m.away_goals, m.home_goals
    from public.matches m where m.league_id = target_league and m.played_at is not null
  ),
  agg as (
    select t.id as team, t.name,
      count(r.team)::int as played,
      (count(*) filter (where r.gf > r.ga))::int as won,
      (count(*) filter (where r.gf = r.ga))::int as drawn,
      (count(*) filter (where r.gf < r.ga))::int as lost,
      coalesce(sum(r.gf), 0)::int as gf,
      coalesce(sum(r.ga), 0)::int as ga
    from public.teams t left join results r on r.team = t.id
    where t.league_id = target_league
    group by t.id, t.name
  )
  select a.team, (row_number() over (order by (a.won * 3 + a.drawn) desc, (a.gf - a.ga) desc, a.gf desc, lower(a.name)))::int,
    a.played, a.won, a.drawn, a.lost, a.gf, a.ga, a.won * 3 + a.drawn
  from agg a;
$$;

create function public.get_standings(target_league uuid)
returns table (
  team_id uuid, name text, club_id uuid, is_bot boolean, rank int, played int, won int, drawn int, lost int,
  goals_for int, goals_against int, points int
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_league_member(target_league) then raise exception 'not_member'; end if;
  return query
    select s.team_id, t.name, t.club_id, t.is_bot, s.rank, s.played, s.won, s.drawn, s.lost, s.goals_for, s.goals_against, s.points
    from public.league_standings(target_league) s join public.teams t on t.id = s.team_id
    order by s.rank;
end;
$$;

-- Tirage dû : la semaine précédente doit être jouée (le classement du tirage en dépend).
create or replace function public.due_draws(at timestamptz default now())
returns table (week_id uuid, league_id uuid, number int)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.league_id, w.number::int
  from public.weeks w join public.leagues l on l.id = w.league_id
  where l.status = 'season' and w.drawn_at is null and w.draw_at <= at
    and (w.number = 1 or exists (
      select 1 from public.weeks p where p.league_id = w.league_id and p.number = w.number - 1 and p.played_at is not null
    ))
  order by w.league_id, w.number;
$$;

create function public.due_matches(at timestamptz default now())
returns table (week_id uuid, league_id uuid, number int)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.league_id, w.number::int
  from public.weeks w join public.leagues l on l.id = w.league_id
  where l.status = 'season' and w.drawn_at is not null and w.played_at is null and w.match_at <= at
  order by w.league_id, w.number;
$$;

-- Entrées d'une semaine de matchs : groupes, compositions, entraînement, quiz.
create function public.match_inputs(target_week uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  week public.weeks;
begin
  select * into week from public.weeks w where w.id = target_week;
  if not found then raise exception 'week_not_found'; end if;

  return jsonb_build_object(
    'week', jsonb_build_object(
      'id', week.id, 'number', week.number, 'league_id', week.league_id, 'played', week.played_at is not null
    ),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'home_team_id', m.home_team_id, 'away_team_id', m.away_team_id) order by m.id)
      from public.matches m where m.week_id = week.id
    ), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'is_bot', t.is_bot, 'club_id', t.club_id,
        'lineup', (
          select jsonb_build_object('formation', l.formation, 'style', l.style, 'starters', to_jsonb(l.starters))
          from public.lineups l where l.week_id = week.id and l.team_id = t.id
        ),
        'squad', coalesce((
          select jsonb_agg(jsonb_build_object(
            'player_id', p.id, 'name', p.name, 'position', p.position,
            'secondary_positions', p.secondary_positions, 'stars', r.stars, 'trait', p.trait,
            'streak', coalesce((select f.streak from public.player_form f where f.team_id = t.id and f.player_id = p.id), 0)
          ) order by p.id)
          from public.squad_cards c
          join public.players p on p.id = c.player_id
          join public.club_ratings r on r.player_id = p.id and r.club_id = t.club_id
          where c.week_id = week.id and c.team_id = t.id
        ), '[]'::jsonb),
        'training', jsonb_build_object('defence', 0, 'midfield', 0, 'attack', 0, 'fitness', 0),
        'quiz_bonus', 0
      ) order by t.id)
      from public.teams t where t.league_id = week.league_id
    ), '[]'::jsonb)
  );
end;
$$;

-- Enregistre les matchs d'une semaine, les compositions tirées par le serveur et la forme.
-- Idempotent : une semaine déjà jouée n'est jamais rejouée.
create function public.apply_results(target_week uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  week public.weeks;
  item jsonb;
  form jsonb;
begin
  select * into week from public.weeks w where w.id = target_week for update;
  if not found then raise exception 'week_not_found'; end if;
  if week.played_at is not null then return false; end if;

  for item in select value from jsonb_array_elements(payload -> 'teams') loop
    if item -> 'lineup' is not null and jsonb_typeof(item -> 'lineup') = 'object' then
      insert into public.lineups (week_id, team_id, formation, style, starters, is_random)
      values (
        week.id, (item ->> 'team_id')::uuid, item -> 'lineup' ->> 'formation',
        (item -> 'lineup' ->> 'style')::public.play_style,
        array(select jsonb_array_elements_text(item -> 'lineup' -> 'starters'))::uuid[],
        coalesce((item -> 'lineup' ->> 'is_random')::boolean, false)
      ) on conflict (week_id, team_id) do nothing;
    end if;

    delete from public.player_form f where f.team_id = (item ->> 'team_id')::uuid;
    for form in select value from jsonb_array_elements(coalesce(item -> 'streaks', '[]'::jsonb)) loop
      insert into public.player_form (team_id, player_id, streak)
      values ((item ->> 'team_id')::uuid, (form ->> 'player_id')::uuid, (form ->> 'streak')::smallint);
    end loop;
  end loop;

  for item in select value from jsonb_array_elements(payload -> 'matches') loop
    update public.matches m
    set home_goals = (item ->> 'home_goals')::smallint, away_goals = (item ->> 'away_goals')::smallint,
        seed = (item ->> 'seed')::bigint, stats = item -> 'stats', events = item -> 'events',
        commentary = item -> 'commentary', played_at = now()
    where m.id = (item ->> 'id')::uuid and m.week_id = week.id;
  end loop;

  update public.weeks w set played_at = now() where w.id = week.id;
  if not exists (select 1 from public.weeks w where w.league_id = week.league_id and w.played_at is null) then
    update public.leagues l set status = 'finished' where l.id = week.league_id;
  end if;
  return true;
end;
$$;

create function public.set_test_mode(target_league uuid, enabled boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update public.leagues l set test_mode = enabled where l.id = target_league and l.owner_id = auth.uid();
  if not found then raise exception 'not_owner'; end if;
end;
$$;

-- Mode test : ramène à maintenant le prochain événement du calendrier (match, sinon tirage suivant).
create function public.advance_league(target_league uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  league public.leagues;
  week public.weeks;
begin
  select * into league from public.leagues l where l.id = target_league for update;
  if not found or league.owner_id is distinct from auth.uid() then raise exception 'not_owner'; end if;
  if not league.test_mode then raise exception 'not_test_mode'; end if;
  if league.status <> 'season' then raise exception 'league_closed'; end if;

  week := public.current_week(target_league);
  if week.id is null then return 'draw'; end if;
  if week.played_at is null then
    update public.weeks w set match_at = least(w.match_at, now()) where w.id = week.id;
    return 'match';
  end if;
  update public.weeks w set draw_at = least(w.draw_at, now())
  where w.league_id = target_league and w.number = week.number + 1;
  return 'draw';
end;
$$;

revoke execute on function public.get_standings(uuid), public.set_test_mode(uuid, boolean),
  public.advance_league(uuid) from public, anon;
grant execute on function public.get_standings(uuid), public.set_test_mode(uuid, boolean),
  public.advance_league(uuid) to authenticated;

revoke execute on function public.create_weeks(uuid), public.league_standings(uuid), public.due_draws(timestamptz),
  public.due_matches(timestamptz), public.match_inputs(uuid), public.apply_results(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_weeks(uuid), public.league_standings(uuid), public.due_draws(timestamptz),
  public.due_matches(timestamptz), public.match_inputs(uuid), public.apply_results(uuid, jsonb) to service_role;
