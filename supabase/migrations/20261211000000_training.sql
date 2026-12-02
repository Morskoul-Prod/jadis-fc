-- Entraînements (conception §10) : un axe par semaine, niveaux collectifs sur 100.

create type public.training_axis as enum ('defence', 'midfield', 'attack', 'fitness');

create table public.trainings (
  team_id uuid not null references public.teams (id) on delete cascade,
  week_id uuid not null references public.weeks (id) on delete cascade,
  axis public.training_axis not null,
  chosen_at timestamptz not null default now(),
  primary key (team_id, week_id)
);

create table public.training_levels (
  team_id uuid not null references public.teams (id) on delete cascade,
  axis public.training_axis not null,
  level smallint not null default 0 check (level between 0 and 100),
  primary key (team_id, axis)
);

alter table public.trainings enable row level security;
alter table public.training_levels enable row level security;
revoke all on public.trainings, public.training_levels from anon, authenticated;
grant select on public.trainings, public.training_levels to authenticated;
grant all on public.trainings, public.training_levels to service_role;
create policy "trainings_select_own" on public.trainings for select to authenticated using (public.is_team_manager(team_id));
create policy "training_levels_select_own" on public.training_levels for select to authenticated using (public.is_team_manager(team_id));

create function public.set_training(target_league uuid, target_axis public.training_axis)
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
  if week.id is null then raise exception 'no_squad'; end if;
  if week.played_at is not null or now() >= week.match_at then raise exception 'training_closed'; end if;

  insert into public.trainings (team_id, week_id, axis) values (team.id, week.id, target_axis)
  on conflict (team_id, week_id) do update set axis = excluded.axis, chosen_at = now();
end;
$$;

revoke execute on function public.set_training(uuid, public.training_axis) from public, anon;
grant execute on function public.set_training(uuid, public.training_axis) to authenticated;

create or replace function public.match_inputs(target_week uuid)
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
        'training', jsonb_build_object(
          'defence', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'defence'), 0),
          'midfield', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'midfield'), 0),
          'attack', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'attack'), 0),
          'fitness', coalesce((select l.level from public.training_levels l where l.team_id = t.id and l.axis = 'fitness'), 0)
        ),
        'training_choice', (select tr.axis from public.trainings tr where tr.team_id = t.id and tr.week_id = week.id),
        'quiz_bonus', 0,
        'objectives', coalesce((
          select jsonb_agg(jsonb_build_object('key', o.key, 'progress', o.progress, 'completed', o.completed_at is not null))
          from public.objective_progress o where o.team_id = t.id
        ), '[]'::jsonb)
      ) order by t.id)
      from public.teams t where t.league_id = week.league_id
    ), '[]'::jsonb)
  );
end;
$$;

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
      insert into public.lineups (week_id, team_id, formation, style, starters, is_random)
      values (
        week.id, (item ->> 'team_id')::uuid, item -> 'lineup' ->> 'formation',
        (item -> 'lineup' ->> 'style')::public.play_style,
        array(select jsonb_array_elements_text(item -> 'lineup' -> 'starters'))::uuid[],
        coalesce((item -> 'lineup' ->> 'is_random')::boolean, false)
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
