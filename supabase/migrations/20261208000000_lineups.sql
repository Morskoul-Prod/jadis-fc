-- Composition (formation, style, onze titulaires) et forme des joueurs (conception §7, §10).

create table public.lineups (
  week_id uuid not null references public.weeks (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  formation text not null,
  style public.play_style not null,
  -- starters[i] occupe la place i de la formation (voir _shared/game/lineup/formations.ts).
  starters uuid[] not null,
  -- Rempli par le serveur quand l'équipe n'avait pas de composition au coup d'envoi.
  is_random boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (week_id, team_id),
  constraint lineups_formation check (formation in ('4-3-3', '4-4-2', '3-5-2', '5-3-2', '4-5-1')),
  constraint lineups_eleven check (cardinality(starters) = 11 and array_position(starters, null) is null)
);

-- Semaines de suite comme titulaire (0 à 5), à jour après chaque match.
create table public.player_form (
  team_id uuid not null references public.teams (id) on delete cascade,
  player_id uuid not null references public.players (id),
  streak smallint not null check (streak between 0 and 5),
  primary key (team_id, player_id)
);

alter table public.lineups enable row level security;
alter table public.player_form enable row level security;
revoke all on public.lineups, public.player_form from anon, authenticated;
grant select on public.lineups, public.player_form to authenticated;
grant all on public.lineups, public.player_form to service_role;

-- Composition privée jusqu'au match, ensuite visible de toute la ligue.
create policy "lineups_select" on public.lineups
  for select to authenticated using (public.can_see_week_team(week_id, team_id));
create policy "player_form_select_own" on public.player_form
  for select to authenticated using (public.is_team_manager(team_id));

create function public.save_lineup(target_league uuid, target_formation text, target_style public.play_style, target_starters uuid[])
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

  insert into public.lineups (week_id, team_id, formation, style, starters, is_random, updated_at)
  values (week.id, team.id, target_formation, target_style, target_starters, false, now())
  on conflict (week_id, team_id) do update
  set formation = excluded.formation, style = excluded.style, starters = excluded.starters,
      is_random = false, updated_at = now();
end;
$$;

-- Groupe de la semaine de l'équipe du manager (la dernière tirée, ou la semaine demandée).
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
      select jsonb_build_object('formation', l.formation, 'style', l.style, 'starters', to_jsonb(l.starters))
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


revoke execute on function public.save_lineup(uuid, text, public.play_style, uuid[]) from public, anon;
grant execute on function public.save_lineup(uuid, text, public.play_style, uuid[]) to authenticated;
