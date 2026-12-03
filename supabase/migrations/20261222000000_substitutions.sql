-- Remplacements programmés : jusqu'à 5 règles (sortant, entrant, scénario) enregistrées avec la composition (conception §10).
alter table public.lineups add column substitutions jsonb not null default '[]'::jsonb;

drop function public.save_lineup(uuid, text, public.play_style, uuid[]);

create function public.save_lineup(
  target_league uuid, target_formation text, target_style public.play_style, target_starters uuid[],
  target_substitutions jsonb default '[]'::jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  team public.teams;
  week public.weeks;
  sub jsonb;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into team from public.teams t where t.league_id = target_league and t.manager_id = me;
  if not found then raise exception 'not_member'; end if;

  week := public.current_week(target_league);
  if week.id is null then raise exception 'no_squad'; end if;
  if week.played_at is not null or now() >= week.match_at then raise exception 'lineup_closed'; end if;
  if target_formation not in ('4-3-3', '4-4-2', '3-5-2', '5-3-2', '4-5-1') then raise exception 'bad_formation'; end if;

  if target_starters is null or cardinality(target_starters) <> 11
     or (select count(distinct s) from unnest(target_starters) s) <> 11 then
    raise exception 'bad_starters';
  end if;
  if (
    select count(*) from public.squad_cards c
    where c.week_id = week.id and c.team_id = team.id and c.player_id = any (target_starters)
  ) <> 11 then
    raise exception 'starter_not_in_squad';
  end if;

  -- Remplacements programmés : 5 au plus, sortant titulaire, entrant du groupe et hors des onze, jamais deux fois le même.
  if target_substitutions is null or jsonb_typeof(target_substitutions) <> 'array' then raise exception 'bad_substitutions'; end if;
  if jsonb_array_length(target_substitutions) > 5 then raise exception 'too_many_substitutions'; end if;
  for sub in select value from jsonb_array_elements(target_substitutions) loop
    if jsonb_typeof(sub) <> 'object'
       or (sub ->> 'when') is null or (sub ->> 'when') not in ('minute', 'losing', 'drawing', 'winning', 'injury')
       or (sub ->> 'minute') is null or (sub ->> 'minute') !~ '^[0-9]{1,2}$'
       or (sub ->> 'minute')::int not between 1 and 89
       or (sub ->> 'out') is null or (sub ->> 'in') is null then
      raise exception 'bad_substitutions';
    end if;
    if not ((sub ->> 'out')::uuid = any (target_starters)) then raise exception 'bad_substitutions'; end if;
    if (sub ->> 'in')::uuid = any (target_starters) or not exists (
      select 1 from public.squad_cards c
      where c.week_id = week.id and c.team_id = team.id and c.player_id = (sub ->> 'in')::uuid
    ) then
      raise exception 'bad_substitutions';
    end if;
  end loop;
  if (select count(distinct s ->> 'out') from jsonb_array_elements(target_substitutions) s) <> jsonb_array_length(target_substitutions)
     or (select count(distinct s ->> 'in') from jsonb_array_elements(target_substitutions) s) <> jsonb_array_length(target_substitutions) then
    raise exception 'bad_substitutions';
  end if;

  insert into public.lineups (week_id, team_id, formation, style, starters, is_random, substitutions, updated_at)
  values (week.id, team.id, target_formation, target_style, target_starters, false, target_substitutions, now())
  on conflict (week_id, team_id) do update
  set formation = excluded.formation, style = excluded.style, starters = excluded.starters,
      is_random = false, substitutions = excluded.substitutions, updated_at = now();
end;
$$;

revoke execute on function public.save_lineup(uuid, text, public.play_style, uuid[], jsonb) from public, anon;
grant execute on function public.save_lineup(uuid, text, public.play_style, uuid[], jsonb) to authenticated;

create or replace function public.my_squad(target_league uuid, target_number int default null)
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
    'pack_opened_at', (select tw.pack_opened_at from public.team_weeks tw where tw.week_id = week.id and tw.team_id = team.id),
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
        'form_streak', coalesce((select f.streak from public.player_form f where f.team_id = team.id and f.player_id = p.id), 0),
        'appearances', (
          select coalesce(sum(s.appearances), 0)::int
          from public.club_stints s where s.player_id = p.id and s.club_id = team.club_id
        ),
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
    'lineup', (
      select jsonb_build_object('formation', l.formation, 'style', l.style, 'starters', to_jsonb(l.starters), 'substitutions', l.substitutions)
      from public.lineups l where l.week_id = week.id and l.team_id = team.id
    ),
    'protections', coalesce((
      select jsonb_agg(jsonb_build_object('line', pr.line, 'player_id', pr.player_id))
      from public.protections pr where pr.team_id = team.id and pr.week_id = week.id
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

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
          select jsonb_build_object('formation', l.formation, 'style', l.style, 'starters', to_jsonb(l.starters), 'substitutions', l.substitutions)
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
        'quiz_bonus', coalesce((
          select sum(q.delta) from public.quiz_daily q where q.team_id = t.id and q.week_id = week.id
        ), 0),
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
