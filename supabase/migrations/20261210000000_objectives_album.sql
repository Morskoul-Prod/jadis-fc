-- Album, légendes acquises, objectifs et palmarès (conception §8, §9).

create table public.album_entries (
  user_id uuid not null references public.profiles (id) on delete cascade,
  club_id uuid not null references public.clubs (id),
  player_id uuid not null references public.players (id),
  first_seen_at timestamptz not null default now(),
  primary key (user_id, club_id, player_id)
);

create table public.acquired_legends (
  user_id uuid not null references public.profiles (id) on delete cascade,
  club_id uuid not null references public.clubs (id),
  player_id uuid not null references public.players (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, club_id, player_id)
);

create table public.honours (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  club_id uuid not null references public.clubs (id),
  kind text not null default 'champion',
  created_at timestamptz not null default now(),
  constraint honours_unique unique (league_id, user_id, kind)
);

-- Progression d'une équipe vers un objectif ; la ligne indique où la légende gagnée sera plus probable.
create table public.objective_progress (
  team_id uuid not null references public.teams (id) on delete cascade,
  key text not null,
  line public.line_type not null,
  progress integer not null default 0,
  target integer not null,
  completed_at timestamptz,
  primary key (team_id, key)
);

alter table public.album_entries enable row level security;
alter table public.acquired_legends enable row level security;
alter table public.honours enable row level security;
alter table public.objective_progress enable row level security;
revoke all on public.album_entries, public.acquired_legends, public.honours, public.objective_progress from anon, authenticated;
grant select on public.album_entries, public.acquired_legends, public.honours, public.objective_progress to authenticated;
grant all on public.album_entries, public.acquired_legends, public.honours, public.objective_progress to service_role;

create policy "album_select_own" on public.album_entries for select to authenticated using (user_id = (select auth.uid()));
create policy "acquired_select_own" on public.acquired_legends for select to authenticated using (user_id = (select auth.uid()));
create policy "honours_select_own" on public.honours for select to authenticated using (user_id = (select auth.uid()));
create policy "objectives_select_own" on public.objective_progress for select to authenticated using (public.is_team_manager(team_id));

create or replace function public.is_recallable_legend(target_user uuid, target_club uuid, target_player uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.acquired_legends a
    where a.user_id = target_user and a.club_id = target_club and a.player_id = target_player
  );
$$;

create or replace function public.apply_draw(target_week uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  week public.weeks;
  item jsonb;
  card jsonb;
  previous int;
  consecutive int;
  team public.teams;
  card_stars smallint;
begin
  select * into week from public.weeks w where w.id = target_week for update;
  if not found then raise exception 'week_not_found'; end if;
  if week.drawn_at is not null then return false; end if;

  for item in select value from jsonb_array_elements(payload -> 'teams') loop
    select * into team from public.teams t where t.id = (item ->> 'team_id')::uuid;
    insert into public.team_weeks (week_id, team_id, profile)
    values (week.id, team.id, item ->> 'profile');

    for card in select value from jsonb_array_elements(item -> 'players') loop
      select c.consecutive_weeks into previous
      from public.squad_cards c join public.weeks pw on pw.id = c.week_id
      where pw.league_id = week.league_id and pw.number = week.number - 1
        and c.team_id = (item ->> 'team_id')::uuid and c.player_id = (card ->> 'player_id')::uuid;

      consecutive := coalesce(previous, 0) + 1;
      insert into public.squad_cards (week_id, team_id, player_id, is_protected, consecutive_weeks)
      values (
        week.id, team.id, (card ->> 'player_id')::uuid,
        coalesce((card ->> 'protected')::boolean, false), consecutive
      );

      if team.manager_id is not null then
        -- Album : chaque joueur tiré y entre, avec le club et la date de première apparition.
        insert into public.album_entries (user_id, club_id, player_id)
        values (team.manager_id, team.club_id, (card ->> 'player_id')::uuid)
        on conflict do nothing;

        -- Légende protégée 4 semaines de suite dans le groupe : acquise (conception §8).
        select r.stars into card_stars from public.club_ratings r
        where r.player_id = (card ->> 'player_id')::uuid and r.club_id = team.club_id;
        if coalesce((card ->> 'protected')::boolean, false) and consecutive >= 4 and card_stars >= 4 then
          insert into public.acquired_legends (user_id, club_id, player_id)
          values (team.manager_id, team.club_id, (card ->> 'player_id')::uuid)
          on conflict do nothing;
        end if;
      end if;
    end loop;
  end loop;

  update public.weeks w
  set star_total = (payload ->> 'star_total')::smallint, seed = (payload ->> 'seed')::bigint, drawn_at = now()
  where w.id = week.id;
  return true;
end;
$$;

create or replace function public.draw_inputs(target_week uuid)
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
          and (
            exists (
              select 1 from public.club_stints s
              where s.player_id = p.id and s.club_id = r.club_id
                and (s.end_year is null or this_year - s.end_year <= 60)
            )
            -- Légende acquise rappelée comme protégé : utilisable même hors de la période de 60 ans.
            or exists (
              select 1 from public.protections pr join public.weeks pw on pw.id = pr.week_id
              where pr.player_id = p.id and pw.league_id = week.league_id and pw.number = week.number - 1
            )
          )
        group by r.club_id
      ) x
    ), '{}'::jsonb),
    'teams', (
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'club_id', t.club_id, 'is_bot', t.is_bot, 'name', t.name,
        'legend_boosts', coalesce((
          select jsonb_agg(o.line) from public.objective_progress o
          where o.team_id = t.id and o.completed_at is not null
        ), '[]'::jsonb),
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
        'training', jsonb_build_object('defence', 0, 'midfield', 0, 'attack', 0, 'fitness', 0),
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

create function public.my_album()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'club_id', e.club_id, 'player_id', p.id, 'name', p.name, 'position', p.position,
    'stars', r.stars, 'photo_url', p.photo_url, 'first_seen_at', e.first_seen_at,
    'acquired', exists (
      select 1 from public.acquired_legends a
      where a.user_id = e.user_id and a.club_id = e.club_id and a.player_id = e.player_id
    )
  ) order by e.first_seen_at desc, p.name), '[]'::jsonb)
  from public.album_entries e
  join public.players p on p.id = e.player_id
  join public.club_ratings r on r.player_id = p.id and r.club_id = e.club_id
  where e.user_id = (select auth.uid());
$$;

-- Légendes acquises de l'équipe du manager, rappelables comme protégés.
create function public.my_acquired_legends(target_league uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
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

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'player_id', p.id, 'name', p.name, 'position', p.position,
      'secondary_positions', p.secondary_positions, 'stars', r.stars, 'trait', p.trait,
      'photo_url', p.photo_url, 'photo_author', p.photo_author, 'photo_license', p.photo_license,
      'is_protected', false, 'consecutive_weeks', 0, 'form_streak', 0,
      'years', (
        select min(s.start_year)::text || '–' || coalesce(max(s.end_year)::text, '')
        from public.club_stints s where s.player_id = p.id and s.club_id = team.club_id
      ),
      'recalled', exists (
        select 1 from public.protections pr
        where pr.team_id = team.id and pr.week_id = week.id and pr.player_id = p.id
      )
    ) order by p.name)
    from public.acquired_legends a
    join public.players p on p.id = a.player_id
    join public.club_ratings r on r.player_id = p.id and r.club_id = a.club_id
    where a.user_id = me and a.club_id = team.club_id
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.my_album(), public.my_acquired_legends(uuid) from public, anon;
grant execute on function public.my_album(), public.my_acquired_legends(uuid) to authenticated;
