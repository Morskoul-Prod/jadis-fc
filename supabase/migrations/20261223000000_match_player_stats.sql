-- Notes et statistiques de chaque joueur pour chaque match, et cumuls de saison (ligue et équipe).
create table public.match_player_stats (
  match_id uuid not null references public.matches (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  player_name text not null,
  -- Poste de la place occupée (celle du sortant pour un remplaçant).
  slot public.player_position not null,
  starter boolean not null,
  minutes smallint not null check (minutes between 1 and 90),
  goals smallint not null default 0,
  assists smallint not null default 0,
  shots smallint not null default 0,
  saves smallint not null default 0,
  tackles smallint not null default 0,
  interceptions smallint not null default 0,
  blocks smallint not null default 0,
  clearances smallint not null default 0,
  key_passes smallint not null default 0,
  goals_conceded smallint not null default 0,
  clean_sheet boolean not null default false,
  rating numeric(3, 1) not null check (rating between 1 and 10),
  man_of_the_match boolean not null default false,
  -- Deux équipes du même club peuvent se rencontrer et aligner le même joueur.
  primary key (match_id, team_id, player_id)
);

create index match_player_stats_league_idx on public.match_player_stats (league_id, team_id);

alter table public.match_player_stats enable row level security;
revoke all on public.match_player_stats from anon, authenticated;
grant select on public.match_player_stats to authenticated;
grant all on public.match_player_stats to service_role;
create policy "match_player_stats_select_member" on public.match_player_stats
  for select to authenticated using (public.is_league_member(league_id));

-- Cumuls de saison par joueur (et par équipe) : le client en tire les classements.
create function public.league_player_stats(target_league uuid)
returns table (
  team_id uuid, player_id uuid, player_name text, slot public.player_position, matches int, starts int, minutes int,
  goals int, assists int, shots int, saves int, tackles int, interceptions int, blocks int, clearances int, key_passes int,
  goals_conceded int, clean_sheets int, average_rating numeric, best_rating numeric, mans_of_the_match int
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_league_member(target_league) then raise exception 'not_member'; end if;
  return query
    select s.team_id, s.player_id, max(s.player_name), mode() within group (order by s.slot),
      count(*)::int, (count(*) filter (where s.starter))::int, sum(s.minutes)::int,
      sum(s.goals)::int, sum(s.assists)::int, sum(s.shots)::int, sum(s.saves)::int, sum(s.tackles)::int,
      sum(s.interceptions)::int, sum(s.blocks)::int, sum(s.clearances)::int, sum(s.key_passes)::int,
      sum(s.goals_conceded)::int, (count(*) filter (where s.clean_sheet))::int,
      round(avg(s.rating), 2), max(s.rating), (count(*) filter (where s.man_of_the_match))::int
    from public.match_player_stats s
    where s.league_id = target_league
    group by s.team_id, s.player_id;
end;
$$;

revoke execute on function public.league_player_stats(uuid) from public, anon;
grant execute on function public.league_player_stats(uuid) to authenticated;

create or replace function public.apply_results(target_week uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  week public.weeks;
  item jsonb;
  form jsonb;
  objective jsonb;
  axis_key text;
begin
  select * into week from public.weeks w where w.id = target_week for update;
  if not found then raise exception 'week_not_found'; end if;
  if week.played_at is not null then return false; end if;

  for item in select value from jsonb_array_elements(payload -> 'teams') loop
    if item -> 'lineup' is not null and jsonb_typeof(item -> 'lineup') = 'object' then
      insert into public.lineups (week_id, team_id, formation, style, starters, is_random, substitutions)
      values (
        week.id, (item ->> 'team_id')::uuid, item -> 'lineup' ->> 'formation',
        (item -> 'lineup' ->> 'style')::public.play_style,
        array(select jsonb_array_elements_text(item -> 'lineup' -> 'starters'))::uuid[],
        coalesce((item -> 'lineup' ->> 'is_random')::boolean, false),
        coalesce(item -> 'lineup' -> 'substitutions', '[]'::jsonb)
      ) on conflict (week_id, team_id) do nothing;
    end if;

    -- Niveaux d'entraînement après le choix de la semaine (les robots choisissent aussi).
    if item -> 'training' is not null and jsonb_typeof(item -> 'training') = 'object' then
      for axis_key in select jsonb_object_keys(item -> 'training') loop
        insert into public.training_levels (team_id, axis, level)
        values ((item ->> 'team_id')::uuid, axis_key::public.training_axis, (item -> 'training' ->> axis_key)::smallint)
        on conflict (team_id, axis) do update set level = excluded.level;
      end loop;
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

  -- Statistiques et notes de chaque joueur ayant joué.
  for item in select value from jsonb_array_elements(payload -> 'matches') loop
    insert into public.match_player_stats (
      match_id, player_id, league_id, team_id, player_name, slot, starter, minutes, goals, assists, shots, saves,
      tackles, interceptions, blocks, clearances, key_passes, goals_conceded, clean_sheet, rating, man_of_the_match
    )
    select (item ->> 'id')::uuid, x.player_id, week.league_id, x.team_id, x.player_name, x.slot, x.starter, x.minutes, x.goals,
      x.assists, x.shots, x.saves, x.tackles, x.interceptions, x.blocks, x.clearances, x.key_passes, x.goals_conceded,
      x.clean_sheet, x.rating, x.man_of_the_match
    from jsonb_to_recordset(coalesce(item -> 'player_stats', '[]'::jsonb)) as x(
      player_id uuid, team_id uuid, player_name text, slot public.player_position, starter boolean, minutes smallint,
      goals smallint, assists smallint, shots smallint, saves smallint, tackles smallint, interceptions smallint,
      blocks smallint, clearances smallint, key_passes smallint, goals_conceded smallint, clean_sheet boolean,
      rating numeric, man_of_the_match boolean
    )
    on conflict (match_id, team_id, player_id) do nothing;
  end loop;

  for objective in select value from jsonb_array_elements(coalesce(payload -> 'objectives', '[]'::jsonb)) loop
    insert into public.objective_progress as o (team_id, key, line, progress, target, completed_at)
    values (
      (objective ->> 'team_id')::uuid, objective ->> 'key', (objective ->> 'line')::public.line_type,
      (objective ->> 'progress')::int, (objective ->> 'target')::int,
      case when (objective ->> 'progress')::int >= (objective ->> 'target')::int then now() end
    )
    on conflict (team_id, key) do update set
      progress = excluded.progress,
      completed_at = coalesce(o.completed_at, excluded.completed_at);
  end loop;

  update public.weeks w set played_at = now() where w.id = week.id;
  if not exists (select 1 from public.weeks w where w.league_id = week.league_id and w.played_at is null) then
    update public.leagues l set status = 'finished' where l.id = week.league_id;
    -- Palmarès : le champion garde sa saison, quelle que soit la ligue.
    insert into public.honours (user_id, league_id, club_id, kind)
    select t.manager_id, week.league_id, t.club_id, 'champion'
    from public.league_standings(week.league_id) s join public.teams t on t.id = s.team_id
    where s.rank = 1 and t.manager_id is not null
    on conflict do nothing;
  end if;
  return true;
end;
$$;
